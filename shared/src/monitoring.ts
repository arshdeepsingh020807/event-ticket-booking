import { z } from 'zod';

export const monitoringRanges = [15, 60, 180] as const;

export const monitoringQuery = z.object({
  minutes: z.coerce
    .number()
    .int()
    .refine((m) => (monitoringRanges as readonly number[]).includes(m), 'Use 15, 60 or 180')
    .default(60),
});

const point = z.tuple([z.string(), z.number().nullable()]);
const series = z.array(point);

export const nodeTraffic = z.object({
  instanceId: z.string(),
  availabilityZone: z.string(),
  requests: z.number(),
  errors5xx: z.number(),
  avgLatencyMs: z.number().nullable(),
  lastSeen: z.string(),
  /** Requests per minute for this instance, aligned to the overview timeline. */
  perMinute: series,
});

export const monitoringOverview = z.object({
  /** "aws" panels come from CloudWatch, Auto Scaling and ELB APIs; "app" panels are measured by the API itself. */
  source: z.enum(['aws', 'local']),
  fetchedAt: z.string(),
  periodSeconds: z.number(),
  minutes: z.number(),
  notes: z.array(z.string()),
  asg: z
    .object({
      name: z.string(),
      min: z.number(),
      max: z.number(),
      desired: z.number(),
      instances: z.array(
        z.object({
          id: z.string(),
          availabilityZone: z.string(),
          lifecycleState: z.string(),
          healthStatus: z.string(),
          instanceType: z.string().nullable(),
        }),
      ),
    })
    .nullable(),
  targets: z
    .array(
      z.object({
        id: z.string(),
        availabilityZone: z.string().nullable(),
        state: z.string(),
        reason: z.string().nullable(),
      }),
    )
    .nullable(),
  scalingActivities: z
    .array(
      z.object({
        id: z.string(),
        description: z.string(),
        cause: z.string(),
        status: z.string(),
        startTime: z.string(),
        endTime: z.string().nullable(),
      }),
    )
    .nullable(),
  /** CloudWatch series; null when not connected to AWS. */
  cloud: z
    .object({
      inServiceInstances: series,
      desiredCapacity: series,
      cpuAverage: series,
      requestCount: series,
      requestCountPerTarget: series,
      responseTimeAvgMs: series,
      responseTimeP95Ms: series,
      responseTimeP99Ms: series,
      target2xx: series,
      target4xx: series,
      target5xx: series,
      elb5xx: series,
      healthyHosts: series,
      unhealthyHosts: series,
      dbConnections: series,
      dbCpu: series,
    })
    .nullable(),
  app: z.object({
    nodes: z.array(nodeTraffic),
    dbThreadsConnected: z.number().nullable(),
    bookingsLastHour: z.number(),
    holdFailuresLastHour: z.number(),
  }),
});

export type MonitoringOverview = z.infer<typeof monitoringOverview>;
export type MonitoringQuery = z.infer<typeof monitoringQuery>;
export type Series = z.infer<typeof series>;
