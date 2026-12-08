// Schema creation and upgrades.
//
// Rules for upgrades:
//   1. Never drop or lose a record. Tables are rebuilt by copying every row.
//   2. Take a full copy of the database file before touching anything.
//   3. Each step runs inside one transaction, so a failure leaves the old data intact.
import type Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import {
  AUDIT_LOGS_TABLE,
  INDEXES,
  LATEST_SCHEMA,
  NOTIFICATIONS_TABLE,
  PERSONS_TABLE,
  REGISTER_SEQUENCES_TABLE,
  SCHEMA_VERSION,
  UNIQUE_ENTRY_INDEX,
} from './schema.js';
import { logger, serializeError } from '../lib/logger.js';

type DB = Database.Database;

function tableExists(db: DB, name: string): boolean {
  return !!db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name);
}

function columnExists(db: DB, table: string, column: string): boolean {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some((c) => c.name === column);
}

function addColumnIfMissing(db: DB, table: string, column: string, definition: string) {
  if (!columnExists(db, table, column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

/** Copy the database to the backups folder before an upgrade. */
function backupBeforeMigration(db: DB, backupDir: string, fromVersion: number): string | null {
  try {
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const target = path.join(backupDir, `pre-upgrade-v${fromVersion}-${stamp}.db`);
    db.prepare('VACUUM INTO ?').run(target);
    return target;
  } catch (err) {
    logger.error('pre-upgrade backup failed', { err: serializeError(err) });
    throw new Error('Could not back up the database before upgrading it. Nothing was changed.');
  }
}

/**
 * Version 1 (original) to version 2:
 *  - persons gain parish_id (records belong to one parish) and allow missing birth/parent data
 *  - sacramental_events.parish_id is set to the owning parish for every entry
 *  - notifications allow hand-logged incoming notices and track the receiving parish's record
 *  - audit_logs record parish and user, and accept new entity types and actions
 *  - entry numbers are sequenced per parish, per register, per year
 *  - each parish gets an administrator (its earliest user)
 */
function migrateV1toV2(db: DB) {
  const defaultParish = db
    .prepare(`SELECT id FROM parishes WHERE is_on_platform = 1 ORDER BY created_at, rowid LIMIT 1`)
    .get() as { id: string } | undefined;
  const defaultParishId = defaultParish?.id ?? null;

  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      addColumnIfMissing(db, 'parishes', 'last_backup_at', 'TEXT');

      // persons: rebuild with parish_id and relaxed NOT NULLs
      db.exec(PERSONS_TABLE.replace('CREATE TABLE IF NOT EXISTS persons', 'CREATE TABLE persons_v2'));
      const personCols = [
        'id', 'first_name', 'middle_name', 'last_name', 'maiden_name', 'confirmation_name',
        'date_of_birth', 'place_of_birth', 'father_name', 'mother_maiden_name',
        'current_address', 'city', 'state', 'zip_code', 'phone', 'email',
        'baptism_date', 'baptism_place', 'baptism_church', 'baptism_church_city', 'baptism_parish_id',
        'baptism_minister', 'baptism_minister_type', 'baptism_sponsors', 'baptism_entry_number',
        'other_denomination', 'other_denomination_church', 'other_denomination_date',
        'profession_of_faith_date', 'is_baptized_here', 'notes', 'created_at', 'updated_at',
      ].join(', ');
      db.prepare(
        `INSERT INTO persons_v2 (${personCols}, parish_id) SELECT ${personCols}, ? FROM persons`
      ).run(defaultParishId);
      db.exec(`DROP TABLE persons; ALTER TABLE persons_v2 RENAME TO persons;`);

      // Every register entry belongs to the parish that keeps the person's record
      db.exec(`
        UPDATE sacramental_events
        SET parish_id = (SELECT parish_id FROM persons WHERE persons.id = sacramental_events.person_id)
      `);

      // notifications: rebuild
      db.exec(NOTIFICATIONS_TABLE.replace('CREATE TABLE IF NOT EXISTS notifications', 'CREATE TABLE notifications_v2'));
      db.exec(`
        INSERT INTO notifications_v2 (
          id, sending_parish_id, sending_parish_name, receiving_parish_id, receiving_parish_name,
          person_id, sacramental_event_id, receiving_person_id, sacrament_type, event_date, event_details,
          status, method, date_sent, date_received, date_recorded, notes, created_at, updated_at
        )
        SELECT
          id, sending_parish_id, NULL, receiving_parish_id, receiving_parish_name,
          NULLIF(person_id, ''), NULLIF(sacramental_event_id, ''), NULL, sacrament_type, event_date, event_details,
          status, method, date_sent, date_received, date_recorded, notes, created_at, updated_at
        FROM notifications;
        DROP TABLE notifications;
        ALTER TABLE notifications_v2 RENAME TO notifications;
      `);

      // audit_logs: rebuild without restrictive CHECKs, with parish/user columns
      db.exec(AUDIT_LOGS_TABLE.replace('CREATE TABLE IF NOT EXISTS audit_logs', 'CREATE TABLE audit_logs_v2'));
      db.exec(`
        INSERT INTO audit_logs_v2 (id, parish_id, user_id, entity_type, entity_id, action, previous_value, new_value, created_at)
        SELECT id, NULL, user_id, entity_type, entity_id, action, previous_value, new_value, created_at FROM audit_logs;
        DROP TABLE audit_logs;
        ALTER TABLE audit_logs_v2 RENAME TO audit_logs;
      `);

      // Per-parish entry numbering replaces the old global counters
      db.exec(REGISTER_SEQUENCES_TABLE);
      db.exec(`DROP TABLE IF EXISTS entry_sequences`);

      addColumnIfMissing(db, 'invitations', 'kind', `TEXT NOT NULL DEFAULT 'parish'`);
      addColumnIfMissing(db, 'invitations', 'role', 'TEXT');
      addColumnIfMissing(db, 'document_uploads', 'ocr_language', `TEXT NOT NULL DEFAULT 'eng'`);

      // Every parish needs an administrator to manage staff and settings
      db.exec(`
        UPDATE users SET role = 'admin'
        WHERE id IN (
          SELECT u.id FROM users u
          WHERE u.parish_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM users a WHERE a.parish_id = u.parish_id AND a.role = 'admin')
            AND u.rowid = (SELECT MIN(rowid) FROM users x WHERE x.parish_id = u.parish_id)
        )
      `);

      db.exec(INDEXES);

      const problems = db.prepare('PRAGMA foreign_key_check').all();
      if (problems.length > 0) {
        logger.warn('foreign key problems found after upgrade (data kept as is)', { count: problems.length });
      }
    })();
  } finally {
    db.pragma('foreign_keys = ON');
  }
}

/**
 * Version 2 to version 3: entry numbers are unique per register instead of per parish,
 * so a historical book number like "101" can be used in more than one register.
 * Only an index changes; no rows are touched.
 */
function migrateV2toV3(db: DB) {
  db.exec('DROP INDEX IF EXISTS idx_events_parish_entry');
}

const STEPS: Record<number, (db: DB) => void> = {
  1: migrateV1toV2, // upgrades a version 1 database to version 2
  2: migrateV2toV3, // per-register entry numbers
};

function ensureUniqueEntryIndex(db: DB) {
  try {
    db.exec(UNIQUE_ENTRY_INDEX);
  } catch (err) {
    // An old database can hold duplicate entry numbers. Keep the data, warn, and carry on.
    logger.warn('entry numbers are not unique in this database; duplicate check index not created', {
      err: serializeError(err),
    });
  }
}

export interface SchemaResult {
  created: boolean;
  fromVersion: number;
  toVersion: number;
  backupPath: string | null;
}

export function initializeSchema(db: DB, backupDir: string): SchemaResult {
  const hasPersons = tableExists(db, 'persons');
  let version = Number(db.pragma('user_version', { simple: true }));

  if (!hasPersons) {
    db.exec(LATEST_SCHEMA);
    db.pragma(`user_version = ${SCHEMA_VERSION}`);
    return { created: true, fromVersion: 0, toVersion: SCHEMA_VERSION, backupPath: null };
  }

  // Databases created before versioning existed report 0; they are version 1.
  if (version === 0) version = 1;

  if (version > SCHEMA_VERSION) {
    throw new Error(
      `This database was created by a newer version of the app (schema ${version}). ` +
        `Update the app before opening it.`
    );
  }

  const fromVersion = version;
  let backupPath: string | null = null;
  if (version < SCHEMA_VERSION) {
    backupPath = backupBeforeMigration(db, backupDir, version);
    logger.info('upgrading database schema', { fromVersion: version, toVersion: SCHEMA_VERSION, backupPath });
    while (version < SCHEMA_VERSION) {
      const step = STEPS[version];
      if (!step) throw new Error(`No upgrade step from schema version ${version}`);
      step(db);
      version += 1;
      db.pragma(`user_version = ${version}`);
    }
    logger.info('database schema upgraded', { toVersion: version });
  }

  ensureUniqueEntryIndex(db);
  return { created: false, fromVersion, toVersion: SCHEMA_VERSION, backupPath };
}
