import {
  AutoScalingClient,
  DescribeAutoScalingGroupsCommand,
  DescribeScalingActivitiesCommand,
} from '@aws-sdk/client-auto-scaling';
import { CloudWatchClient, GetMetricDataCommand, type MetricDataQuery } from '@aws-sdk/client-cloudwatch';
import {
  DescribeTargetHealthCommand,
  ElasticLoadBalancingV2Client,
} from '@aws-sdk/client-elastic-load-balancing-v2';
import type { MonitoringOverview, Series } from '@houseful/shared';
import type { Env } from '../config/env.js';
import type { Db, Row } from '../db/pool.js';
import { TtlCache } from '../utils/ttl-cache.js';

const PERIOD = 60;
type CloudSeries = NonNullable<MonitoringOverview['cloud']>;

interface MetricSpec {
  id: keyof CloudSeries;
  namespace: string;
  metric: string;
  stat: string;
  dims: Record<string, string>;
  /** Count metrics are omitted by CloudWatch when zero; gauges are not. */
  count?: boolean;
  scale?: number;
}

export function minuteTimeline(end: Date, minutes: number): string[] {
  const last = Math.floor(end.getTime() / 60_000) * 60_000;
  return Array.from({ length: minutes }, (_, i) => new Date(last - (minutes - 1 - i) * 60_000).toISOString());
}

/**
 * Aligns CloudWatch datapoints to a minute timeline. Missing count datapoints before the newest published minute
 * are real zeros; anything after it is still unpublished (CloudWatch lags 1-3 minutes) and stays null.
 */
export function alignSeries(
  timeline: string[],
  timestamps: Date[],
  values: number[],
  opts: { count: boolean; scale: number; publishedUntil: number },
): Series {
  const byTime = new Map(timestamps.map((t, i) => [t.getTime(), values[i] ?? null]));
  return timeline.map((iso) => {
    const t = Date.parse(iso);
    const v = byTime.get(t);
    if (v !== undefined && v !== null) return [iso, Math.round(v * opts.scale * 100) / 100];
    return [iso, opts.count && t <= opts.publishedUntil ? 0 : null];
  });
}

interface AwsContext {
  cw: CloudWatchClient;
  asg: AutoScalingClient;
  elb: ElasticLoadBalancingV2Client;
  asgName: string;
  albSuffix: string;
  targetGroupArn: string;
  targetGroupSuffix: string;
  rdsInstanceId: string | undefined;
}

function awsContext(env: Env): AwsContext | null {
  const { ASG_NAME, ALB_ARN_SUFFIX, TARGET_GROUP_ARN, TARGET_GROUP_ARN_SUFFIX, AWS_REGION: region } = env;
  if (!ASG_NAME || !ALB_ARN_SUFFIX || !TARGET_GROUP_ARN || !TARGET_GROUP_ARN_SUFFIX) return null;
  return {
    cw: new CloudWatchClient({ region }),
    asg: new AutoScalingClient({ region }),
    elb: new ElasticLoadBalancingV2Client({ region }),
    asgName: ASG_NAME,
    albSuffix: ALB_ARN_SUFFIX,
    targetGroupArn: TARGET_GROUP_ARN,
    targetGroupSuffix: TARGET_GROUP_ARN_SUFFIX,
    rdsInstanceId: env.RDS_INSTANCE_ID,
  };
}

export class MonitoringService {
  private readonly cache = new TtlCache<MonitoringOverview>(30_000, 10);
  private readonly aws: AwsContext | null;

  constructor(
    private readonly db: Db,
    env: Env,
  ) {
    this.aws = awsContext(env);
  }

  /** Cached for 30 s per range so many open dashboards cost one set of AWS API calls. */
  overview(minutes: number): Promise<MonitoringOverview> {
    return this.cache.get(String(minutes), () => this.load(minutes));
  }

  private async load(minutes: number): Promise<MonitoringOverview> {
    const now = new Date();
    const timeline = minuteTimeline(now, minutes);
    const app = await this.appMetrics(timeline, minutes);
    const base = { fetchedAt: now.toISOString(), periodSeconds: PERIOD, minutes, app };
    const aws = this.aws;
    if (!aws) {
      return {
        ...base,
        source: 'local',
        notes: [
          'Not connected to AWS: cloud panels are empty. Application panels show real measurements from the local API processes.',
        ],
        asg: null,
        targets: null,
        scalingActivities: null,
        cloud: null,
      };
    }
    const [asg, targets, scalingActivities, cloud] = await Promise.all([
      asgState(aws),
      targetHealth(aws),
      listScalingActivities(aws),
      cloudSeries(aws, now, timeline),
    ]);
    return {
      ...base,
      source: 'aws',
      notes: [
        'CloudWatch publishes ALB and EC2 metrics at 1-minute resolution, typically 1–3 minutes after the fact; the newest points may be empty.',
        'Auto Scaling and target health are read live from the AWS APIs.',
      ],
      asg,
      targets,
      scalingActivities,
      cloud,
    };
  }

  private async appMetrics(timeline: string[], minutes: number): Promise<MonitoringOverview['app']> {
    const [rows] = await this.db.query<Row[]>(
      `SELECT minute, instance_id, availability_zone, requests, errors_5xx, latency_ms_sum, last_seen
       FROM node_stats WHERE minute >= UTC_TIMESTAMP() - INTERVAL ? MINUTE ORDER BY minute`,
      [minutes],
    );
    const nodes = new Map<
      string,
      MonitoringOverview['app']['nodes'][number] & { latencySum: number; byMinute: Map<string, number> }
    >();
    for (const r of rows) {
      const id = r.instance_id as string;
      const node = nodes.get(id) ?? {
        instanceId: id,
        availabilityZone: r.availability_zone as string,
        requests: 0,
        errors5xx: 0,
        avgLatencyMs: null,
        lastSeen: '',
        perMinute: [],
        latencySum: 0,
        byMinute: new Map<string, number>(),
      };
      node.requests += r.requests as number;
      node.errors5xx += r.errors_5xx as number;
      node.latencySum += Number(r.latency_ms_sum);
      node.lastSeen = (r.last_seen as Date).toISOString();
      node.byMinute.set((r.minute as Date).toISOString(), r.requests as number);
      nodes.set(id, node);
    }
    const [[threads]] = await this.db.query<Row[]>("SHOW GLOBAL STATUS LIKE 'Threads_connected'");
    const [[counts]] = await this.db.query<Row[]>(
      `SELECT (SELECT COUNT(*) FROM bookings WHERE created_at >= NOW(6) - INTERVAL 1 HOUR) AS bookings,
              (SELECT COUNT(*) FROM booking_failures WHERE created_at >= NOW(6) - INTERVAL 1 HOUR) AS failures`,
    );
    return {
      nodes: [...nodes.values()].map(({ latencySum, byMinute, ...n }) => ({
        ...n,
        avgLatencyMs: n.requests ? Math.round(latencySum / n.requests) : null,
        perMinute: timeline.map((iso): [string, number | null] => [iso, byMinute.get(iso) ?? 0]),
      })),
      dbThreadsConnected: threads ? Number(threads.Value) : null,
      bookingsLastHour: Number(counts?.bookings ?? 0),
      holdFailuresLastHour: Number(counts?.failures ?? 0),
    };
  }
}

async function asgState(aws: AwsContext): Promise<MonitoringOverview['asg']> {
  const out = await aws.asg.send(
    new DescribeAutoScalingGroupsCommand({ AutoScalingGroupNames: [aws.asgName] }),
  );
  const g = out.AutoScalingGroups?.[0];
  if (!g) return null;
  return {
    name: g.AutoScalingGroupName ?? '',
    min: g.MinSize ?? 0,
    max: g.MaxSize ?? 0,
    desired: g.DesiredCapacity ?? 0,
    instances: (g.Instances ?? []).map((i) => ({
      id: i.InstanceId ?? '',
      availabilityZone: i.AvailabilityZone ?? '',
      lifecycleState: i.LifecycleState ?? 'Unknown',
      healthStatus: i.HealthStatus ?? 'Unknown',
      instanceType: i.InstanceType ?? null,
    })),
  };
}

async function targetHealth(aws: AwsContext): Promise<MonitoringOverview['targets']> {
  const out = await aws.elb.send(new DescribeTargetHealthCommand({ TargetGroupArn: aws.targetGroupArn }));
  return (out.TargetHealthDescriptions ?? []).map((t) => ({
    id: t.Target?.Id ?? '',
    availabilityZone: t.Target?.AvailabilityZone ?? null,
    state: t.TargetHealth?.State ?? 'unknown',
    reason: t.TargetHealth?.Reason ?? null,
  }));
}

async function listScalingActivities(aws: AwsContext): Promise<MonitoringOverview['scalingActivities']> {
  const out = await aws.asg.send(
    new DescribeScalingActivitiesCommand({ AutoScalingGroupName: aws.asgName, MaxRecords: 20 }),
  );
  return (out.Activities ?? []).map((a) => ({
    id: a.ActivityId ?? '',
    description: a.Description ?? '',
    cause: a.Cause ?? '',
    status: a.StatusCode ?? '',
    startTime: a.StartTime?.toISOString() ?? '',
    endTime: a.EndTime?.toISOString() ?? null,
  }));
}

export function metricSpecs(
  aws: Pick<AwsContext, 'albSuffix' | 'targetGroupSuffix' | 'asgName' | 'rdsInstanceId'>,
): MetricSpec[] {
  const lb = { LoadBalancer: aws.albSuffix };
  const tg = { TargetGroup: aws.targetGroupSuffix, LoadBalancer: aws.albSuffix };
  const asg = { AutoScalingGroupName: aws.asgName };
  const alb = 'AWS/ApplicationELB';
  const specs: MetricSpec[] = [
    {
      id: 'inServiceInstances',
      namespace: 'AWS/AutoScaling',
      metric: 'GroupInServiceInstances',
      stat: 'Average',
      dims: asg,
    },
    {
      id: 'desiredCapacity',
      namespace: 'AWS/AutoScaling',
      metric: 'GroupDesiredCapacity',
      stat: 'Average',
      dims: asg,
    },
    { id: 'cpuAverage', namespace: 'AWS/EC2', metric: 'CPUUtilization', stat: 'Average', dims: asg },
    { id: 'requestCount', namespace: alb, metric: 'RequestCount', stat: 'Sum', dims: lb, count: true },
    {
      id: 'requestCountPerTarget',
      namespace: alb,
      metric: 'RequestCountPerTarget',
      stat: 'Sum',
      dims: { TargetGroup: tg.TargetGroup },
      count: true,
    },
    {
      id: 'responseTimeAvgMs',
      namespace: alb,
      metric: 'TargetResponseTime',
      stat: 'Average',
      dims: lb,
      scale: 1000,
    },
    {
      id: 'responseTimeP95Ms',
      namespace: alb,
      metric: 'TargetResponseTime',
      stat: 'p95',
      dims: lb,
      scale: 1000,
    },
    {
      id: 'responseTimeP99Ms',
      namespace: alb,
      metric: 'TargetResponseTime',
      stat: 'p99',
      dims: lb,
      scale: 1000,
    },
    {
      id: 'target2xx',
      namespace: alb,
      metric: 'HTTPCode_Target_2XX_Count',
      stat: 'Sum',
      dims: lb,
      count: true,
    },
    {
      id: 'target4xx',
      namespace: alb,
      metric: 'HTTPCode_Target_4XX_Count',
      stat: 'Sum',
      dims: lb,
      count: true,
    },
    {
      id: 'target5xx',
      namespace: alb,
      metric: 'HTTPCode_Target_5XX_Count',
      stat: 'Sum',
      dims: lb,
      count: true,
    },
    { id: 'elb5xx', namespace: alb, metric: 'HTTPCode_ELB_5XX_Count', stat: 'Sum', dims: lb, count: true },
    { id: 'healthyHosts', namespace: alb, metric: 'HealthyHostCount', stat: 'Average', dims: tg },
    { id: 'unhealthyHosts', namespace: alb, metric: 'UnHealthyHostCount', stat: 'Average', dims: tg },
  ];
  if (aws.rdsInstanceId) {
    const rds = { DBInstanceIdentifier: aws.rdsInstanceId };
    specs.push(
      {
        id: 'dbConnections',
        namespace: 'AWS/RDS',
        metric: 'DatabaseConnections',
        stat: 'Average',
        dims: rds,
      },
      { id: 'dbCpu', namespace: 'AWS/RDS', metric: 'CPUUtilization', stat: 'Average', dims: rds },
    );
  }
  return specs;
}

async function cloudSeries(aws: AwsContext, now: Date, timeline: string[]): Promise<CloudSeries> {
  const specs = metricSpecs(aws);
  const queries: MetricDataQuery[] = specs.map((s) => ({
    Id: s.id.toLowerCase(),
    MetricStat: {
      Metric: {
        Namespace: s.namespace,
        MetricName: s.metric,
        Dimensions: Object.entries(s.dims).map(([Name, Value]) => ({ Name, Value })),
      },
      Period: PERIOD,
      Stat: s.stat,
    },
    ReturnData: true,
  }));
  const start = new Date(Date.parse(timeline[0] ?? now.toISOString()));
  const out = await aws.cw.send(
    new GetMetricDataCommand({
      StartTime: start,
      EndTime: new Date(now.getTime() + 60_000),
      MetricDataQueries: queries,
      ScanBy: 'TimestampAscending',
    }),
  );
  const results = new Map((out.MetricDataResults ?? []).map((r) => [r.Id, r]));
  // The newest minute that ALB has published anything for marks where real zeros end and "not yet published" begins.
  const publishedUntil = Math.max(
    0,
    ...(results.get('requestcount')?.Timestamps ?? []).map((t) => t.getTime()),
    ...(results.get('healthyhosts')?.Timestamps ?? []).map((t) => t.getTime()),
  );
  const empty: Series = timeline.map((iso) => [iso, null]);
  const cloud = Object.fromEntries(
    [
      'inServiceInstances',
      'desiredCapacity',
      'cpuAverage',
      'requestCount',
      'requestCountPerTarget',
      'responseTimeAvgMs',
      'responseTimeP95Ms',
      'responseTimeP99Ms',
      'target2xx',
      'target4xx',
      'target5xx',
      'elb5xx',
      'healthyHosts',
      'unhealthyHosts',
      'dbConnections',
      'dbCpu',
    ].map((k) => [k, empty]),
  ) as CloudSeries;
  for (const s of specs) {
    const r = results.get(s.id.toLowerCase());
    cloud[s.id] = alignSeries(timeline, r?.Timestamps ?? [], r?.Values ?? [], {
      count: Boolean(s.count),
      scale: s.scale ?? 1,
      publishedUntil,
    });
  }
  return cloud;
}
