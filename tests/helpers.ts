// Test helpers: every test file gets its own server process, port, and throwaway data
// folder, so tests never touch data/ and can run in parallel.
import { spawn, execFileSync, ChildProcess } from 'child_process';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEMO_PASSWORD = 'sacraments123';
export const USERS = {
  adminA: 'admin@parish-a.example.org',
  secretaryA: 'secretary@parish-a.example.org',
  adminB: 'admin@parish-b.example.org',
};

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, () => {
      const port = (srv.address() as net.AddressInfo).port;
      srv.close(() => resolve(port));
    });
  });
}

export interface CallResult<T = any> {
  status: number;
  body: T;
  headers: Headers;
  bytes?: Buffer;
}

export interface TestServer {
  base: string;
  dir: string;
  env: Record<string, string>;
  call<T = any>(method: string, apiPath: string, body?: unknown, token?: string): Promise<CallResult<T>>;
  upload<T = any>(apiPath: string, form: FormData, token: string): Promise<CallResult<T>>;
  login(email: string, password?: string): Promise<{ token: string; user: any; parish: any }>;
  stop(): Promise<void>;
  serverOutput(): string;
}

export function testEnv(dir: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    ...(process.env as Record<string, string>),
    NODE_ENV: 'test',
    SRMS_DATA_DIR: path.join(dir, 'data'),
    SRMS_LOG_DIR: path.join(dir, 'logs'),
    SRMS_BACKUP_DIR: path.join(dir, 'backups'),
    SRMS_QUIET: '1',
    SRMS_DISABLE_RATE_LIMIT: '1',
    SRMS_AUTO_BACKUP: '0',
    ...extra,
  };
}

export async function startServer(opts: { seed?: boolean; env?: Record<string, string> } = {}): Promise<TestServer> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'srms-test-'));
  const env = testEnv(dir, opts.env);
  if (opts.seed !== false) {
    execFileSync(process.execPath, ['--import', 'tsx', 'src/server/db/seed.ts'], { env, cwd: ROOT, stdio: 'pipe' });
  }
  const port = await freePort();
  let output = '';
  const child: ChildProcess = spawn(process.execPath, ['--import', 'tsx', 'src/server/index.ts'], {
    env: { ...env, PORT: String(port) },
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout?.on('data', (d) => (output += d));
  child.stderr?.on('data', (d) => (output += d));

  const base = `http://127.0.0.1:${port}/api`;
  const deadline = Date.now() + 30_000;
  for (;;) {
    if (child.exitCode !== null) throw new Error(`server exited early:\n${output}`);
    try {
      const r = await fetch(`${base}/health`);
      if (r.ok) break;
    } catch {
      // not up yet
    }
    if (Date.now() > deadline) throw new Error(`server did not start:\n${output}`);
    await new Promise((r) => setTimeout(r, 150));
  }

  async function parse(r: Response): Promise<CallResult> {
    const ct = r.headers.get('content-type') || '';
    if (ct.includes('application/json')) return { status: r.status, body: await r.json(), headers: r.headers };
    const bytes = Buffer.from(await r.arrayBuffer());
    return { status: r.status, body: ct.startsWith('text/') ? bytes.toString('utf8') : bytes, headers: r.headers, bytes };
  }

  const server: TestServer = {
    base,
    dir,
    env,
    async call(method, apiPath, body, token) {
      const headers: Record<string, string> = {};
      if (token) headers.authorization = `Bearer ${token}`;
      if (body !== undefined) headers['content-type'] = 'application/json';
      const r = await fetch(base + apiPath, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      return parse(r);
    },
    async upload(apiPath, form, token) {
      const r = await fetch(base + apiPath, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form });
      return parse(r);
    },
    async login(email, password = DEMO_PASSWORD) {
      const r = await server.call('POST', '/auth/login', { email, password });
      if (r.status !== 200) throw new Error(`login failed for ${email}: ${r.status} ${JSON.stringify(r.body)}`);
      return r.body;
    },
    async stop() {
      if (child.exitCode === null) {
        const exited = new Promise((r) => child.once('exit', r));
        child.kill('SIGTERM');
        await Promise.race([exited, new Promise((r) => setTimeout(r, 4000))]);
        if (child.exitCode === null) child.kill('SIGKILL');
      }
      fs.rmSync(dir, { recursive: true, force: true });
    },
    serverOutput: () => output,
  };
  return server;
}

/** Find a seeded person in the caller's parish by first and last name. */
export async function findPerson(s: TestServer, token: string, first: string, last: string): Promise<any> {
  const r = await s.call('GET', `/persons?search=${encodeURIComponent(`${first} ${last}`)}&limit=50`, undefined, token);
  const match = (r.body.data || []).find((p: any) => p.firstName === first && p.lastName === last);
  if (!match) throw new Error(`seed person ${first} ${last} not found: ${JSON.stringify(r.body)}`);
  return match;
}
