import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { Env } from './config/env.js';
import type { Db } from './db/pool.js';
import { csrf, readSession } from './middleware/auth.js';
import { createRateLimiters } from './middleware/rate-limit.js';
import { errorHandler, notFoundHandler, requestContext, timeout } from './middleware/request.js';
import type { InstanceIdentity } from './monitoring/instance.js';
import { MonitoringService } from './monitoring/monitoring-service.js';
import type { NodeStats } from './monitoring/node-stats.js';
import { AdminRepository } from './repositories/admin-repository.js';
import { AuditRepository } from './repositories/audit-repository.js';
import { BookingRepository } from './repositories/booking-repository.js';
import { CatalogRepository } from './repositories/catalog-repository.js';
import { UserRepository } from './repositories/user-repository.js';
import { apiRouter, healthRouter } from './routes/index.js';
import { buildOpenApi } from './docs/openapi.js';
import { AdminService } from './services/admin-service.js';
import { AuthService } from './services/auth-service.js';
import { BookingService } from './services/booking-service.js';
import { CatalogService } from './services/catalog-service.js';
import type { Logger } from './utils/logger.js';

export interface AppDeps {
  env: Env;
  db: Db;
  logger: Logger;
  identity: InstanceIdentity;
  nodeStats?: NodeStats;
  isDraining?: () => boolean;
}

export function createApp({ env, db, logger, identity, nodeStats, isDraining = () => false }: AppDeps) {
  const app = express();
  // CloudFront and the ALB each append to X-Forwarded-For, so the client is two hops back (one locally behind nginx).
  app.set('trust proxy', env.NODE_ENV === 'production' ? 2 : 1);
  app.disable('x-powered-by');

  const catalogRepo = new CatalogRepository(db);
  const audit = new AuditRepository(db);
  const catalog = new CatalogService(catalogRepo);

  app.use(requestContext(identity.publicLabel));
  app.use('/api/health', healthRouter(db, isDraining));
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as express.Request).requestId,
      customLogLevel: (_req, res, err) =>
        err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
      serializers: { req: (req: { method: string; url: string }) => ({ method: req.method, url: req.url }) },
      autoLogging: { ignore: (req) => req.url.startsWith('/api/health') },
    }),
  );
  if (nodeStats) app.use('/api', nodeStats.middleware());
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: 'same-origin' },
    }),
  );
  app.use(timeout(env.REQUEST_TIMEOUT_MS));
  const limits = createRateLimiters(db, env);
  app.use('/api', limits.global);
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());
  app.use(readSession(env));
  app.use('/api', csrf(env));
  app.use(
    '/api',
    apiRouter({
      env,
      db,
      identity,
      limits,
      isDraining,
      openapi: buildOpenApi(),
      auth: new AuthService(new UserRepository(db)),
      catalog,
      bookings: new BookingService(db, env, new BookingRepository(db), audit),
      admin: new AdminService(db, new AdminRepository(db), audit, catalogRepo),
      monitoring: new MonitoringService(db, env),
    }),
  );
  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
