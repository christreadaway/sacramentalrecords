// Small in-memory rate limiter (no extra dependency). Good enough for a single server
// process, which is how this app runs. Keys are hashed so no email addresses sit in memory.
import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { logger } from '../lib/logger.js';

interface Bucket {
  count: number;
  resetAt: number;
}

export function rateLimit(opts: {
  name: string;
  windowMs: number;
  max: number;
  key?: (req: Request) => string;
  message?: string;
}) {
  const buckets = new Map<string, Bucket>();

  // Sweep expired buckets so memory stays flat
  setInterval(() => {
    const now = Date.now();
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
  }, Math.min(opts.windowMs, 60_000)).unref();

  return (req: Request, res: Response, next: NextFunction) => {
    if (process.env.SRMS_DISABLE_RATE_LIMIT === '1') return next();
    const rawKey = `${req.ip}|${opts.key ? opts.key(req) : ''}`;
    const key = crypto.createHash('sha256').update(rawKey).digest('hex').slice(0, 24);
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + opts.windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    if (bucket.count > opts.max) {
      const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      logger.warn('rate limit hit', { limiter: opts.name, reqId: (req as any).requestId });
      return res.status(429).json({
        error: opts.message || `Too many attempts. Please wait ${Math.ceil(retryAfter / 60)} minute(s) and try again.`,
        code: 'RATE_LIMITED',
        requestId: (req as any).requestId,
      });
    }
    next();
  };
}
