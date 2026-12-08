// Upgrading a database created by the original version of the app must keep every record.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'srms-migration-'));
process.env.NODE_ENV = 'test';
process.env.SRMS_DATA_DIR = path.join(dir, 'data');
process.env.SRMS_LOG_DIR = path.join(dir, 'logs');
process.env.SRMS_BACKUP_DIR = path.join(dir, 'backups');

after(() => fs.rmSync(dir, { recursive: true, force: true }));

function buildLegacyDatabase(file: string, LEGACY_SCHEMA_V1: string) {
  const db = new Database(file);
  db.exec(LEGACY_SCHEMA_V1);
  const now = '2024-01-01T00:00:00.000Z';
  const parish = db.prepare(
    `INSERT INTO parishes (id, name, diocese, address, city, state, zip_code, domain, is_on_platform, created_at, updated_at)
     VALUES (?, ?, 'Diocese of Example', '1 Example St', 'Springfield', 'TX', '00000', ?, ?, ?, ?)`
  );
  parish.run('p-home', 'St. Example Catholic Church', 'parish-a.example.org', 1, now, now);
  parish.run('p-other', 'Our Lady of Placeholder', null, 0, '2024-02-01T00:00:00.000Z', now);
  db.prepare(`INSERT INTO users (id, email, password_hash, first_name, last_name, role, parish_id, created_at, updated_at)
              VALUES ('u1', 'first@parish-a.example.org', 'x', 'First', 'User', 'secretary', 'p-home', ?, ?)`).run(now, now);
  db.prepare(`INSERT INTO users (id, email, password_hash, first_name, last_name, role, parish_id, created_at, updated_at)
              VALUES ('u2', 'second@parish-a.example.org', 'x', 'Second', 'User', 'secretary', 'p-home', '2024-03-01', '2024-03-01')`).run();
  const person = db.prepare(
    `INSERT INTO persons (id, first_name, last_name, date_of_birth, place_of_birth, father_name, mother_maiden_name, baptism_parish_id, is_baptized_here, created_at, updated_at)
     VALUES (?, ?, 'Sample', '2010-05-05', 'Springfield', 'Father Sample', 'Mother Example', ?, ?, ?, ?)`
  );
  person.run('per1', 'Maria', 'p-home', 1, now, now);
  person.run('per2', 'James', 'p-other', 0, now, now);
  const ev = db.prepare(
    `INSERT INTO sacramental_events (id, person_id, sacrament_type, date, church, minister, minister_type, entry_number, details, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'St. Example', 'Fr. John Doe', 'priest', ?, '{}', ?, ?)`
  );
  ev.run('e1', 'per1', 'baptism', '2010-06-06', '2010-BAP-001', now, now);
  ev.run('e2', 'per2', 'confirmation', '2024-04-04', '2024-CON-001', now, now);
  db.prepare(
    `INSERT INTO notifications (id, sending_parish_id, receiving_parish_id, receiving_parish_name, person_id, sacramental_event_id, sacrament_type, event_date, event_details, status, method, created_at, updated_at)
     VALUES ('n1', 'p-home', 'p-other', 'Our Lady of Placeholder', 'per2', 'e2', 'confirmation', '2024-04-04', '{"personName":"James Sample"}', 'pending', 'paper', ?, ?)`
  ).run(now, now);
  db.prepare(`INSERT INTO audit_logs (id, entity_type, entity_id, action, previous_value, new_value, user_id, created_at)
              VALUES ('a1', 'person', 'per1', 'create', NULL, '{}', 'u1', ?)`).run(now);
  db.close();
}

test('a version 1 database upgrades to the current schema without losing records', async () => {
  const { LEGACY_SCHEMA_V1 } = await import('../src/server/db/legacy-schema-v1.js');
  const { initializeSchema } = await import('../src/server/db/migrations.js');
  const { SCHEMA_VERSION } = await import('../src/server/db/schema.js');

  const file = path.join(dir, 'legacy.db');
  buildLegacyDatabase(file, LEGACY_SCHEMA_V1);

  const db = new Database(file);
  db.pragma('foreign_keys = ON');
  const result = initializeSchema(db, path.join(dir, 'backups'));
  assert.equal(result.fromVersion, 1);
  assert.equal(result.toVersion, SCHEMA_VERSION);
  assert.ok(result.backupPath && fs.existsSync(result.backupPath), 'a backup is written before upgrading');
  assert.equal(db.pragma('user_version', { simple: true }), SCHEMA_VERSION);

  // Every row survived
  assert.equal((db.prepare('SELECT COUNT(*) c FROM persons').get() as any).c, 2);
  assert.equal((db.prepare('SELECT COUNT(*) c FROM sacramental_events').get() as any).c, 2);
  assert.equal((db.prepare('SELECT COUNT(*) c FROM notifications').get() as any).c, 1);
  assert.equal((db.prepare('SELECT COUNT(*) c FROM audit_logs').get() as any).c, 1);

  // Records now belong to the on-platform parish
  const persons = db.prepare('SELECT id, parish_id, first_name, date_of_birth FROM persons ORDER BY id').all() as any[];
  assert.ok(persons.every((p) => p.parish_id === 'p-home'));
  assert.equal(persons[0].date_of_birth, '2010-05-05');
  const events = db.prepare('SELECT parish_id FROM sacramental_events').all() as any[];
  assert.ok(events.every((e) => e.parish_id === 'p-home'));

  // Earliest user becomes the administrator
  assert.equal((db.prepare(`SELECT role FROM users WHERE id = 'u1'`).get() as any).role, 'admin');
  assert.equal((db.prepare(`SELECT role FROM users WHERE id = 'u2'`).get() as any).role, 'secretary');

  // New nullable columns accept missing data (hand-written books often lack them)
  db.prepare(`INSERT INTO persons (id, parish_id, first_name, last_name, created_at, updated_at) VALUES ('per3', 'p-home', 'No', 'Birthdate', 'x', 'x')`).run();
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
  assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');

  // Running again is a no-op
  const again = initializeSchema(db, path.join(dir, 'backups'));
  assert.equal(again.fromVersion, SCHEMA_VERSION);
  assert.equal(again.backupPath, null);
  db.close();
});

test('a brand-new database is created at the current version', async () => {
  const { initializeSchema } = await import('../src/server/db/migrations.js');
  const { SCHEMA_VERSION } = await import('../src/server/db/schema.js');
  const db = new Database(path.join(dir, 'fresh.db'));
  const result = initializeSchema(db, path.join(dir, 'backups'));
  assert.equal(result.created, true);
  assert.equal(db.pragma('user_version', { simple: true }), SCHEMA_VERSION);
  db.close();
});

test('version 2 to 3: entry numbers become unique per register, not per parish', async () => {
  const { initializeSchema } = await import('../src/server/db/migrations.js');
  const db = new Database(path.join(dir, 'v2.db'));
  initializeSchema(db, path.join(dir, 'backups'));
  // Recreate the version 2 state: the old parish-wide index and version number
  db.exec('DROP INDEX IF EXISTS idx_events_parish_register_entry');
  db.exec('CREATE UNIQUE INDEX idx_events_parish_entry ON sacramental_events(parish_id, entry_number)');
  db.pragma('user_version = 2');
  const result = initializeSchema(db, path.join(dir, 'backups'));
  assert.equal(result.fromVersion, 2);
  const names = (db.prepare(`SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'sacramental_events'`).all() as any[]).map((r) => r.name);
  assert.ok(!names.includes('idx_events_parish_entry'));
  assert.ok(names.includes('idx_events_parish_register_entry'));
  db.close();
});
