// Log endpoints.
//   POST /api/logs/client   browser warnings/errors (accepted before sign-in, rate limited)
//   GET  /api/logs/info     app and server facts for the debug report (signed in)
//   GET  /api/logs/recent   recent server log entries for the debug report (administrators)
import { Router, Response } from 'express';
import os from 'os';
import { APP_VERSION } from '../config.js';
import db from '../db/index.js';
import { SCHEMA_VERSION } from '../db/schema.js';
import { logger, readRecentLogs, LogLevel } from '../lib/logger.js';
import { AuthRequest, authRequired, requireRole } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rate-limit.js';

const router = Router();

const clip = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' ? value.slice(0, max) : undefined;

router.post(
  '/client',
  rateLimit({ name: 'client-log', windowMs: 60_000, max: 60 }),
  (req: AuthRequest, res: Response) => {
    const body = req.body || {};
    const level: LogLevel = body.level === 'error' ? 'error' : body.level === 'info' ? 'info' : 'warn';
    // Only whitelisted, size-limited fields are written. The browser logger never sends record content.
    logger[level]('client: ' + (clip(body.message, 300) || 'no message'), {
      source: 'client',
      reqId: req.requestId,
      route: clip(body.route, 200),
      clientRequestId: clip(body.requestId, 64),
      status: typeof body.status === 'number' ? body.status : undefined,
      stack: clip(body.stack, 2000),
      context: body.context && typeof body.context === 'object' ? JSON.stringify(body.context).slice(0, 500) : undefined,
    });
    res.status(204).end();
  }
);

router.get('/info', authRequired, (_req: AuthRequest, res: Response) => {
  res.json({
    appVersion: APP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    databaseSchemaVersion: Number(db.pragma('user_version', { simple: true })),
    node: process.version,
    platform: `${os.platform()} ${os.release()}`,
    serverTime: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
  });
});

router.get('/recent', authRequired, requireRole('admin'), (req: AuthRequest, res: Response) => {
  const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 100));
  const minLevel = (['debug', 'info', 'warn', 'error'].includes(String(req.query.level)) ? req.query.level : 'info') as LogLevel;
  // Logs hold no record content, but other parishes' request lines are still not this parish's business
  const entries = readRecentLogs(limit * 3, minLevel)
    .filter((e) => !e.parishId || e.parishId === req.user!.parishId)
    .slice(-limit);
  res.json({ entries });
});

export default router;
