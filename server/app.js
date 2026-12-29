import express from 'express';
import { getDbStatus } from './db.js';
import { createRequestLogger } from './middleware/requestLogger.js';
import authRoutes from './routes/auth.js';
import customerRoutes from './routes/customers.js';
import leadRoutes from './routes/leads.js';
import dealRoutes from './routes/deals.js';
import followUpRoutes from './routes/followUps.js';
import analyticsRoutes from './routes/analytics.js';
import settingsRoutes from './routes/settings.js';
import aiRoutes from './routes/ai.js';

export function createApiApp({ requestLogWrite } = {}) {
  const app = express();
  const isProduction = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline security headers
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    if (req.secure || proto === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    if (isProduction) {
      res.setHeader(
        'Content-Security-Policy',
        [
          "default-src 'self'",
          "script-src 'self'",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "font-src 'self' https://fonts.gstatic.com data:",
          "img-src 'self' data: https:",
          "connect-src 'self'",
          "base-uri 'self'",
          "form-action 'self'",
          "object-src 'none'",
        ].join('; ')
      );
    }
    next();
  });

  // Safe structured request logging for API routes (no bodies, headers, cookies, tokens, or query strings)
  app.use(createRequestLogger({ write: requestLogWrite }));

  app.use(express.json({ limit: '1mb' }));

  // Minimal public health endpoint (avoids exposing internal table or index names)
  app.get('/api/health', (_req, res) => {
    const status = getDbStatus();
    const totalRequired = status.tablesFound.length + status.missingTables.length;
    res.status(status.schemaReady ? 200 : 503).json({
      ok: status.schemaReady,
      database: status.database,
      databaseName: status.databaseName,
      sslEnabled: status.sslEnabled,
      rejectUnauthorized: status.rejectUnauthorized,
      caCertLoaded: status.caCertLoaded,
      schemaReady: status.schemaReady,
      tablesReady: `${status.tablesFound.length}/${totalRequired}`,
      indexesReady: status.indexesReady || '0/0',
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/customers', customerRoutes);
  app.use('/api/leads', leadRoutes);
  app.use('/api/deals', dealRoutes);
  app.use('/api/follow-ups', followUpRoutes);
  app.use('/api', analyticsRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/ai', aiRoutes);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Central JSON error handler
  app.use((err, _req, res, _next) => {
    if (res.headersSent) return;
    if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && err?.status === 400)) {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request payload is too large.' });
    }
    console.error('Express API error:', err?.message || err);
    return res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
