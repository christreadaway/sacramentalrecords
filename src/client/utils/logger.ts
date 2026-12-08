// Browser-side logging.
//
// Keeps the last 200 events in memory (and in sessionStorage so a reload keeps them),
// sends warnings and errors to the server log, and builds a "debug report" the user can
// copy and paste into a bug report or Claude Code.
//
// PRIVACY RULE: never log names, dates of birth, or any record content. Log what
// happened (action, page, status, request id), not who it happened to.

export type ClientLogLevel = 'info' | 'warn' | 'error';

export interface ClientLogEntry {
  ts: string;
  level: ClientLogLevel;
  message: string;
  route?: string;
  requestId?: string;
  status?: number;
  stack?: string;
  context?: Record<string, unknown>;
}

const MAX_ENTRIES = 200;
const STORAGE_KEY = 'srms_client_log';
let buffer: ClientLogEntry[] = [];

try {
  buffer = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '[]');
} catch {
  buffer = [];
}

function persist() {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(buffer.slice(-MAX_ENTRIES)));
  } catch {
    // storage full or unavailable; the in-memory buffer still works
  }
}

function currentRoute(): string {
  // Path only. Ids in the path are opaque UUIDs; query strings are dropped (they can hold search terms).
  return window.location.pathname;
}

function sendToServer(entry: ClientLogEntry) {
  try {
    const body = JSON.stringify(entry);
    if (navigator.sendBeacon) {
      navigator.sendBeacon('/api/logs/client', new Blob([body], { type: 'application/json' }));
    } else {
      fetch('/api/logs/client', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
    }
  } catch {
    // never let logging break the app
  }
}

export function log(level: ClientLogLevel, message: string, extra: Omit<ClientLogEntry, 'ts' | 'level' | 'message'> = {}) {
  const entry: ClientLogEntry = { ts: new Date().toISOString(), level, message, route: currentRoute(), ...extra };
  buffer.push(entry);
  if (buffer.length > MAX_ENTRIES) buffer = buffer.slice(-MAX_ENTRIES);
  persist();
  if (level !== 'info') sendToServer(entry);
  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console
    (level === 'error' ? console.error : level === 'warn' ? console.warn : console.info)(`[srms] ${message}`, extra);
  }
}

export const clientLog = {
  info: (message: string, extra?: Omit<ClientLogEntry, 'ts' | 'level' | 'message'>) => log('info', message, extra),
  warn: (message: string, extra?: Omit<ClientLogEntry, 'ts' | 'level' | 'message'>) => log('warn', message, extra),
  error: (message: string, extra?: Omit<ClientLogEntry, 'ts' | 'level' | 'message'>) => log('error', message, extra),
};

export function getClientLog(): ClientLogEntry[] {
  return [...buffer];
}

/** Catch errors nothing else caught. Call once at startup. */
export function installGlobalErrorHandlers() {
  window.addEventListener('error', (event) => {
    log('error', `Uncaught error: ${event.message}`, { stack: event.error?.stack?.split('\n').slice(0, 8).join('\n') });
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason: any = event.reason;
    log('error', `Unhandled promise rejection: ${reason?.message || String(reason)}`, {
      stack: reason?.stack?.split('\n').slice(0, 8).join('\n'),
    });
  });
}

/**
 * Plain-text report for pasting into a bug report or Claude Code.
 * serverEntries come from GET /api/logs/recent (administrators only).
 */
export function buildDebugReport(opts: { appVersion?: string; serverInfo?: unknown; serverEntries?: unknown[] } = {}): string {
  const lines: string[] = [];
  lines.push('=== Sacramental Records debug report ===');
  lines.push(`Generated: ${new Date().toISOString()}`);
  lines.push(`App version: ${opts.appVersion || 'unknown'}`);
  lines.push(`Page: ${currentRoute()}`);
  lines.push(`Browser: ${navigator.userAgent}`);
  lines.push(`Screen: ${window.innerWidth}x${window.innerHeight}`);
  if (opts.serverInfo) lines.push(`Server: ${JSON.stringify(opts.serverInfo)}`);
  lines.push('');
  lines.push(`--- Browser log (last ${Math.min(buffer.length, 50)} of ${buffer.length}) ---`);
  for (const e of buffer.slice(-50)) {
    lines.push(
      `${e.ts} ${e.level.toUpperCase()} ${e.message}` +
        (e.route ? ` route=${e.route}` : '') +
        (e.status ? ` status=${e.status}` : '') +
        (e.requestId ? ` reqId=${e.requestId}` : '')
    );
    if (e.stack) lines.push('    ' + e.stack.replace(/\n/g, '\n    '));
  }
  if (opts.serverEntries && opts.serverEntries.length) {
    lines.push('');
    lines.push(`--- Server log (last ${opts.serverEntries.length}) ---`);
    for (const e of opts.serverEntries) lines.push(JSON.stringify(e));
  }
  lines.push('=== end of report ===');
  return lines.join('\n');
}
