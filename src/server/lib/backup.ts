// Backups. Two kinds:
//
//  1. Automatic server backups: a full copy of the database written to BACKUP_DIR once a
//     day (and at startup if the newest one is older than a day). The newest
//     SRMS_BACKUP_KEEP copies are kept (default 14). These protect the whole install.
//
//  2. Parish download: an administrator downloads a copy that holds ONLY their parish's
//     records, so one parish can never download another parish's registers from a shared
//     install. The copy is a normal SQLite file the app can open.
//
// Scanned page images live in UPLOAD_DIR and are not inside the database file.
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import db from '../db/index.js';
import { BACKUP_DIR, IS_TEST } from '../config.js';
import { logger, serializeError } from './logger.js';

const KEEP = Math.max(1, Number(process.env.SRMS_BACKUP_KEEP || 14));
const DAY_MS = 86_400_000;
const AUTO_PREFIX = 'auto-';

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function ensureDir(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
}

/** Consistent online copy of the live database (safe while the app is running). */
export async function copyDatabase(destination: string): Promise<void> {
  ensureDir(path.dirname(destination));
  if (fs.existsSync(destination)) fs.unlinkSync(destination);
  await db.backup(destination);
}

export function listAutomaticBackups(): { file: string; path: string; createdAt: Date; bytes: number }[] {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.startsWith(AUTO_PREFIX) && f.endsWith('.db'))
    .map((file) => {
      const full = path.join(BACKUP_DIR, file);
      const st = fs.statSync(full);
      return { file, path: full, createdAt: st.mtime, bytes: st.size };
    })
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export async function runAutomaticBackup(reason: 'startup' | 'daily' | 'manual'): Promise<string | null> {
  try {
    const destination = path.join(BACKUP_DIR, `${AUTO_PREFIX}${stamp()}.db`);
    await copyDatabase(destination);
    const all = listAutomaticBackups();
    for (const old of all.slice(KEEP)) {
      fs.unlinkSync(old.path);
    }
    logger.info('automatic backup written', { reason, file: path.basename(destination), kept: Math.min(all.length, KEEP) });
    return destination;
  } catch (err) {
    logger.error('automatic backup failed', { reason, error: serializeError(err) });
    return null;
  }
}

let timer: NodeJS.Timeout | null = null;

/** Start the daily automatic backup. Disabled in tests and with SRMS_AUTO_BACKUP=0. */
export function startBackupSchedule() {
  if (IS_TEST || process.env.SRMS_AUTO_BACKUP === '0') return;
  const newest = listAutomaticBackups()[0];
  if (!newest || Date.now() - newest.createdAt.getTime() > DAY_MS) {
    void runAutomaticBackup('startup');
  }
  timer = setInterval(() => void runAutomaticBackup('daily'), DAY_MS);
  timer.unref();
}

export function stopBackupSchedule() {
  if (timer) clearInterval(timer);
  timer = null;
}

/**
 * Build a copy of the database that holds only one parish's data.
 * Returns the path of a temporary file the caller must delete after sending it.
 */
export async function createParishBackup(parishId: string): Promise<string> {
  const tmpDir = path.join(BACKUP_DIR, 'tmp');
  ensureDir(tmpDir);
  const full = path.join(tmpDir, `parish-${stamp()}-${Math.random().toString(36).slice(2, 8)}.db`);
  await copyDatabase(full);

  const copy = new Database(full);
  try {
    copy.pragma('journal_mode = DELETE');
    copy.pragma('foreign_keys = OFF');
    copy.transaction(() => {
      const p = parishId;
      copy.prepare(`DELETE FROM ocr_review_queue WHERE document_upload_id NOT IN (SELECT id FROM document_uploads WHERE parish_id = ?)`).run(p);
      copy.prepare(`DELETE FROM document_uploads WHERE parish_id IS NOT ?`).run(p);
      copy.prepare(`DELETE FROM sacramental_events WHERE parish_id IS NOT ?`).run(p);
      copy.prepare(`DELETE FROM persons WHERE parish_id IS NOT ?`).run(p);
      copy.prepare(`DELETE FROM notifications WHERE sending_parish_id IS NOT ? AND receiving_parish_id IS NOT ?`).run(p, p);
      copy.prepare(`DELETE FROM audit_logs WHERE parish_id IS NOT ?`).run(p);
      copy.prepare(`DELETE FROM register_sequences WHERE parish_id IS NOT ?`).run(p);
      copy.prepare(`DELETE FROM record_requests WHERE requesting_parish_id IS NOT ? AND target_parish_id IS NOT ?`).run(p, p);
      copy.prepare(`DELETE FROM invitations WHERE inviting_parish_id IS NOT ?`).run(p);
      copy.prepare(`DELETE FROM parish_domains WHERE parish_id IS NOT ?`).run(p);
      copy.prepare(`DELETE FROM users WHERE parish_id IS NOT ?`).run(p);
      // The parish directory (names and cities of other parishes) stays: records refer to it.
    })();
    copy.exec('VACUUM');
  } finally {
    copy.close();
  }
  return full;
}
