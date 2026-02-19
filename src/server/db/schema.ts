// Database Schema for Sacramental Records Management System

export const createTables = `
-- Parishes table
CREATE TABLE IF NOT EXISTS parishes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  diocese TEXT NOT NULL,
  address TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  zip_code TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  is_on_platform INTEGER DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Persons table (central hub for all sacramental data)
CREATE TABLE IF NOT EXISTS persons (
  id TEXT PRIMARY KEY,
  first_name TEXT NOT NULL,
  middle_name TEXT,
  last_name TEXT NOT NULL,
  maiden_name TEXT,
  confirmation_name TEXT,
  date_of_birth TEXT NOT NULL,
  place_of_birth TEXT NOT NULL,
  father_name TEXT NOT NULL,
  mother_maiden_name TEXT NOT NULL,
  current_address TEXT,
  city TEXT,
  state TEXT,
  zip_code TEXT,
  phone TEXT,
  email TEXT,

  -- Baptism information
  baptism_date TEXT,
  baptism_place TEXT,
  baptism_church TEXT,
  baptism_church_city TEXT,
  baptism_parish_id TEXT,
  baptism_minister TEXT,
  baptism_minister_type TEXT,
  baptism_sponsors TEXT,
  baptism_entry_number TEXT,

  -- Other denomination baptism
  other_denomination TEXT,
  other_denomination_church TEXT,
  other_denomination_date TEXT,
  profession_of_faith_date TEXT,

  is_baptized_here INTEGER DEFAULT 0,
  notes TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (baptism_parish_id) REFERENCES parishes(id)
);

-- Sacramental Events table
CREATE TABLE IF NOT EXISTS sacramental_events (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  sacrament_type TEXT NOT NULL CHECK (sacrament_type IN ('baptism', 'first_communion', 'confirmation', 'marriage', 'death', 'profession_of_faith')),
  date TEXT NOT NULL,
  church TEXT NOT NULL,
  church_city TEXT,
  parish_id TEXT,
  minister TEXT NOT NULL,
  minister_type TEXT NOT NULL CHECK (minister_type IN ('priest', 'deacon', 'bishop')),
  entry_number TEXT NOT NULL,
  details TEXT, -- JSON field for type-specific data
  remarks TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (person_id) REFERENCES persons(id),
  FOREIGN KEY (parish_id) REFERENCES parishes(id)
);

-- Notifications table
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  sending_parish_id TEXT NOT NULL,
  receiving_parish_id TEXT,
  receiving_parish_name TEXT,
  person_id TEXT NOT NULL,
  sacramental_event_id TEXT NOT NULL,
  sacrament_type TEXT NOT NULL,
  event_date TEXT NOT NULL,
  event_details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'received', 'recorded')),
  method TEXT NOT NULL DEFAULT 'paper' CHECK (method IN ('digital', 'paper')),
  date_sent TEXT,
  date_received TEXT,
  date_recorded TEXT,
  notes TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (sending_parish_id) REFERENCES parishes(id),
  FOREIGN KEY (receiving_parish_id) REFERENCES parishes(id),
  FOREIGN KEY (person_id) REFERENCES persons(id),
  FOREIGN KEY (sacramental_event_id) REFERENCES sacramental_events(id)
);

-- Audit Log table
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('person', 'sacramental_event', 'notification', 'parish')),
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('create', 'update', 'annotate')),
  previous_value TEXT,
  new_value TEXT NOT NULL,
  user_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Entry number sequences for each register type
CREATE TABLE IF NOT EXISTS entry_sequences (
  register_type TEXT PRIMARY KEY CHECK (register_type IN ('baptism', 'first_communion', 'confirmation', 'marriage', 'death')),
  current_number INTEGER NOT NULL DEFAULT 0,
  year INTEGER NOT NULL
);

-- Initialize entry sequences
INSERT OR IGNORE INTO entry_sequences (register_type, current_number, year) VALUES ('baptism', 0, 2026);
INSERT OR IGNORE INTO entry_sequences (register_type, current_number, year) VALUES ('first_communion', 0, 2026);
INSERT OR IGNORE INTO entry_sequences (register_type, current_number, year) VALUES ('confirmation', 0, 2026);
INSERT OR IGNORE INTO entry_sequences (register_type, current_number, year) VALUES ('marriage', 0, 2026);
INSERT OR IGNORE INTO entry_sequences (register_type, current_number, year) VALUES ('death', 0, 2026);

-- Indexes for better search performance
CREATE INDEX IF NOT EXISTS idx_persons_name ON persons(last_name, first_name);
CREATE INDEX IF NOT EXISTS idx_persons_baptism_date ON persons(baptism_date);
CREATE INDEX IF NOT EXISTS idx_persons_dob ON persons(date_of_birth);
CREATE INDEX IF NOT EXISTS idx_events_person ON sacramental_events(person_id);
CREATE INDEX IF NOT EXISTS idx_events_type ON sacramental_events(sacrament_type);
CREATE INDEX IF NOT EXISTS idx_events_date ON sacramental_events(date);
CREATE INDEX IF NOT EXISTS idx_notifications_status ON notifications(status);
CREATE INDEX IF NOT EXISTS idx_notifications_person ON notifications(person_id);
`;

export const dropTables = `
DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS sacramental_events;
DROP TABLE IF EXISTS persons;
DROP TABLE IF EXISTS parishes;
DROP TABLE IF EXISTS entry_sequences;
`;
