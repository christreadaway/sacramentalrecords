import Database from 'better-sqlite3';
import { BACKUP_DIR, DB_PATH } from '../config.js';
import { initializeSchema } from './migrations.js';

const db = new Database(DB_PATH);

// WAL lets readers and the writer work at the same time and makes online backups safe.
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');
db.pragma('foreign_keys = ON');

export const schemaResult = initializeSchema(db, BACKUP_DIR);

export default db;

/**
 * @deprecated TEMPORARY shim so routes not yet migrated keep running.
 * Use nextEntryNumber(parishId, sacramentType, eventDate) from lib/registers.ts.
 * Delete this once no route imports it.
 */
export function getNextEntryNumber(registerType: string): string {
  const parish = db.prepare(`SELECT id FROM parishes WHERE is_on_platform = 1 ORDER BY created_at LIMIT 1`).get() as any;
  const year = new Date().getFullYear();
  const prefix = `${year}-${({ baptism: 'BAP', first_communion: 'FC', confirmation: 'CON', marriage: 'MAR', death: 'DEA' } as any)[registerType] || 'UNK'}-`;
  const rows = db.prepare(`SELECT entry_number FROM sacramental_events WHERE entry_number LIKE ?`).all(`${prefix}%`) as any[];
  const max = rows.reduce((m, r) => Math.max(m, parseInt(String(r.entry_number).slice(prefix.length), 10) || 0), 0);
  void parish;
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
}
