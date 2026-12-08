import Database from 'better-sqlite3';
import { BACKUP_DIR, DB_PATH } from '../config.js';
import { initializeSchema } from './migrations.js';

const db: Database.Database = new Database(DB_PATH);

// WAL lets readers and the writer work at the same time and makes online backups safe.
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');
db.pragma('foreign_keys = ON');

export const schemaResult = initializeSchema(db, BACKUP_DIR);

export default db;
