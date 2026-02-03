import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';
import { createTables } from './schema.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dbPath = path.join(__dirname, '../../../data/srms.db');

// Ensure data directory exists
import fs from 'fs';
const dataDir = path.dirname(dbPath);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new Database(dbPath);

// Enable foreign keys
db.pragma('foreign_keys = ON');

// Initialize tables
db.exec(createTables);

export default db;

// Helper function to get next entry number
export function getNextEntryNumber(registerType: string): string {
  const currentYear = new Date().getFullYear();

  const seq = db.prepare(`
    SELECT current_number, year FROM entry_sequences WHERE register_type = ?
  `).get(registerType) as { current_number: number; year: number } | undefined;

  let nextNumber = 1;

  if (seq) {
    if (seq.year !== currentYear) {
      // New year, reset sequence
      db.prepare(`
        UPDATE entry_sequences SET current_number = 1, year = ? WHERE register_type = ?
      `).run(currentYear, registerType);
      nextNumber = 1;
    } else {
      nextNumber = seq.current_number + 1;
      db.prepare(`
        UPDATE entry_sequences SET current_number = ? WHERE register_type = ?
      `).run(nextNumber, registerType);
    }
  }

  // Format: YEAR-TYPE-NUMBER (e.g., 2026-BAP-001)
  const typePrefix = {
    baptism: 'BAP',
    first_communion: 'FC',
    confirmation: 'CON',
    marriage: 'MAR',
    death: 'DEA',
    profession_of_faith: 'POF'
  }[registerType] || 'UNK';

  return `${currentYear}-${typePrefix}-${String(nextNumber).padStart(3, '0')}`;
}
