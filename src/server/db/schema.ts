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
  domain TEXT,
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

-- Users table (parish secretaries / staff)
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'secretary' CHECK (role IN ('secretary', 'admin', 'pastor')),
  parish_id TEXT,
  is_active INTEGER DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (parish_id) REFERENCES parishes(id)
);

-- Parish domains for email verification
CREATE TABLE IF NOT EXISTS parish_domains (
  id TEXT PRIMARY KEY,
  parish_id TEXT NOT NULL,
  domain TEXT NOT NULL UNIQUE,
  verified INTEGER DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (parish_id) REFERENCES parishes(id)
);

-- Invitations to join the platform
CREATE TABLE IF NOT EXISTS invitations (
  id TEXT PRIMARY KEY,
  inviting_user_id TEXT NOT NULL,
  inviting_parish_id TEXT NOT NULL,
  invited_email TEXT NOT NULL,
  invited_parish_name TEXT,
  invited_parish_city TEXT,
  invited_parish_state TEXT,
  token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'expired')),
  message TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  FOREIGN KEY (inviting_user_id) REFERENCES users(id),
  FOREIGN KEY (inviting_parish_id) REFERENCES parishes(id)
);

-- Record requests between parishes
CREATE TABLE IF NOT EXISTS record_requests (
  id TEXT PRIMARY KEY,
  requesting_user_id TEXT NOT NULL,
  requesting_parish_id TEXT NOT NULL,
  target_parish_id TEXT,
  target_parish_name TEXT,
  target_parish_city TEXT,
  target_parish_state TEXT,
  person_first_name TEXT NOT NULL,
  person_last_name TEXT NOT NULL,
  person_dob TEXT,
  sacrament_type TEXT NOT NULL,
  request_notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'fulfilled', 'denied', 'cancelled')),
  response_notes TEXT,
  response_data TEXT,
  fulfilled_by_user_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (requesting_user_id) REFERENCES users(id),
  FOREIGN KEY (requesting_parish_id) REFERENCES parishes(id),
  FOREIGN KEY (target_parish_id) REFERENCES parishes(id),
  FOREIGN KEY (fulfilled_by_user_id) REFERENCES users(id)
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

-- Document uploads for scanned sacramental record books
CREATE TABLE IF NOT EXISTS document_uploads (
  id TEXT PRIMARY KEY,
  parish_id TEXT NOT NULL,
  uploaded_by_user_id TEXT NOT NULL,
  register_type TEXT NOT NULL CHECK (register_type IN ('baptism', 'first_communion', 'confirmation', 'marriage', 'death')),
  filename TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  page_count INTEGER,
  first_page_date TEXT,
  last_page_date TEXT,
  first_entry_number TEXT,
  last_entry_number TEXT,
  book_volume TEXT,
  book_years TEXT,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  processing_started_at TEXT,
  processing_completed_at TEXT,
  records_extracted INTEGER DEFAULT 0,
  records_flagged INTEGER DEFAULT 0,
  error_message TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (parish_id) REFERENCES parishes(id),
  FOREIGN KEY (uploaded_by_user_id) REFERENCES users(id)
);

-- OCR review queue for illegible/uncertain items
CREATE TABLE IF NOT EXISTS ocr_review_queue (
  id TEXT PRIMARY KEY,
  document_upload_id TEXT NOT NULL,
  page_number INTEGER NOT NULL,
  entry_number_on_page TEXT,
  register_type TEXT NOT NULL,
  raw_ocr_text TEXT,
  confidence_score REAL,
  extracted_data TEXT,
  flagged_fields TEXT,
  flag_reason TEXT NOT NULL CHECK (flag_reason IN ('low_confidence', 'illegible', 'incomplete', 'validation_error', 'manual_review')),
  image_region TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_review', 'resolved', 'skipped', 'created_record')),
  reviewed_by_user_id TEXT,
  reviewed_at TEXT,
  corrected_data TEXT,
  person_id TEXT,
  sacramental_event_id TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (document_upload_id) REFERENCES document_uploads(id),
  FOREIGN KEY (reviewed_by_user_id) REFERENCES users(id),
  FOREIGN KEY (person_id) REFERENCES persons(id),
  FOREIGN KEY (sacramental_event_id) REFERENCES sacramental_events(id)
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
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_parish ON users(parish_id);
CREATE INDEX IF NOT EXISTS idx_parish_domains_domain ON parish_domains(domain);
CREATE INDEX IF NOT EXISTS idx_invitations_token ON invitations(token);
CREATE INDEX IF NOT EXISTS idx_invitations_email ON invitations(invited_email);
CREATE INDEX IF NOT EXISTS idx_record_requests_requesting ON record_requests(requesting_parish_id);
CREATE INDEX IF NOT EXISTS idx_record_requests_target ON record_requests(target_parish_id);
CREATE INDEX IF NOT EXISTS idx_record_requests_status ON record_requests(status);
CREATE INDEX IF NOT EXISTS idx_document_uploads_parish ON document_uploads(parish_id);
CREATE INDEX IF NOT EXISTS idx_document_uploads_status ON document_uploads(status);
CREATE INDEX IF NOT EXISTS idx_document_uploads_register ON document_uploads(register_type);
CREATE INDEX IF NOT EXISTS idx_ocr_review_queue_upload ON ocr_review_queue(document_upload_id);
CREATE INDEX IF NOT EXISTS idx_ocr_review_queue_status ON ocr_review_queue(status);
CREATE INDEX IF NOT EXISTS idx_ocr_review_queue_register ON ocr_review_queue(register_type);
`;

export const dropTables = `
DROP TABLE IF EXISTS ocr_review_queue;
DROP TABLE IF EXISTS document_uploads;
DROP TABLE IF EXISTS record_requests;
DROP TABLE IF EXISTS invitations;
DROP TABLE IF EXISTS parish_domains;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS sacramental_events;
DROP TABLE IF EXISTS persons;
DROP TABLE IF EXISTS parishes;
DROP TABLE IF EXISTS entry_sequences;
`;
