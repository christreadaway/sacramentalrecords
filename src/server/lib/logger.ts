// Structured application logging.
//
// Every log entry is one JSON object per line in logs/srms-YYYY-MM-DD.log, which makes
// the files easy to search and easy to paste into a bug report.
//
// PRIVACY RULE: sacramental records are deeply personal. Never pass names, dates of
// birth, addresses, sponsors, request bodies, or search terms to the logger. Log ids,
// routes, status codes, timings, and error messages only.
import fs from 'fs';
import path from 'path';
import { LOG_DIR, LOG_RETENTION_DAYS, IS_TEST } from '../config.js';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  ts: string;
  level: LogLevel;
  msg: string;
  [key: string]: unknown;
}

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const MIN_LEVEL: LogLevel = (process.env.SRMS_LOG_LEVEL as LogLevel) || (IS_TEST ? 'warn' : 'info');
const CONSOLE_ENABLED = process.env.SRMS_LOG_CONSOLE !== '0' && !IS_TEST;

function fileForDate(date: Date): string {
  const day = date.toISOString().slice(0, 10);
  return path.join(LOG_DIR, `srms-${day}.log`);
}

export function serializeError(err: unknown): Record<string, unknown> {
  if (err instanceof Error) {
    const anyErr = err as any;
    return {
      name: err.name,
      message: err.message,
      code: anyErr.code,
      stack: err.stack?.split('\n').slice(0, 12).join('\n'),
    };
  }
  return { message: String(err) };
}

function write(level: LogLevel, msg: string, fields: Record<string, unknown> = {}) {
  if (LEVEL_ORDER[level] < LEVEL_ORDER[MIN_LEVEL]) return;
  const entry: LogEntry = { ts: new Date().toISOString(), level, msg, ...fields };
  if (entry.err !== undefined && !(typeof entry.err === 'object' && entry.err && 'message' in (entry.err as any) && !(entry.err instanceof Error))) {
    entry.err = serializeError(entry.err);
  }
  const line = JSON.stringify(entry);
  try {
    fs.appendFileSync(fileForDate(new Date()), line + '\n');
  } catch {
    // Logging must never crash the app. Fall through to the console.
  }
  if (CONSOLE_ENABLED) {
    const pretty = `[${entry.ts}] ${level.toUpperCase()} ${msg}` +
      (fields.reqId ? ` reqId=${fields.reqId}` : '') +
      (fields.status ? ` status=${fields.status}` : '') +
      (fields.ms !== undefined ? ` ${fields.ms}ms` : '');
    if (level === 'error') console.error(pretty, entry.err ? (entry.err as any).stack || '' : '');
    else if (level === 'warn') console.warn(pretty);
    else console.log(pretty);
  }
}

export const logger = {
  debug: (msg: string, fields?: Record<string, unknown>) => write('debug', msg, fields),
  info: (msg: string, fields?: Record<string, unknown>) => write('info', msg, fields),
  warn: (msg: string, fields?: Record<string, unknown>) => write('warn', msg, fields),
  error: (msg: string, fields?: Record<string, unknown>) => write('error', msg, fields),
};

/** Read the most recent log entries (newest last), looking back across a few days of files. */
export function readRecentLogs(limit = 200, minLevel: LogLevel = 'debug'): LogEntry[] {
  const results: LogEntry[] = [];
  const now = Date.now();
  for (let daysBack = 0; daysBack < 3 && results.length < limit; daysBack++) {
    const file = fileForDate(new Date(now - daysBack * 86400000));
    if (!fs.existsSync(file)) continue;
    const lines = fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean);
    const parsed: LogEntry[] = [];
    for (const line of lines) {
      try {
        const entry = JSON.parse(line) as LogEntry;
        if (LEVEL_ORDER[entry.level] >= LEVEL_ORDER[minLevel]) parsed.push(entry);
      } catch {
        // skip a partially written line
      }
    }
    results.unshift(...parsed.slice(-(limit - results.length)));
  }
  return results.slice(-limit);
}

/** Delete log files older than the retention window. Called once at startup. */
export function pruneOldLogs() {
  try {
    const cutoff = Date.now() - LOG_RETENTION_DAYS * 86400000;
    for (const name of fs.readdirSync(LOG_DIR)) {
      const match = /^srms-(\d{4}-\d{2}-\d{2})\.log$/.exec(name);
      if (match && new Date(match[1]).getTime() < cutoff) {
        fs.unlinkSync(path.join(LOG_DIR, name));
      }
    }
  } catch (err) {
    logger.warn('log pruning failed', { err: serializeError(err) });
  }
}
