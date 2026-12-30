import express from 'express';
import cors from 'cors';
import apiRouter from './routes/index.js';
import { config } from './config/env.js';
import { checkB2BucketAccess } from './config/b2.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

export function createApiApp({ mountStandaloneHandlers = true } = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const allowedOrigins = new Set([
    ...(!config.isProduction
      ? [
          'http://localhost:5173',
          'http://127.0.0.1:5173',
          'http://localhost:3000',
          'http://127.0.0.1:3000',
        ]
      : []),
    ...config.allowedOrigins,
  ]);

  app.use(
    cors({
      origin(origin, callback) {
        // Allow same-origin / server-to-server / curl requests with no Origin header
        if (!origin) return callback(null, true);
        if (allowedOrigins.has(origin.replace(/\/+$/, ''))) return callback(null, true);
        return callback(null, false);
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
      exposedHeaders: ['Content-Disposition', 'X-Export-File-Id'],
    })
  );

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true, limit: '5mb' }));

  // Minimal public liveness/readiness probe for Render health checks (exposes zero credentials or CRM data)
  app.get('/healthz', async (_req, res) => {
    if (config.storageDriver === 'b2') {
      const check = await checkB2BucketAccess();
      return res.status(check.connected ? 200 : 503).json({
        ok: check.connected,
        status: check.connected ? 'healthy' : 'degraded',
        storage: 'b2',
      });
    }
    return res.status(200).json({ ok: true, status: 'healthy', storage: 'json' });
  });

  // Explicitly never expose backend/data over static HTTP
  app.use('/api', apiRouter);

  if (mountStandaloneHandlers) {
    app.use('/api/*', notFoundHandler);
    app.use(notFoundHandler);
    app.use(errorHandler);
  } else {
    app.use('/api/*', notFoundHandler);
    app.use('/api', errorHandler);
  }

  return app;
}

export default createApiApp;
