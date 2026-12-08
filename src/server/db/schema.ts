// Database schema for the Sacramental Records Management System.
//
// SCHEMA_VERSION is stored in SQLite's PRAGMA user_version.
//   - A brand-new database gets LATEST_SCHEMA and is stamped with SCHEMA_VERSION.
//   - An existing database with a lower version is upgraded step by step in
//     migrations.ts, which never discards data.
// When you change the schema: bump SCHEMA_VERSION, update LATEST_SCHEMA, and add the
// matching upgrade step to migrations.ts. Both paths are covered by the test suite.

export const SCHEMA_VERSION = 3;

export const SACRAMENT_TYPES = [
  'baptism',
  'first_communion',
  'confirmation',
  'marriage',
  'death',
  'profession_of_faith',
] as const;

export const REGISTER_TYPES = ['baptism', 'first_communion', 'confirmation', 'marriage', 'death'] as const;

export const MINISTER_TYPES = ['priest', 'deacon', 'bishop'] as const;

export const USER_ROLES = ['secretary', 'admin', 'pastor'] as const;

// Indexes are shared by the fresh-install and upgrade paths
export const INDEXES = `
CREATE INDEX IF NOT EXISTS idx_persons_parish ON persons(parish_id);
CREATE INDEX IF NOT EXISTS idx_persons_name ON persons(parish_id, last_name, first_name);
CREATE INDEX IF NOT EXISTS idx_persons_baptism_date ON persons(baptism_date);
CREATE INDEX IF NOT EXISTS idx_persons_dob ON persons(date_of_birth);
CREATE INDEX IF NOT EXISTS idx_events_person ON sacramental_events(person_id);
CREATE INDEX IF NOT EXISTS idx_events_type ON sacramental_events(parish_id, sacrament_type, date);
CREATE INDEX IF NOT EXISTS idx_events_date ON sacramental_events(date);
CREATE INDEX IF NOT EXISTS idx_notifications_status ON notifications(status);
CREATE INDEX IF NOT EXISTS idx_notifications_person ON notifications(person_id);
CREATE INDEX IF NOT EXISTS idx_notifications_sending ON notifications(sending_parish_id, status);
CREATE INDEX IF NOT EXISTS idx_notifications_receiving ON notifications(receiving_parish_id, status);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_parish ON users(parish_id);
CREATE INDEX IF NOT EXISTS idx_parish_domains_domain ON parish_domains(domain);
CREATE INDEX IF NOT EXISTS idx_invitations_token ON invitations(token);
CREATE INDEX IF NOT EXISTS idx_invitations_email ON invitations(invited_email);
CREATE INDEX IF NOT EXISTS idx_record_requests_requesting ON record_requests(requesting_parish_id);
CREATE INDEX IF NOT EXISTS idx_record_requests_target ON record_requests(target_parish_id);
CREATE INDEX IF NOT EXISTS idx_record_requests_status ON record_requests(status);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_parish ON audit_logs(parish_id, created_at);
CREATE INDEX IF NOT EXISTS idx_document_uploads_parish ON document_uploads(parish_id);
CREATE INDEX IF NOT EXISTS idx_document_uploads_status ON document_uploads(status);
CREATE INDEX IF NOT EXISTS idx_document_uploads_register ON document_uploads(register_type);
CREATE INDEX IF NOT EXISTS idx_ocr_review_queue_upload ON ocr_review_queue(document_upload_id);
CREATE INDEX IF NOT EXISTS idx_ocr_review_queue_status ON ocr_review_queue(status);
CREATE INDEX IF NOT EXISTS idx_ocr_review_queue_register ON ocr_review_queue(register_type);
`;

// Entry numbers are unique within one register of one parish. Each paper book has its own
// numbering, so "101" can appear in both the Baptism and the Confirmation register.
// Professions of faith are entered in the Baptism register. Created separately because an
// upgraded database could already hold duplicates (see migrations.ts).
export const REGISTER_OF_SQL = `(CASE WHEN sacrament_type = 'profession_of_faith' THEN 'baptism' ELSE sacrament_type END)`;
export const UNIQUE_ENTRY_INDEX = `
CREATE UNIQUE INDEX IF NOT EXISTS idx_events_parish_register_entry
  ON sacramental_events(parish_id, ${REGISTER_OF_SQL}, entry_number);
`;

export const PERSONS_TABLE = `
CREATE TABLE IF NOT EXISTS persons (
  id TEXT PRIMARY KEY,
  -- The parish that keeps this record. Every query is scoped by it.
  parish_id TEXT REFERENCES parishes(id),
  first_name TEXT NOT NULL,
  middle_name TEXT,
  last_name TEXT NOT NULL,
  maiden_name TEXT,
  confirmation_name TEXT,
  -- Nullable because historical books and death/marriage entries often lack them.
  -- The API still requires them where Canon Law does (new baptism entries).
  date_of_birth TEXT,
  place_of_birth TEXT,
  father_name TEXT,
  mother_maiden_name TEXT,
  current_address TEXT,
  city TEXT,
  state TEXT,
  zip_code TEXT,
  phone TEXT,
  email TEXT,

  -- Baptism information (kept in sync with the baptism register entry when recorded here)
  baptism_date TEXT,
  baptism_place TEXT,
  baptism_church TEXT,
  baptism_church_city TEXT,
  baptism_parish_id TEXT REFERENCES parishes(id),
  baptism_minister TEXT,
  baptism_minister_type TEXT,
  baptism_sponsors TEXT,
  baptism_entry_number TEXT,

  -- Baptized in another Christian denomination
  other_denomination TEXT,
  other_denomination_church TEXT,
  other_denomination_date TEXT,
  profession_of_faith_date TEXT,

  is_baptized_here INTEGER DEFAULT 0,
  notes TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

export const NOTIFICATIONS_TABLE = `
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  -- Sending side. For a paper notice logged by hand, only the name is known.
  sending_parish_id TEXT REFERENCES parishes(id),
  sending_parish_name TEXT,
  -- Receiving side (the parish that keeps the baptismal record)
  receiving_parish_id TEXT REFERENCES parishes(id),
  receiving_parish_name TEXT,
  -- The person record in the SENDING parish (null for hand-logged incoming notices)
  person_id TEXT REFERENCES persons(id),
  sacramental_event_id TEXT REFERENCES sacramental_events(id),
  -- The baptismal record in the RECEIVING parish that the notation was written on
  receiving_person_id TEXT REFERENCES persons(id),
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
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

export const AUDIT_LOGS_TABLE = `
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  parish_id TEXT,
  user_id TEXT,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  previous_value TEXT,
  new_value TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

export const REGISTER_SEQUENCES_TABLE = `
CREATE TABLE IF NOT EXISTS register_sequences (
  parish_id TEXT NOT NULL,
  register_type TEXT NOT NULL,
  year INTEGER NOT NULL,
  current_number INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (parish_id, register_type, year)
);
`;

export const LATEST_SCHEMA = `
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
  last_backup_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

${PERSONS_TABLE}

CREATE TABLE IF NOT EXISTS sacramental_events (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  sacrament_type TEXT NOT NULL CHECK (sacrament_type IN ('baptism', 'first_communion', 'confirmation', 'marriage', 'death', 'profession_of_faith')),
  date TEXT NOT NULL,
  church TEXT NOT NULL,
  church_city TEXT,
  -- The parish whose register holds this entry
  parish_id TEXT,
  minister TEXT NOT NULL,
  minister_type TEXT NOT NULL CHECK (minister_type IN ('priest', 'deacon', 'bishop')),
  entry_number TEXT NOT NULL,
  details TEXT,
  remarks TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (person_id) REFERENCES persons(id),
  FOREIGN KEY (parish_id) REFERENCES parishes(id)
);

${NOTIFICATIONS_TABLE}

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

CREATE TABLE IF NOT EXISTS parish_domains (
  id TEXT PRIMARY KEY,
  parish_id TEXT NOT NULL,
  domain TEXT NOT NULL UNIQUE,
  verified INTEGER DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (parish_id) REFERENCES parishes(id)
);

-- kind = 'parish': invite another parish to join the platform (creates a new parish)
-- kind = 'staff':  invite a staff member to join the inviting parish with the given role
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
  kind TEXT NOT NULL DEFAULT 'parish',
  role TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  FOREIGN KEY (inviting_user_id) REFERENCES users(id),
  FOREIGN KEY (inviting_parish_id) REFERENCES parishes(id)
);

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

${AUDIT_LOGS_TABLE}

${REGISTER_SEQUENCES_TABLE}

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
  ocr_language TEXT NOT NULL DEFAULT 'eng',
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

${INDEXES}
${UNIQUE_ENTRY_INDEX}
`;
