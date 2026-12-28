import { randomUUID } from 'node:crypto';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { databaseReady } from './config/database.js';
import { env, isProduction } from './config/env.js';
import { logger } from './config/logger.js';
import { checkOrigin } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errors.js';
import { limiter } from './middleware/rateLimit.js';
import admin from './modules/administration/admin.routes.js';
import ai from './modules/ai/ai.routes.js';
import { alerts, notifications } from './modules/alerts/alerts.routes.js';
import analytics from './modules/analytics/analytics.routes.js';
import { assets, intersections, roads, sensors } from './modules/assets/resource.routes.js';
import auth from './modules/auth/auth.routes.js';
import buildings from './modules/buildings/buildings.routes.js';
import cities from './modules/cities/cities.routes.js';
import districts from './modules/districts/districts.routes.js';
import energy from './modules/energy/energy.routes.js';
import environment from './modules/environment/environment.routes.js';
import reports from './modules/reports/reports.routes.js';
import simulations from './modules/simulations/simulations.routes.js';
import traffic from './modules/traffic/traffic.routes.js';
import users from './modules/users/users.routes.js';
import { twin } from './services/twin.js';
import { openApiDocument } from './utils/routes.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);
  app.use(pinoHttp({
    logger,
    genReqId: (req, res) => {
      const given = req.headers['x-request-id'];
      const id = /^[\w-]{8,64}$/.test(given ?? '') ? given : randomUUID();
      res.setHeader('x-request-id', id);
      return id;
    },
    serializers: { req: (req) => ({ id: req.id, method: req.method, url: req.url.split('?')[0], ip: req.raw?.ip ?? req.remoteAddress }), res: (res) => ({ statusCode: res.statusCode }) },
    customLogLevel: (_req, res, error) => (error || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'debug'),
  }));
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } }, crossOriginResourcePolicy: { policy: 'same-site' }, hsts: isProduction }));
  app.use(cors({ origin: env.CORS_ORIGINS, credentials: true, allowedHeaders: ['content-type', 'x-csrf-token'], maxAge: 600 }));
  app.use(checkOrigin);
  app.use(compression());

  app.get('/health/live', (_req, res) => res.json({ status: 'ok' }));
  app.get('/health/ready', (_req, res) => {
    const ready = databaseReady() && Boolean(twin.city);
    res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'starting' });
  });

  app.use('/api', limiter('api', { max: 600 }), express.json({ limit: '64kb' }), cookieParser(), (_req, res, next) => { res.set('cache-control', 'no-store'); next(); });
  const v1 = express.Router();
  for (const { base, router } of [auth, users, cities, districts, buildings, roads, intersections, sensors, assets, traffic, energy, environment, analytics, simulations, reports, alerts, notifications, ai, admin]) v1.use(base, router);
  if (!isProduction) {
    v1.get('/openapi.json', (_req, res) => res.json(openApiDocument()));
    v1.use('/docs', helmet({ contentSecurityPolicy: false }), swaggerUi.serve, swaggerUi.setup(null, { swaggerOptions: { url: '/api/v1/openapi.json' } }));
  }
  app.use('/api/v1', v1);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
