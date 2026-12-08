// Demo data for trying the app. Every name, parish, and address here is fictional.
//
//   npm run db:seed            fills an EMPTY database
//   npm run db:seed -- --reset backs up the current database, then replaces everything with demo data
//
// The seed refuses to touch a database that already holds records unless --reset is given,
// so it can never wipe a parish's real registers by accident.
import { randomUUID as uuidv4 } from 'crypto';
import bcrypt from 'bcryptjs';
import path from 'path';
import fs from 'fs';
import db from './index.js';
import { BACKUP_DIR } from '../config.js';
import { createBaptismalNotification } from '../lib/notifications.js';

export const DEMO_PASSWORD = 'sacraments123';

const reset = process.argv.includes('--reset');
const existing = (db.prepare('SELECT COUNT(*) AS n FROM persons').get() as { n: number }).n +
  (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;

if (existing > 0 && !reset) {
  console.error(
    '\nThis database already has records in it, so the demo data was NOT added.\n' +
      'To replace everything with demo data (a backup is made first), run:\n\n' +
      '  npm run db:seed -- --reset\n'
  );
  process.exit(1);
}

if (existing > 0 && reset) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const target = path.join(BACKUP_DIR, `before-seed-reset-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
  db.prepare('VACUUM INTO ?').run(target);
  console.log(`Backed up the current database to ${target}`);
  db.pragma('foreign_keys = OFF');
  db.transaction(() => {
    for (const table of [
      'ocr_review_queue', 'document_uploads', 'record_requests', 'invitations', 'parish_domains',
      'notifications', 'sacramental_events', 'audit_logs', 'register_sequences', 'users', 'persons', 'parishes',
    ]) {
      db.exec(`DELETE FROM ${table}`);
    }
  })();
  db.pragma('foreign_keys = ON');
}

const now = new Date().toISOString();

function insertParish(p: {
  name: string; diocese: string; address: string; city: string; state: string; zip: string;
  phone?: string; email?: string; domain?: string; onPlatform: boolean;
}): string {
  const id = uuidv4();
  db.prepare(
    `INSERT INTO parishes (id, name, diocese, address, city, state, zip_code, phone, email, domain, is_on_platform, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, p.name, p.diocese, p.address, p.city, p.state, p.zip, p.phone ?? null, p.email ?? null, p.domain ?? null, p.onPlatform ? 1 : 0, now, now);
  if (p.domain) {
    db.prepare(`INSERT INTO parish_domains (id, parish_id, domain, created_at) VALUES (?, ?, ?, ?)`).run(uuidv4(), id, p.domain, now);
  }
  return id;
}

function insertUser(email: string, first: string, last: string, role: string, parishId: string, hash: string) {
  db.prepare(
    `INSERT INTO users (id, email, password_hash, first_name, last_name, role, parish_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(uuidv4(), email, hash, first, last, role, parishId, now, now);
}

interface PersonSeed {
  parishId: string;
  firstName: string; middleName?: string; lastName: string; confirmationName?: string;
  dateOfBirth: string; placeOfBirth: string; fatherName: string; motherMaidenName: string;
  currentAddress?: string;
  baptismDate?: string; baptismChurch?: string; baptismChurchCity?: string; baptismParishId?: string;
  baptismMinister?: string; baptismMinisterType?: string; baptismSponsors?: string; baptismEntryNumber?: string;
  otherDenomination?: string; otherDenominationChurch?: string; otherDenominationDate?: string; professionOfFaithDate?: string;
  isBaptizedHere?: boolean;
}

function insertPerson(p: PersonSeed): string {
  const id = uuidv4();
  db.prepare(
    `INSERT INTO persons (
      id, parish_id, first_name, middle_name, last_name, confirmation_name,
      date_of_birth, place_of_birth, father_name, mother_maiden_name, current_address,
      baptism_date, baptism_church, baptism_church_city, baptism_parish_id, baptism_minister,
      baptism_minister_type, baptism_sponsors, baptism_entry_number,
      other_denomination, other_denomination_church, other_denomination_date, profession_of_faith_date,
      is_baptized_here, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id, p.parishId, p.firstName, p.middleName ?? null, p.lastName, p.confirmationName ?? null,
    p.dateOfBirth, p.placeOfBirth, p.fatherName, p.motherMaidenName, p.currentAddress ?? null,
    p.baptismDate ?? null, p.baptismChurch ?? null, p.baptismChurchCity ?? null, p.baptismParishId ?? null,
    p.baptismMinister ?? null, p.baptismMinisterType ?? null, p.baptismSponsors ?? null, p.baptismEntryNumber ?? null,
    p.otherDenomination ?? null, p.otherDenominationChurch ?? null, p.otherDenominationDate ?? null, p.professionOfFaithDate ?? null,
    p.isBaptizedHere ? 1 : 0, now, now
  );
  return id;
}

function insertEvent(e: {
  parishId: string; personId: string; type: string; date: string; church: string; churchCity: string;
  minister: string; ministerType: string; entryNumber: string; details?: Record<string, unknown>;
}): string {
  const id = uuidv4();
  db.prepare(
    `INSERT INTO sacramental_events (
      id, person_id, sacrament_type, date, church, church_city, parish_id, minister, minister_type,
      entry_number, details, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, e.personId, e.type, e.date, e.church, e.churchCity, e.parishId, e.minister, e.ministerType, e.entryNumber, JSON.stringify(e.details || {}), now, now);
  return id;
}

console.log('Seeding demo data (all names and places are fictional)...');

const hash = bcrypt.hashSync(DEMO_PASSWORD, 10);

db.transaction(() => {
  // ------------------------------------------------------------------ parishes
  const A = 'St. Example Catholic Church';
  const parishA = insertParish({
    name: A, diocese: 'Diocese of Example', address: '100 Example Street', city: 'Springfield', state: 'TX', zip: '75001',
    phone: '(555) 555-0100', email: 'office@parish-a.example.org', domain: 'parish-a.example.org', onPlatform: true,
  });
  const B = 'Holy Sample Parish';
  const parishB = insertParish({
    name: B, diocese: 'Diocese of Example', address: '200 Sample Avenue', city: 'Riverton', state: 'TX', zip: '75002',
    phone: '(555) 555-0200', email: 'office@parish-b.example.org', domain: 'parish-b.example.org', onPlatform: true,
  });
  const parishC = insertParish({
    name: 'Our Lady of Placeholder', diocese: 'Diocese of Sample', address: '300 Placeholder Road', city: 'Lakeside', state: 'TX', zip: '75003',
    phone: '(555) 555-0300', onPlatform: false,
  });

  // ------------------------------------------------------------------ staff
  insertUser('admin@parish-a.example.org', 'Demo', 'Administrator', 'admin', parishA, hash);
  insertUser('secretary@parish-a.example.org', 'Demo', 'Secretary', 'secretary', parishA, hash);
  insertUser('admin@parish-b.example.org', 'Sample', 'Administrator', 'admin', parishB, hash);

  // ------------------------------------------------------------------ Parish A people
  const maria = insertPerson({
    parishId: parishA, firstName: 'Maria', middleName: 'Elena', lastName: 'Sample',
    dateOfBirth: '2015-03-15', placeOfBirth: 'Springfield, TX', fatherName: 'Carlos Sample', motherMaidenName: 'Rosa Placeholder',
    currentAddress: '12 Demo Lane, Springfield, TX', baptismDate: '2015-06-21', baptismChurch: A, baptismChurchCity: 'Springfield',
    baptismParishId: parishA, baptismMinister: 'Fr. John Doe', baptismMinisterType: 'priest', baptismSponsors: 'Miguel and Ana Example',
    baptismEntryNumber: '2015-BAP-042', isBaptizedHere: true,
  });
  insertEvent({ parishId: parishA, personId: maria, type: 'baptism', date: '2015-06-21', church: A, churchCity: 'Springfield', minister: 'Fr. John Doe', ministerType: 'priest', entryNumber: '2015-BAP-042', details: { sponsors: 'Miguel and Ana Example' } });
  insertEvent({ parishId: parishA, personId: maria, type: 'first_communion', date: '2023-05-07', church: A, churchCity: 'Springfield', minister: 'Fr. John Doe', ministerType: 'priest', entryNumber: '2023-FC-018', details: { residence: '12 Demo Lane, Springfield, TX' } });

  const isabella = insertPerson({
    parishId: parishA, firstName: 'Isabella', middleName: 'Rose', lastName: 'Demo', confirmationName: 'Theresa',
    dateOfBirth: '2008-11-10', placeOfBirth: 'Springfield, TX', fatherName: 'Juan Demo', motherMaidenName: 'Carmen Specimen',
    currentAddress: '34 Sample Court, Springfield, TX', baptismDate: '2009-02-14', baptismChurch: A, baptismChurchCity: 'Springfield',
    baptismParishId: parishA, baptismMinister: 'Fr. John Doe', baptismMinisterType: 'priest', baptismSponsors: 'Pedro and Lucia Example',
    baptismEntryNumber: '2009-BAP-007', isBaptizedHere: true,
  });
  insertEvent({ parishId: parishA, personId: isabella, type: 'baptism', date: '2009-02-14', church: A, churchCity: 'Springfield', minister: 'Fr. John Doe', ministerType: 'priest', entryNumber: '2009-BAP-007', details: { sponsors: 'Pedro and Lucia Example' } });
  insertEvent({ parishId: parishA, personId: isabella, type: 'first_communion', date: '2016-05-01', church: A, churchCity: 'Springfield', minister: 'Fr. John Doe', ministerType: 'priest', entryNumber: '2016-FC-031' });
  insertEvent({ parishId: parishA, personId: isabella, type: 'confirmation', date: '2024-04-20', church: A, churchCity: 'Springfield', minister: 'Most Rev. Richard Roe', ministerType: 'bishop', entryNumber: '2024-CON-015', details: { confirmationName: 'Theresa', sponsor: 'Lucia Example' } });

  // Baptized at Holy Sample Parish (on the platform): confirmation here sends a digital notice
  const jamesPersonA = {
    parishId: parishA, firstName: 'James', middleName: 'Robert', lastName: 'Example',
    dateOfBirth: '2010-08-22', placeOfBirth: 'Riverton, TX', fatherName: 'Robert Example', motherMaidenName: 'Mary Specimen',
    currentAddress: '56 Placeholder Way, Springfield, TX', baptismDate: '2010-12-05', baptismChurch: B, baptismChurchCity: 'Riverton',
    baptismParishId: parishB, baptismMinister: 'Fr. Michael Sample', baptismMinisterType: 'priest', baptismSponsors: 'Thomas and Sarah Demo',
    isBaptizedHere: false,
  };
  const james = insertPerson(jamesPersonA);
  insertEvent({ parishId: parishA, personId: james, type: 'first_communion', date: '2018-05-06', church: A, churchCity: 'Springfield', minister: 'Fr. John Doe', ministerType: 'priest', entryNumber: '2018-FC-023' });
  const jamesConf = insertEvent({ parishId: parishA, personId: james, type: 'confirmation', date: '2025-04-26', church: A, churchCity: 'Springfield', minister: 'Most Rev. Richard Roe', ministerType: 'bishop', entryNumber: '2025-CON-004', details: { confirmationName: 'Michael', sponsor: 'Thomas Demo' } });
  const jamesRow = db.prepare('SELECT * FROM persons WHERE id = ?').get(james);
  createBaptismalNotification({ sendingParishId: parishA, person: jamesRow, eventId: jamesConf, type: 'confirmation', eventDate: '2025-04-26', church: A, minister: 'Most Rev. Richard Roe', entryNumber: '2025-CON-004' });

  // Baptized at a parish that is not on the platform: confirmation here needs a paper letter
  const sofia = insertPerson({
    parishId: parishA, firstName: 'Sofia', lastName: 'Placeholder',
    dateOfBirth: '2009-01-30', placeOfBirth: 'Lakeside, TX', fatherName: 'Daniel Placeholder', motherMaidenName: 'Elena Sample',
    baptismDate: '2009-04-12', baptismChurch: 'Our Lady of Placeholder', baptismChurchCity: 'Lakeside', baptismParishId: parishC,
    isBaptizedHere: false,
  });
  const sofiaConf = insertEvent({ parishId: parishA, personId: sofia, type: 'confirmation', date: '2025-04-26', church: A, churchCity: 'Springfield', minister: 'Most Rev. Richard Roe', ministerType: 'bishop', entryNumber: '2025-CON-005', details: { confirmationName: 'Clare', sponsor: 'Ana Example' } });
  const sofiaRow = db.prepare('SELECT * FROM persons WHERE id = ?').get(sofia);
  createBaptismalNotification({ sendingParishId: parishA, person: sofiaRow, eventId: sofiaConf, type: 'confirmation', eventDate: '2025-04-26', church: A, minister: 'Most Rev. Richard Roe', entryNumber: '2025-CON-005' });

  // Received into full communion at the Easter Vigil (baptized in another Christian community)
  const michael = insertPerson({
    parishId: parishA, firstName: 'Michael', middleName: 'Anthony', lastName: 'Specimen', confirmationName: 'Augustine',
    dateOfBirth: '1985-05-20', placeOfBirth: 'Lakeside, TX', fatherName: 'William Specimen', motherMaidenName: 'Patricia Demo',
    currentAddress: '78 Example Road, Springfield, TX', otherDenomination: 'Presbyterian', otherDenominationChurch: 'First Sample Church',
    otherDenominationDate: '1985-08-15', professionOfFaithDate: '2024-03-30', isBaptizedHere: false,
  });
  insertEvent({ parishId: parishA, personId: michael, type: 'profession_of_faith', date: '2024-03-30', church: A, churchCity: 'Springfield', minister: 'Fr. John Doe', ministerType: 'priest', entryNumber: '2024-BAP-003' });
  insertEvent({ parishId: parishA, personId: michael, type: 'first_communion', date: '2024-03-30', church: A, churchCity: 'Springfield', minister: 'Fr. John Doe', ministerType: 'priest', entryNumber: '2024-FC-002' });
  insertEvent({ parishId: parishA, personId: michael, type: 'confirmation', date: '2024-03-30', church: A, churchCity: 'Springfield', minister: 'Fr. John Doe', ministerType: 'priest', entryNumber: '2024-CON-003', details: { confirmationName: 'Augustine', sponsor: 'Robert Example', confirmedByPriestWithFaculty: true } });

  // ------------------------------------------------------------------ Parish B people
  // James's baptismal record lives at Holy Sample Parish, where the notation will be written
  const jamesB = insertPerson({ ...jamesPersonA, parishId: parishB, currentAddress: undefined, isBaptizedHere: true, baptismEntryNumber: '2010-BAP-118' });
  insertEvent({ parishId: parishB, personId: jamesB, type: 'baptism', date: '2010-12-05', church: B, churchCity: 'Riverton', minister: 'Fr. Michael Sample', ministerType: 'priest', entryNumber: '2010-BAP-118', details: { sponsors: 'Thomas and Sarah Demo' } });
})();

console.log(`
Demo data added.

  Parishes:  St. Example Catholic Church (on the platform)
             Holy Sample Parish          (on the platform, for cross-parish testing)
             Our Lady of Placeholder     (directory only, receives paper letters)

  Sign in at http://localhost:5173 with any of these (password: ${DEMO_PASSWORD})
    admin@parish-a.example.org      administrator, St. Example
    secretary@parish-a.example.org  secretary, St. Example
    admin@parish-b.example.org      administrator, Holy Sample
`);
