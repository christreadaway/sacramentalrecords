// Central configuration. Every path and secret the server uses is resolved here
// so tests and deployments can point the app at their own folders with env vars.
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// src/server (dev via tsx) and dist/server (built) are both two levels below the repo root
export const ROOT_DIR = path.resolve(__dirname, '../..');

export const IS_PRODUCTION = process.env.NODE_ENV === 'production';
export const IS_TEST = process.env.NODE_ENV === 'test';

export const DATA_DIR = path.resolve(process.env.SRMS_DATA_DIR || path.join(ROOT_DIR, 'data'));
export const DB_PATH = path.resolve(process.env.SRMS_DB_PATH || path.join(DATA_DIR, 'srms.db'));
export const UPLOAD_DIR = path.resolve(process.env.SRMS_UPLOAD_DIR || path.join(DATA_DIR, 'uploads', 'documents'));
export const BACKUP_DIR = path.resolve(process.env.SRMS_BACKUP_DIR || path.join(ROOT_DIR, 'backups'));
export const LOG_DIR = path.resolve(process.env.SRMS_LOG_DIR || path.join(ROOT_DIR, 'logs'));
export const LOG_RETENTION_DAYS = Number(process.env.SRMS_LOG_RETENTION_DAYS || 30);

export const PORT = Number(process.env.PORT || 3000);

// Comma-separated list of browser origins allowed to call the API directly.
// In development the Vite proxy makes requests same-origin, so nothing is needed.
export const CORS_ORIGINS = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

for (const dir of [DATA_DIR, path.dirname(DB_PATH), UPLOAD_DIR, LOG_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

/**
 * JWT signing secret.
 * Production: JWT_SECRET must be set (the server refuses to start otherwise).
 * Development: a random secret is generated once and kept in data/.jwt-secret so
 * logins survive restarts without anyone shipping a hard-coded secret.
 */
function resolveJwtSecret(): string {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32) {
    return process.env.JWT_SECRET;
  }
  if (IS_PRODUCTION) {
    throw new Error(
      'JWT_SECRET must be set to a random string of at least 32 characters in production. ' +
        'Generate one with: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"'
    );
  }
  const secretFile = path.join(DATA_DIR, '.jwt-secret');
  if (fs.existsSync(secretFile)) {
    const existing = fs.readFileSync(secretFile, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretFile, generated, { mode: 0o600 });
  return generated;
}

export const JWT_SECRET = resolveJwtSecret();
export const JWT_EXPIRES_IN = '12h';

export const APP_VERSION = (() => {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
    return String(pkg.version || '0.0.0');
  } catch {
    return '0.0.0';
  }
})();
