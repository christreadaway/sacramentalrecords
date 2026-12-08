import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

import { APP_VERSION, CORS_ORIGINS, DB_PATH, IS_PRODUCTION, LOG_DIR, PORT } from './config.js';
import db, { schemaResult } from './db/index.js';
import { logger, pruneOldLogs, serializeError } from './lib/logger.js';
import { HttpError } from './lib/http.js';
import { startBackupSchedule, stopBackupSchedule } from './lib/backup.js';
import { AuthRequest, authRequired } from './middleware/auth.js';

import authRouter from './routes/auth.js';
import logsRouter from './routes/logs.js';
import staffRouter from './routes/staff.js';
import adminRouter from './routes/admin.js';
import personsRouter from './routes/persons.js';
import sacramentsRouter from './routes/sacraments.js';
import notificationsRouter from './routes/notifications.js';
import parishesRouter from './routes/parishes.js';
import importRouter from './routes/import.js';
import exportRouter from './routes/export.js';
import dashboardRouter from './routes/dashboard.js';
import recordRequestsRouter from './routes/record-requests.js';
import documentIngestionRouter from './routes/document-ingestion.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.disable('x-powered-by');

// ---------------------------------------------------------------------------
// Request id + access log. Paths are logged without query strings because
// query strings can carry search terms (names).
// ---------------------------------------------------------------------------
// Some routes carry a search term or a secret in the path itself; never log those parts.
function redactPath(p: string): string {
  return p
    .replace(/^(\/api\/persons\/search\/).+$/, '$1[redacted]')
    .replace(/^(\/api\/auth\/(?:invitation|check-domain|password-reset)\/).+$/, '$1[redacted]');
}

app.use((req: AuthRequest, res: Response, next: NextFunction) => {
  const incoming = req.headers['x-request-id'];
  req.requestId = typeof incoming === 'string' && /^[\w-]{6,64}$/.test(incoming) ? incoming : crypto.randomUUID().slice(0, 8);
  res.setHeader('X-Request-Id', req.requestId);
  const started = process.hrtime.bigint();
  // Captured now: routers rewrite req.url/req.path while handling the request
  const requestPath = redactPath(req.originalUrl.split('?')[0]);
  res.on('finish', () => {
    if (!requestPath.startsWith('/api')) return;
    const ms = Number((process.hrtime.bigint() - started) / 1000000n);
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    logger[level]('request', {
      reqId: req.requestId,
      method: req.method,
      path: requestPath,
      status: res.statusCode,
      ms,
      userId: req.user?.id,
      parishId: req.user?.parishId,
    });
  });
  next();
});

// ---------------------------------------------------------------------------
// Security headers
// ---------------------------------------------------------------------------
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (IS_PRODUCTION) {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-src 'self' blob:; object-src 'self' blob:; base-uri 'self'; form-action 'self'"
    );
  }
  next();
});

// Same-origin by default. Set CORS_ORIGINS only if the UI is served from another host.
if (CORS_ORIGINS.length > 0) {
  app.use('/api', cors({ origin: CORS_ORIGINS, exposedHeaders: ['X-Request-Id', 'Content-Disposition'] }));
}

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// API responses hold personal data: never let a browser or proxy cache them
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// ---------------------------------------------------------------------------
// Public routes
// ---------------------------------------------------------------------------
app.get('/api/health', (_req, res) => {
  let dbOk = true;
  try {
    db.prepare('SELECT 1').get();
  } catch {
    dbOk = false;
  }
  res.status(dbOk ? 200 : 503).json({ status: dbOk ? 'ok' : 'degraded', version: APP_VERSION, timestamp: new Date().toISOString() });
});
app.use('/api/auth', authRouter); // login/register are public; the router protects the rest
app.use('/api/logs', logsRouter); // browser error reports are accepted before sign-in

// ---------------------------------------------------------------------------
// Everything below requires a signed-in user. Every query is scoped to req.user.parishId.
// ---------------------------------------------------------------------------
app.use('/api', authRequired);
app.use('/api/staff', staffRouter);
app.use('/api/admin', adminRouter);
app.use('/api/persons', personsRouter);
app.use('/api/sacraments', sacramentsRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/parishes', parishesRouter);
app.use('/api/import', importRouter);
app.use('/api/export', exportRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/record-requests', recordRequestsRouter);
app.use('/api/documents', documentIngestionRouter);

// Unknown API routes get JSON, not the HTML app shell
app.use('/api', (req: AuthRequest, res: Response) => {
  res.status(404).json({ error: 'Not found', requestId: req.requestId });
});

// ---------------------------------------------------------------------------
// Built client (production). vite writes it to dist/client; this file runs from dist/server.
// ---------------------------------------------------------------------------
if (IS_PRODUCTION) {
  const clientPath = path.join(__dirname, '../client');
  if (fs.existsSync(path.join(clientPath, 'index.html'))) {
    app.use(express.static(clientPath, { index: false }));
    app.get('*', (_req, res) => res.sendFile(path.join(clientPath, 'index.html')));
  } else {
    logger.error('built client not found; run npm run build', { clientPath });
  }
}

// ---------------------------------------------------------------------------
// Errors: one JSON shape everywhere, with a request id to quote in bug reports
// ---------------------------------------------------------------------------
app.use((err: any, req: AuthRequest, res: Response, _next: NextFunction) => {
  let status = 500;
  let message = 'Something went wrong on the server.';
  let details: unknown;

  if (err instanceof HttpError) {
    status = err.status;
    message = err.message;
    details = err.details;
  } else if (err?.type === 'entity.parse.failed') {
    status = 400;
    message = 'The request was not valid JSON.';
  } else if (err?.type === 'entity.too.large') {
    status = 413;
    message = 'The request is too large.';
  } else if (err?.name === 'MulterError') {
    status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? 'That file is too large.' : `Upload problem: ${err.message}`;
  } else if (err?.code === 'SQLITE_CONSTRAINT_UNIQUE' || err?.code === 'SQLITE_CONSTRAINT_PRIMARYKEY') {
    status = 409;
    message = 'That would create a duplicate of an existing record.';
  } else if (typeof err?.code === 'string' && err.code.startsWith('SQLITE_CONSTRAINT')) {
    status = 400;
    message = 'Some required information is missing or invalid.';
  } else if (err?.status && err.status >= 400 && err.status < 500) {
    status = err.status;
    message = err.message || message;
  }

  if (status >= 500) {
    logger.error('unhandled error', { reqId: req.requestId, path: req.baseUrl + req.path, err: serializeError(err) });
  } else {
    logger.warn('request rejected', { reqId: req.requestId, path: req.baseUrl + req.path, status, reason: message });
  }

  if (res.headersSent) return;
  res.status(status).json({
    error: status >= 500 ? `${message} Reference: ${req.requestId}` : message,
    ...(details !== undefined ? { details } : {}),
    requestId: req.requestId,
  });
});

process.on('unhandledRejection', (reason) => {
  logger.error('unhandled promise rejection', { err: serializeError(reason) });
});
process.on('uncaughtException', (err) => {
  // State is unknown after an uncaught exception: record it, then exit so the process restarts clean
  logger.error('uncaught exception, exiting', { err: serializeError(err) });
  setTimeout(() => process.exit(1), 100);
});

pruneOldLogs();

const server = app.listen(PORT, () => {
  logger.info('server started', {
    port: PORT,
    version: APP_VERSION,
    production: IS_PRODUCTION,
    dbPath: path.basename(DB_PATH),
    logDir: LOG_DIR,
    schema: schemaResult,
  });
  if (!process.env.SRMS_QUIET) {
    console.log(`\n  Sacramental Records server listening on http://localhost:${PORT}\n  Logs: ${LOG_DIR}\n`);
  }
  startBackupSchedule();
});

function shutdown(signal: string) {
  logger.info('server stopping', { signal });
  stopBackupSchedule();
  server.close(() => {
    try {
      db.close();
    } catch {
      // already closed
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

export default app;
