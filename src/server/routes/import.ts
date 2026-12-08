// Batch import of register entries from CSV or Excel files.
//
// Preview and execute share one planning step (planImport), so the numbers the user sees
// in the preview are exactly what the import does. The whole import runs in a single
// database transaction: a row with a problem is skipped and reported, but an unexpected
// failure undoes the entire import so nothing is half-written.
import { Router, Response } from 'express';
import multer from 'multer';
import { randomUUID as uuidv4 } from 'crypto';
import db from '../db/index.js';
import type { AuthRequest } from '../middleware/auth.js';
import { MINISTER_TYPES, REGISTER_TYPES } from '../db/schema.js';
import { asyncHandler, badRequest, oneOf, optionalOneOf, optionalString, todayIso } from '../lib/http.js';
import { logger } from '../lib/logger.js';
import { isEntryNumberTaken, logAudit, nextEntryNumber } from '../lib/registers.js';
import { createBaptismalNotification, NOTIFIABLE_SACRAMENTS, notificationWarning } from '../lib/notifications.js';
import { cellText, isYes, readDateCell, readSpreadsheet, SheetRow, toCsv } from '../services/spreadsheet.js';
import { findDirectoryParishId } from '../services/parish-match.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

type RegisterType = (typeof REGISTER_TYPES)[number];

const LABELS: Record<RegisterType, string> = {
  baptism: 'Baptism',
  first_communion: 'First Communion',
  confirmation: 'Confirmation',
  marriage: 'Marriage',
  death: 'Death',
};

function sacramentDateLabel(type: RegisterType): string {
  return type === 'death' ? 'Date of death' : `${LABELS[type]} date`;
}

/** Name comparison that ignores capitalization, accents and extra spaces (José = JOSE). */
const fold = (s: string | null | undefined) =>
  (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

// ---------------------------------------------------------------------------
// Planning: validate every row and decide what will happen to it
// ---------------------------------------------------------------------------

interface PlannedRow {
  rowNumber: number;
  firstName: string | null;
  middleName: string | null;
  lastName: string | null;
  maidenName: string | null;
  dateOfBirth: string | null;
  placeOfBirth: string | null;
  fatherName: string | null;
  motherMaidenName: string | null;
  baptismDate: string | null;
  baptismChurch: string | null;
  baptismChurchCity: string | null;
  baptizedHere: boolean;
  residence: string | null;
  sacramentDate: string | null;
  sponsors: string | null;
  confirmationName: string | null;
  spouseName: string | null;
  witnesses: string | null;
  burialDate: string | null;
  burialPlace: string | null;
  entryNumber: string | null;
  minister: string | null;
  remarks: string | null;
  errors: string[];
  warnings: string[];
  existingPersonId: string | null;
  isNewPerson: boolean;
  /** Same person and same date already in the register (or earlier in this file) */
  duplicate: boolean;
  duplicateReason: string | null;
  /** Key of the new person this row creates or reuses (rows naming the same new person share it) */
  newPersonKey: string | null;
}

interface ImportPlan {
  rows: PlannedRow[];
  ignoredColumns: string[];
}

function text(row: SheetRow, field: Parameters<typeof cellText>[1], label: string, errors: string[], max = 200): string | null {
  const value = cellText(row, field);
  if (value && value.length > max) {
    errors.push(`${label} is too long (max ${max} characters)`);
    return value.slice(0, max);
  }
  return value;
}

function planImport(buffer: Buffer, type: RegisterType, parishId: string, parishName: string): ImportPlan {
  const sheet = readSpreadsheet(buffer);
  const today = todayIso();
  const rows: PlannedRow[] = [];

  // Everyone already in this parish, indexed by folded first + last name
  const personIndex = new Map<string, { id: string; date_of_birth: string | null }[]>();
  for (const p of db
    .prepare(`SELECT id, first_name, last_name, date_of_birth FROM persons WHERE parish_id = ?`)
    .all(parishId) as { id: string; first_name: string; last_name: string; date_of_birth: string | null }[]) {
    const key = `${fold(p.first_name)}|${fold(p.last_name)}`;
    const list = personIndex.get(key);
    if (list) list.push(p);
    else personIndex.set(key, [p]);
  }
  const hasSameEvent = db.prepare(
    `SELECT 1 FROM sacramental_events WHERE parish_id = ? AND person_id = ? AND sacrament_type = ? AND date = ? LIMIT 1`
  );
  const otherBaptism = db.prepare(
    `SELECT date FROM sacramental_events WHERE parish_id = ? AND person_id = ? AND sacrament_type = 'baptism' LIMIT 1`
  );

  const seenEvents = new Map<string, number>(); // person+date -> first row number
  const seenPersons = new Map<string, number>(); // person -> first row number (baptism: only one each)
  const seenEntryNumbers = new Map<string, number>();

  for (const sheetRow of sheet.rows) {
    const errors: string[] = [];
    const warnings: string[] = [];
    const date = (field: Parameters<typeof readDateCell>[1], label: string) => {
      const result = readDateCell(sheetRow, field, label);
      if (result.error) errors.push(result.error);
      if (result.value && result.value > today) {
        errors.push(`${label} ${result.value} is in the future`);
        return null;
      }
      if (result.value && result.value < '1500-01-01') {
        errors.push(`${label} ${result.value} is before 1500`);
        return null;
      }
      return result.value;
    };

    const row: PlannedRow = {
      rowNumber: sheetRow.rowNumber,
      firstName: text(sheetRow, 'firstName', 'First name', errors, 100),
      middleName: text(sheetRow, 'middleName', 'Middle name', errors, 100),
      lastName: text(sheetRow, 'lastName', 'Last name', errors, 100),
      maidenName: text(sheetRow, 'maidenName', 'Maiden name', errors, 100),
      dateOfBirth: date('dateOfBirth', 'Date of birth'),
      placeOfBirth: text(sheetRow, 'placeOfBirth', 'Place of birth', errors),
      fatherName: text(sheetRow, 'fatherName', "Father's name", errors),
      motherMaidenName: text(sheetRow, 'motherMaidenName', "Mother's maiden name", errors),
      baptismDate: date('baptismDate', 'Baptism date'),
      baptismChurch: text(sheetRow, 'baptismChurch', 'Baptism church', errors),
      baptismChurchCity: text(sheetRow, 'baptismChurchCity', 'Baptism city', errors, 100),
      baptizedHere: isYes(cellText(sheetRow, 'baptizedHere')),
      residence: text(sheetRow, 'residence', 'Residence', errors, 300),
      sacramentDate: date('sacramentDate', sacramentDateLabel(type)),
      sponsors: text(sheetRow, 'sponsors', type === 'confirmation' ? 'Sponsor' : 'Sponsors', errors, 500),
      confirmationName: text(sheetRow, 'confirmationName', 'Confirmation name', errors, 100),
      spouseName: text(sheetRow, 'spouseName', 'Spouse name', errors),
      witnesses: text(sheetRow, 'witnesses', 'Witnesses', errors, 500),
      burialDate: date('burialDate', 'Burial date'),
      burialPlace: text(sheetRow, 'burialPlace', 'Burial place', errors),
      entryNumber: text(sheetRow, 'entryNumber', 'Entry number', errors, 50),
      minister: text(sheetRow, 'minister', 'Minister', errors),
      remarks: text(sheetRow, 'remarks', 'Remarks', errors, 1000),
      errors,
      warnings,
      existingPersonId: null,
      isNewPerson: true,
      duplicate: false,
      duplicateReason: null,
      newPersonKey: null,
    };

    // In a baptism file the "Baptism Date" column is the date of the sacrament itself
    if (type === 'baptism' && !row.sacramentDate && row.baptismDate) row.sacramentDate = row.baptismDate;

    if (!row.firstName) errors.push('First name is required');
    if (!row.lastName) errors.push('Last name is required');
    if (!row.sacramentDate && !errors.some((e) => e.startsWith(sacramentDateLabel(type)))) {
      errors.push(`${sacramentDateLabel(type)} is required`);
    }
    if (type === 'baptism' && !row.dateOfBirth && !errors.some((e) => e.startsWith('Date of birth'))) {
      errors.push('Date of birth is required for a baptism entry');
    }
    if (row.dateOfBirth && row.sacramentDate && row.dateOfBirth > row.sacramentDate) {
      errors.push(`Date of birth ${row.dateOfBirth} is after the ${sacramentDateLabel(type).toLowerCase()} ${row.sacramentDate}`);
    }
    if (type === 'death' && row.burialDate && row.sacramentDate && row.burialDate < row.sacramentDate) {
      errors.push(`Burial date ${row.burialDate} is before the date of death ${row.sacramentDate}`);
    }
    if (row.entryNumber) {
      const firstUse = seenEntryNumbers.get(row.entryNumber);
      if (firstUse) errors.push(`Entry number ${row.entryNumber} is also used on row ${firstUse}`);
      else if (isEntryNumberTaken(parishId, type, row.entryNumber)) {
        errors.push(`Entry number ${row.entryNumber} is already used in this register`);
      } else seenEntryNumbers.set(row.entryNumber, row.rowNumber);
    }

    if (row.firstName && row.lastName && errors.length === 0) {
      // Match a person already in this parish: same first and last name (any capitalization),
      // and the same date of birth when the file gives one.
      const candidates = personIndex.get(`${fold(row.firstName)}|${fold(row.lastName)}`) || [];
      const fullName = `${row.firstName} ${row.lastName}`;
      if (row.dateOfBirth) {
        const match = candidates.find((c) => c.date_of_birth === row.dateOfBirth);
        if (match) row.existingPersonId = match.id;
      } else if (candidates.length === 1) {
        row.existingPersonId = candidates[0].id;
        warnings.push(`Matched to the only ${fullName} in your records (the file has no date of birth for this row). Check it is the same person.`);
      } else if (candidates.length > 1) {
        errors.push(`${candidates.length} people named ${fullName} are already in your records. Add a date of birth so the right one can be chosen.`);
      }
      row.isNewPerson = !row.existingPersonId;

      if (errors.length === 0) {
        const personKey =
          row.existingPersonId ||
          `new:${fold(row.firstName)}|${fold(row.middleName)}|${fold(row.lastName)}|${row.dateOfBirth || ''}`;
        if (!row.existingPersonId) row.newPersonKey = personKey;
        const eventKey = `${personKey}@${row.sacramentDate}`;
        const earlierRow = seenEvents.get(eventKey);
        if (earlierRow) {
          row.duplicate = true;
          row.duplicateReason = `Same person and date as row ${earlierRow}`;
        } else if (row.existingPersonId && hasSameEvent.get(parishId, row.existingPersonId, type, row.sacramentDate)) {
          row.duplicate = true;
          row.duplicateReason = `${fullName} already has a ${LABELS[type]} entry on ${row.sacramentDate}`;
        } else if (type === 'baptism' && seenPersons.has(personKey)) {
          errors.push(`Same person as row ${seenPersons.get(personKey)}. A person can only have one baptism entry`);
        } else if (type === 'baptism' && row.existingPersonId) {
          const baptism = otherBaptism.get(parishId, row.existingPersonId) as { date: string } | undefined;
          if (baptism) errors.push(`${fullName} already has a baptism entry (${baptism.date}) in your register`);
        }
        if (row.duplicate) warnings.push(`${row.duplicateReason}.`);
        if (!row.duplicate && errors.length === 0) {
          seenEvents.set(eventKey, row.rowNumber);
          if (!seenPersons.has(personKey)) seenPersons.set(personKey, row.rowNumber);
        }
      }
    }

    if (type !== 'baptism' && !row.baptizedHere && row.baptismChurch && fold(row.baptismChurch) === fold(parishName)) {
      row.baptizedHere = true;
    }
    // Shown to people as a list of sentences
    row.errors = row.errors.map(asSentence);
    row.warnings = row.warnings.map(asSentence);
    rows.push(row);
  }
  return { rows, ignoredColumns: sheet.ignoredColumns };
}

const asSentence = (message: string) => (/[.!?)]$/.test(message) ? message : `${message}.`);

function previewRow(row: PlannedRow) {
  return {
    rowNumber: row.rowNumber,
    firstName: row.firstName,
    middleName: row.middleName,
    lastName: row.lastName,
    maidenName: row.maidenName,
    dateOfBirth: row.dateOfBirth,
    placeOfBirth: row.placeOfBirth,
    fatherName: row.fatherName,
    motherMaidenName: row.motherMaidenName,
    baptismDate: row.baptismDate,
    baptismChurch: row.baptismChurch,
    baptismChurchCity: row.baptismChurchCity,
    baptizedHere: row.baptizedHere,
    residence: row.residence,
    sacramentDate: row.sacramentDate,
    sponsors: row.sponsors,
    confirmationName: row.confirmationName,
    spouseName: row.spouseName,
    witnesses: row.witnesses,
    burialDate: row.burialDate,
    burialPlace: row.burialPlace,
    entryNumber: row.entryNumber,
    minister: row.minister,
    errors: row.errors,
    warnings: row.warnings,
    existingPersonId: row.existingPersonId,
    isNewPerson: row.isNewPerson,
    willImport: row.errors.length === 0 && !row.duplicate,
    duplicate: row.duplicate,
  };
}

function parseType(value: unknown): RegisterType {
  if (!value) throw badRequest('Choose which register these entries belong to');
  return oneOf(value, REGISTER_TYPES, 'Register type');
}

function requireFile(req: AuthRequest): Buffer {
  const file = (req as any).file as Express.Multer.File | undefined;
  if (!file) throw badRequest('Choose a CSV or Excel file to import');
  return file.buffer;
}

function parishOf(parishId: string): { name: string; city: string | null } {
  return db.prepare(`SELECT name, city FROM parishes WHERE id = ?`).get(parishId) as { name: string; city: string | null };
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

router.post(
  '/preview',
  upload.single('file'),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    const buffer = requireFile(req);
    const type = parseType(req.body?.sacramentType);
    const parish = parishOf(user.parishId);
    const plan = planImport(buffer, type, user.parishId, parish.name);

    const importable = plan.rows.filter((r) => r.errors.length === 0 && !r.duplicate);
    res.json({
      totalRows: plan.rows.length,
      validRows: importable.length,
      invalidRows: plan.rows.filter((r) => r.errors.length > 0).length,
      duplicateRows: plan.rows.filter((r) => r.errors.length === 0 && r.duplicate).length,
      newPersons: new Set(importable.filter((r) => r.newPersonKey).map((r) => r.newPersonKey)).size,
      existingPersons: new Set(importable.filter((r) => r.existingPersonId).map((r) => r.existingPersonId)).size,
      ignoredColumns: plan.ignoredColumns,
      data: plan.rows.map(previewRow),
    });
  })
);

router.post(
  '/execute',
  upload.single('file'),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    const buffer = requireFile(req);
    const body = req.body || {};
    const type = parseType(body.sacramentType);
    const parish = parishOf(user.parishId);
    const church = optionalString(body.church, 'Church', 200) || parish.name;
    const churchCity = optionalString(body.churchCity, 'City', 100) || (church === parish.name ? parish.city : null);
    const defaultMinister = optionalString(body.minister, 'Minister', 200);
    const ministerType = optionalOneOf(body.ministerType, MINISTER_TYPES, 'Minister type') || 'priest';

    const plan = planImport(buffer, type, user.parishId, parish.name);
    if (!defaultMinister) {
      const missing = plan.rows.filter((r) => r.errors.length === 0 && !r.duplicate && !r.minister);
      if (missing.length > 0) {
        throw badRequest('Enter the minister (or add a Minister column to the file) before importing');
      }
    }

    const started = Date.now();
    const importId = uuidv4();
    const result = {
      totalRows: plan.rows.length,
      personsCreated: 0,
      personsMatched: 0,
      eventsCreated: 0,
      notificationsCreated: 0,
      skipped: [] as { row: number; error: string }[],
      warnings: [] as string[],
    };

    const insertPerson = db.prepare(
      `INSERT INTO persons (
         id, parish_id, first_name, middle_name, last_name, maiden_name,
         date_of_birth, place_of_birth, father_name, mother_maiden_name, current_address,
         baptism_date, baptism_church, baptism_church_city, baptism_parish_id, is_baptized_here,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
    );
    const insertEvent = db.prepare(
      `INSERT INTO sacramental_events (
         id, person_id, sacrament_type, date, church, church_city, parish_id,
         minister, minister_type, entry_number, details, remarks, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
    );
    const syncBaptism = db.prepare(
      `UPDATE persons SET
         baptism_date = ?, baptism_church = ?, baptism_church_city = ?, baptism_minister = ?,
         baptism_minister_type = ?, baptism_sponsors = COALESCE(?, baptism_sponsors), baptism_entry_number = ?,
         is_baptized_here = 1, baptism_parish_id = ?, updated_at = datetime('now')
       WHERE id = ? AND parish_id = ?`
    );
    const setConfirmationName = db.prepare(
      `UPDATE persons SET confirmation_name = ?, updated_at = datetime('now') WHERE id = ? AND parish_id = ?`
    );
    const getPerson = db.prepare(`SELECT * FROM persons WHERE id = ? AND parish_id = ?`);

    const eventIds: string[] = [];

    db.transaction(() => {
      const createdPersons = new Map<string, string>(); // newPersonKey -> person id
      const matchedPersons = new Set<string>();

      const warnings: { row: number; text: string }[] = [];
      // Rows with an entry number copied from the book go first, so automatic numbers skip them
      const ordered = [...plan.rows.filter((r) => r.entryNumber), ...plan.rows.filter((r) => !r.entryNumber)];

      for (const row of ordered) {
        if (row.errors.length > 0) {
          result.skipped.push({ row: row.rowNumber, error: row.errors.join(' ') });
          continue;
        }
        if (row.duplicate) {
          result.skipped.push({ row: row.rowNumber, error: `${row.duplicateReason}. Not imported again.` });
          continue;
        }
        for (const w of row.warnings) warnings.push({ row: row.rowNumber, text: w });

        let personId: string;
        if (row.existingPersonId) {
          personId = row.existingPersonId;
          matchedPersons.add(personId);
        } else if (row.newPersonKey && createdPersons.has(row.newPersonKey)) {
          personId = createdPersons.get(row.newPersonKey)!;
        } else {
          personId = uuidv4();
          const baptizedHere = type === 'baptism' || row.baptizedHere;
          insertPerson.run(
            personId,
            user.parishId,
            row.firstName,
            row.middleName,
            row.lastName,
            row.maidenName,
            row.dateOfBirth,
            row.placeOfBirth,
            row.fatherName,
            row.motherMaidenName,
            row.residence,
            type === 'baptism' ? null : row.baptismDate,
            type === 'baptism' ? null : baptizedHere ? row.baptismChurch || parish.name : row.baptismChurch,
            type === 'baptism' ? null : baptizedHere ? row.baptismChurchCity || parish.city : row.baptismChurchCity,
            baptizedHere ? user.parishId : findDirectoryParishId(row.baptismChurch, row.baptismChurchCity),
            baptizedHere ? 1 : 0
          );
          createdPersons.set(row.newPersonKey!, personId);
        }

        const date = row.sacramentDate!;
        const minister = row.minister || defaultMinister!;
        const entryNumber = row.entryNumber || nextEntryNumber(user.parishId, type, date);
        const details: Record<string, unknown> = {};
        if (row.residence) details.residence = row.residence;
        if (type === 'baptism' && row.sponsors) details.sponsors = row.sponsors;
        if (type === 'confirmation') {
          if (row.confirmationName) details.confirmationName = row.confirmationName;
          if (row.sponsors) details.sponsor = row.sponsors;
        }
        if (type === 'marriage') {
          if (row.spouseName) details.spouseName = row.spouseName;
          if (row.witnesses) details.witnesses = row.witnesses;
        }
        if (type === 'death') {
          details.deathDate = date;
          if (row.burialDate) details.burialDate = row.burialDate;
          if (row.burialPlace) details.burialPlace = row.burialPlace;
        }

        const eventId = uuidv4();
        insertEvent.run(
          eventId,
          personId,
          type,
          date,
          church,
          churchCity,
          user.parishId,
          minister,
          ministerType,
          entryNumber,
          JSON.stringify(details),
          row.remarks
        );
        eventIds.push(eventId);
        result.eventsCreated += 1;

        if (type === 'baptism') {
          syncBaptism.run(date, church, churchCity, minister, ministerType, row.sponsors, entryNumber, user.parishId, personId, user.parishId);
        } else if (type === 'confirmation' && row.confirmationName) {
          setConfirmationName.run(row.confirmationName, personId, user.parishId);
        }

        if ((NOTIFIABLE_SACRAMENTS as readonly string[]).includes(type)) {
          const person = getPerson.get(personId, user.parishId);
          const notificationId = createBaptismalNotification({
            sendingParishId: user.parishId,
            person,
            eventId,
            type: type as (typeof NOTIFIABLE_SACRAMENTS)[number],
            eventDate: date,
            church,
            minister,
            entryNumber,
            extra: type === 'marriage' && row.spouseName ? { spouseName: row.spouseName } : undefined,
          });
          if (notificationId) result.notificationsCreated += 1;
          else {
            const warning = notificationWarning(person, type, user.parishId);
            if (warning) warnings.push({ row: row.rowNumber, text: warning });
          }
        }
      }

      result.skipped.sort((a, b) => a.row - b.row);
      result.warnings = warnings.sort((a, b) => a.row - b.row).map((w) => `Row ${w.row}: ${w.text}`);
      result.personsCreated = createdPersons.size;
      result.personsMatched = matchedPersons.size;

      logAudit(user, 'import', importId, 'create', null, {
        sacramentType: type,
        totalRows: result.totalRows,
        eventsCreated: result.eventsCreated,
        personsCreated: result.personsCreated,
        personsMatched: result.personsMatched,
        notificationsCreated: result.notificationsCreated,
        skippedRows: result.skipped.map((s) => s.row),
        eventIds,
      });
    })();

    logger.info('import completed', {
      importId,
      sacramentType: type,
      totalRows: result.totalRows,
      eventsCreated: result.eventsCreated,
      personsCreated: result.personsCreated,
      personsMatched: result.personsMatched,
      notificationsCreated: result.notificationsCreated,
      skipped: result.skipped.length,
      ms: Date.now() - started,
    });
    res.json(result);
  })
);

// Fictional sample rows only (never real people or parishes)
const TEMPLATES: Record<RegisterType, { headers: string[]; sample: string[] }> = {
  baptism: {
    headers: ['First Name', 'Middle Name', 'Last Name', 'Date of Birth', 'Place of Birth', 'Father Name', 'Mother Maiden Name', 'Sponsors', 'Baptism Date', 'Entry Number', 'Minister', 'Remarks'],
    sample: ['Maria', 'Grace', 'Sample', '2026-01-10', 'Springfield', 'Joseph Sample', 'Ana Example', 'Peter Placeholder; Rosa Fictional', '2026-02-15', '', '', ''],
  },
  first_communion: {
    headers: ['First Name', 'Middle Name', 'Last Name', 'Date of Birth', 'Father Name', 'Mother Maiden Name', 'Baptism Date', 'Baptism Church', 'Baptism City', 'Baptized Here', 'Residence', 'First Communion Date', 'Entry Number', 'Minister'],
    sample: ['Thomas', 'James', 'Testcase', '2018-05-15', 'Daniel Testcase', 'Clara Demo', '2018-07-20', 'St. Example Catholic Church', 'Springfield', 'yes', '123 Example St, Springfield', '2026-05-01', '', ''],
  },
  confirmation: {
    headers: ['First Name', 'Middle Name', 'Last Name', 'Date of Birth', 'Father Name', 'Mother Maiden Name', 'Baptism Date', 'Baptism Church', 'Baptism City', 'Baptized Here', 'Confirmation Name', 'Sponsor', 'Residence', 'Confirmation Date', 'Entry Number', 'Minister'],
    sample: ['Rosa', 'Marie', 'Fictional', '2010-03-22', 'Mark Fictional', 'Lucia Demo', '2010-06-15', 'Holy Sample Parish', 'Exampleville', 'no', 'Theresa', 'Ana Example', '456 Sample Ave, Springfield', '2026-04-15', '', ''],
  },
  marriage: {
    headers: ['First Name', 'Middle Name', 'Last Name', 'Date of Birth', 'Father Name', 'Mother Maiden Name', 'Baptism Date', 'Baptism Church', 'Baptism City', 'Baptized Here', 'Spouse Name', 'Witnesses', 'Marriage Date', 'Entry Number', 'Minister'],
    sample: ['Daniel', '', 'Testcase', '1995-08-01', 'Paul Testcase', 'Ruth Demo', '1995-09-10', 'Holy Sample Parish', 'Exampleville', 'no', 'Clara Demo', 'Peter Placeholder; Lucia Demo', '2026-06-20', '', ''],
  },
  death: {
    headers: ['First Name', 'Middle Name', 'Last Name', 'Date of Birth', 'Father Name', 'Mother Maiden Name', 'Baptism Church', 'Baptism City', 'Baptized Here', 'Date of Death', 'Burial Date', 'Burial Place', 'Entry Number', 'Minister'],
    sample: ['Joseph', '', 'Sample', '1940-02-02', '', '', 'St. Example Catholic Church', 'Springfield', 'yes', '2026-01-05', '2026-01-09', 'Example Memorial Cemetery', '', ''],
  },
};

router.get(
  '/template/:sacramentType',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const type = parseType(req.params.sacramentType);
    const { headers, sample } = TEMPLATES[type];
    // The byte-order mark makes Excel open accented names (José, Peña) correctly
    const csv = '﻿' + toCsv([headers, sample]);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${type}_import_template.csv"`);
    res.send(csv);
  })
);

export default router;
