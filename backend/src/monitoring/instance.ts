import { createHmac } from 'node:crypto';

export interface InstanceIdentity {
  instanceId: string;
  availabilityZone: string;
  onEc2: boolean;
  /** Opaque, stable per instance; safe to expose in a response header. */
  publicLabel: string;
}

const IMDS = 'http://169.254.169.254/latest';

async function imds(path: string, token: string): Promise<string> {
  const res = await fetch(`${IMDS}/meta-data/${path}`, {
    headers: { 'X-aws-ec2-metadata-token': token },
    signal: AbortSignal.timeout(1000),
  });
  if (!res.ok) throw new Error(`IMDS ${path} returned ${res.status}`);
  return res.text();
}

/** Reads the EC2 identity through IMDSv2; anywhere else it falls back to the configured local label. */
export async function resolveIdentity(fallbackLabel: string, secret: string): Promise<InstanceIdentity> {
  const label = (id: string) => `node-${createHmac('sha256', secret).update(id).digest('hex').slice(0, 8)}`;
  try {
    const tokenRes = await fetch(`${IMDS}/api/token`, {
      method: 'PUT',
      headers: { 'X-aws-ec2-metadata-token-ttl-seconds': '300' },
      signal: AbortSignal.timeout(1000),
    });
    if (!tokenRes.ok) throw new Error('no IMDS token');
    const token = await tokenRes.text();
    const [instanceId, availabilityZone] = await Promise.all([
      imds('instance-id', token),
      imds('placement/availability-zone', token),
    ]);
    return { instanceId, availabilityZone, onEc2: true, publicLabel: label(instanceId) };
  } catch {
    return {
      instanceId: fallbackLabel,
      availabilityZone: 'local',
      onEc2: false,
      publicLabel: label(fallbackLabel),
    };
  }
}
