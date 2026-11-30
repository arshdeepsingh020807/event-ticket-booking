import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { migrate } from './db/migrate.js';
import { createPool } from './db/pool.js';
import { resolveIdentity } from './monitoring/instance.js';
import { NodeStats } from './monitoring/node-stats.js';
import { LogNotifier, SnsNotifier } from './services/notifier.js';
import { createLogger } from './utils/logger.js';
import { startMaintenance } from './workers/maintenance.js';
import { OutboxWorker } from './workers/outbox-worker.js';

const env = loadEnv();
const identity = await resolveIdentity(env.NODE_LABEL, env.JWT_SECRET);
const logger = createLogger(env, { node: identity.publicLabel });

if (env.RUN_MIGRATIONS) await migrate(env, (msg) => logger.info(msg));

const db = createPool(env);
const nodeStats = new NodeStats(db, identity.instanceId, identity.availabilityZone, logger);
const notifier = env.SNS_TOPIC_ARN
  ? new SnsNotifier(env.AWS_REGION, env.SNS_TOPIC_ARN)
  : new LogNotifier(logger);
const outbox = new OutboxWorker(db, notifier, logger, identity.instanceId, env.OUTBOX_POLL_MS);
let draining = false;

const server = createServer(createApp({ env, db, logger, identity, nodeStats, isDraining: () => draining }));
// Longer than the ALB's 60 s idle timeout, as AWS recommends, so the ALB never reuses a socket Node already closed.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

server.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, notifier: notifier.kind, instance: identity.instanceId, az: identity.availabilityZone },
    'api listening',
  );
});
nodeStats.start();
outbox.start();
const stopMaintenance = startMaintenance(db, logger);

/**
 * Scale-in sends SIGTERM after the ALB has begun deregistering this target. Readiness fails first,
 * then in-flight requests (including open booking transactions) finish before connections close.
 */
async function shutdown(signal: string) {
  if (draining) return;
  draining = true;
  logger.info({ signal }, 'draining');
  if (env.NODE_ENV === 'production') await sleep(5_000);
  const closed = new Promise<void>((resolve) => server.close(() => resolve()));
  server.closeIdleConnections();
  await Promise.race([closed, sleep(env.SHUTDOWN_GRACE_MS)]);
  server.closeAllConnections();
  stopMaintenance();
  await outbox.stop();
  await nodeStats.stop();
  await db.end();
  logger.info('shutdown complete');
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('unhandledRejection', (err) => logger.error({ err }, 'unhandled rejection'));
