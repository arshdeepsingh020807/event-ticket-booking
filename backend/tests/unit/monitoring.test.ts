import { describe, expect, it } from 'vitest';
import { alignSeries, metricSpecs, minuteTimeline } from '../../src/monitoring/monitoring-service.js';

describe('CloudWatch alignment', () => {
  const end = new Date('2026-12-01T10:05:30Z');
  const timeline = minuteTimeline(end, 4);

  it('builds a minute timeline ending at the current minute', () => {
    expect(timeline).toEqual([
      '2026-12-01T10:02:00.000Z',
      '2026-12-01T10:03:00.000Z',
      '2026-12-01T10:04:00.000Z',
      '2026-12-01T10:05:00.000Z',
    ]);
  });

  it('fills real zeros for counts but leaves unpublished minutes empty', () => {
    const published = Date.parse('2026-12-01T10:04:00Z');
    const series = alignSeries(timeline, [new Date('2026-12-01T10:02:00Z')], [12], {
      count: true,
      scale: 1,
      publishedUntil: published,
    });
    expect(series.map(([, v]) => v)).toEqual([12, 0, 0, null]);
  });

  it('never invents values for gauges and converts seconds to milliseconds', () => {
    const series = alignSeries(timeline, [new Date('2026-12-01T10:03:00Z')], [0.1234], {
      count: false,
      scale: 1000,
      publishedUntil: Date.now(),
    });
    expect(series.map(([, v]) => v)).toEqual([null, 123.4, null, null]);
  });

  it('asks for p95 and p99 latency and only adds RDS metrics when configured', () => {
    const ctx = {
      albSuffix: 'app/x/1',
      targetGroupSuffix: 'targetgroup/y/2',
      asgName: 'asg',
      rdsInstanceId: undefined,
    };
    const stats = metricSpecs(ctx).map((s) => s.stat);
    expect(stats).toEqual(expect.arrayContaining(['p95', 'p99']));
    expect(metricSpecs(ctx).some((s) => s.namespace === 'AWS/RDS')).toBe(false);
    expect(
      metricSpecs({ ...ctx, rdsInstanceId: 'db' }).filter((s) => s.namespace === 'AWS/RDS'),
    ).toHaveLength(2);
  });
});
