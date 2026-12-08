// Register numbering, parish-scoped lookups, and the audit trail.
import { randomUUID as uuidv4 } from 'crypto';
import db from '../db/index.js';
import { conflict, notFound } from './http.js';
import type { AuthUser } from '../middleware/auth.js';
import { REGISTER_OF_SQL } from '../db/schema.js';

export const REGISTER_PREFIX: Record<string, string> = {
  baptism: 'BAP',
  first_communion: 'FC',
  confirmation: 'CON',
  marriage: 'MAR',
  death: 'DEA',
};

/** Receptions into full communion (profession of faith) are entered in the baptismal register. */
export function registerTypeFor(sacramentType: string): string {
  return sacramentType === 'profession_of_faith' ? 'baptism' : sacramentType;
}

/** SQL that orders entry numbers like 2026-BAP-9 before 2026-BAP-10 (not as text). */
export function entryOrderSql(column = 'se.entry_number'): string {
  const prefix = `rtrim(${column}, '0123456789')`;
  return `${prefix}, CAST(substr(${column}, length(${prefix}) + 1) AS INTEGER), ${column}`;
}

const REGISTER_LABEL: Record<string, string> = {
  baptism: 'Baptism',
  first_communion: 'First Communion',
  confirmation: 'Confirmation',
  marriage: 'Marriage',
  death: 'Death',
};

/** Is this entry number already used in the same register (each book numbers its own entries)? */
export function isEntryNumberTaken(parishId: string, sacramentType: string, entryNumber: string, excludeEventId?: string): boolean {
  const params: string[] = [parishId, entryNumber, registerTypeFor(sacramentType)];
  if (excludeEventId) params.push(excludeEventId);
  const row = db
    .prepare(
      `SELECT id FROM sacramental_events
       WHERE parish_id = ? AND entry_number = ? AND ${REGISTER_OF_SQL} = ? ${excludeEventId ? 'AND id != ?' : ''} LIMIT 1`
    )
    .get(...params);
  return !!row;
}

export function assertEntryNumberFree(parishId: string, sacramentType: string, entryNumber: string, excludeEventId?: string) {
  if (isEntryNumberTaken(parishId, sacramentType, entryNumber, excludeEventId)) {
    const register = REGISTER_LABEL[registerTypeFor(sacramentType)] || 'this';
    throw conflict(`Entry number ${entryNumber} is already used in your ${register} register`);
  }
}

/**
 * Next entry number for a parish's register, numbered within the year of the event
 * (format YEAR-TYPE-NNN, e.g. 2026-BAP-001). Call inside a db.transaction so a failed
 * insert does not burn a number. Numbers already used (for example ones typed in from a
 * historical book) are skipped.
 */
export function nextEntryNumber(parishId: string, sacramentType: string, eventDate: string): string {
  const registerType = registerTypeFor(sacramentType);
  const year = Number(eventDate.slice(0, 4)) || new Date().getFullYear();
  const prefix = `${year}-${REGISTER_PREFIX[registerType] || 'UNK'}-`;

  let row = db
    .prepare(`SELECT current_number FROM register_sequences WHERE parish_id = ? AND register_type = ? AND year = ?`)
    .get(parishId, registerType, year) as { current_number: number } | undefined;

  if (!row) {
    // First entry for this register and year: continue after any numbers already present
    const existing = db
      .prepare(`SELECT entry_number FROM sacramental_events WHERE parish_id = ? AND entry_number LIKE ?`)
      .all(parishId, `${prefix}%`) as { entry_number: string }[];
    const max = existing.reduce((acc, r) => {
      const n = parseInt(r.entry_number.slice(prefix.length), 10);
      return Number.isFinite(n) && n > acc ? n : acc;
    }, 0);
    db.prepare(
      `INSERT INTO register_sequences (parish_id, register_type, year, current_number) VALUES (?, ?, ?, ?)`
    ).run(parishId, registerType, year, max);
    row = { current_number: max };
  }

  let next = row.current_number + 1;
  let candidate = `${prefix}${String(next).padStart(3, '0')}`;
  while (isEntryNumberTaken(parishId, sacramentType, candidate)) {
    next += 1;
    candidate = `${prefix}${String(next).padStart(3, '0')}`;
  }
  db.prepare(
    `UPDATE register_sequences SET current_number = ? WHERE parish_id = ? AND register_type = ? AND year = ?`
  ).run(next, parishId, registerType, year);
  return candidate;
}

/** Fetch a person row that belongs to the caller's parish, or throw 404. */
export function getOwnPersonRow(parishId: string, personId: string): any {
  const row = db.prepare(`SELECT * FROM persons WHERE id = ? AND parish_id = ?`).get(personId, parishId);
  if (!row) throw notFound('Person');
  return row;
}

/** Fetch a register entry that belongs to the caller's parish, or throw 404. */
export function getOwnEventRow(parishId: string, eventId: string): any {
  const row = db.prepare(`SELECT * FROM sacramental_events WHERE id = ? AND parish_id = ?`).get(eventId, parishId);
  if (!row) throw notFound('Sacramental record');
  return row;
}

export type AuditAction =
  | 'create'
  | 'update'
  | 'annotate'
  | 'delete'
  | 'status_change'
  | 'export'
  | 'login'
  | 'login_failed'
  | 'invite'
  | 'deactivate'
  | 'reactivate'
  | 'revoke'
  | 'backup';

/**
 * Append to the audit trail. The audit trail lives inside the database with the records
 * it describes (it is part of the register), so it may hold record content. It never
 * goes to the log files.
 */
export function logAudit(
  user: Pick<AuthUser, 'id' | 'parishId'> | null | undefined,
  entityType: string,
  entityId: string,
  action: AuditAction,
  previousValue: unknown,
  newValue: unknown
) {
  db.prepare(
    `INSERT INTO audit_logs (id, parish_id, user_id, entity_type, entity_id, action, previous_value, new_value, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
  ).run(
    uuidv4(),
    user?.parishId ?? null,
    user?.id ?? null,
    entityType,
    entityId,
    action,
    previousValue === undefined || previousValue === null ? null : JSON.stringify(previousValue),
    newValue === undefined || newValue === null ? null : JSON.stringify(newValue)
  );
}
