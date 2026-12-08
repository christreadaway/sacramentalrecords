// Person records: the center of each individual's sacramental life in this parish.
// Every query is scoped to the signed-in user's parish (persons.parish_id); another
// parish's records answer 404, so their existence is never revealed.
import { Router, Response } from 'express';
import { randomUUID as uuidv4 } from 'crypto';
import db from '../db/index.js';
import { MINISTER_TYPES } from '../db/schema.js';
import type { AuthRequest } from '../middleware/auth.js';
import {
  asyncHandler,
  badRequest,
  conflict,
  optionalDate,
  optionalEmail,
  optionalOneOf,
  optionalString,
  pagination,
  requiredString,
} from '../lib/http.js';
import { entryOrderSql, getOwnPersonRow, logAudit } from '../lib/registers.js';
import {
  EVENT_PERSON_COLUMNS,
  NOTIFICATION_ITEM_SQL,
  fullName,
  personSearchParams,
  personSearchSql,
  mapEvent,
  mapNotificationItem,
  mapPerson,
} from '../types/index.js';

const router = Router();

// ---------------------------------------------------------------------------
// Field rules. Keys are the API (camelCase) names.
// ---------------------------------------------------------------------------
type FieldKind = 'name' | 'text' | 'longtext' | 'date' | 'email' | 'ministerType' | 'parishId' | 'bool';

interface FieldRule {
  column: string;
  kind: FieldKind;
  label: string;
  max?: number;
}

const PERSON_FIELDS: Record<string, FieldRule> = {
  firstName: { column: 'first_name', kind: 'name', label: 'First name' },
  middleName: { column: 'middle_name', kind: 'text', label: 'Middle name', max: 100 },
  lastName: { column: 'last_name', kind: 'name', label: 'Last name' },
  maidenName: { column: 'maiden_name', kind: 'text', label: 'Maiden name', max: 100 },
  confirmationName: { column: 'confirmation_name', kind: 'text', label: 'Confirmation name', max: 100 },
  dateOfBirth: { column: 'date_of_birth', kind: 'date', label: 'Date of birth' },
  placeOfBirth: { column: 'place_of_birth', kind: 'text', label: 'Place of birth' },
  fatherName: { column: 'father_name', kind: 'text', label: "Father's name" },
  motherMaidenName: { column: 'mother_maiden_name', kind: 'text', label: "Mother's maiden name" },
  currentAddress: { column: 'current_address', kind: 'text', label: 'Address' },
  city: { column: 'city', kind: 'text', label: 'City', max: 100 },
  state: { column: 'state', kind: 'text', label: 'State', max: 50 },
  zipCode: { column: 'zip_code', kind: 'text', label: 'ZIP code', max: 20 },
  phone: { column: 'phone', kind: 'text', label: 'Phone', max: 50 },
  email: { column: 'email', kind: 'email', label: 'Email' },
  baptismDate: { column: 'baptism_date', kind: 'date', label: 'Baptism date' },
  baptismPlace: { column: 'baptism_place', kind: 'text', label: 'Place of baptism' },
  baptismChurch: { column: 'baptism_church', kind: 'text', label: 'Church of baptism' },
  baptismChurchCity: { column: 'baptism_church_city', kind: 'text', label: 'City of baptism', max: 100 },
  baptismParishId: { column: 'baptism_parish_id', kind: 'parishId', label: 'Parish of baptism' },
  baptismMinister: { column: 'baptism_minister', kind: 'text', label: 'Minister of baptism' },
  baptismMinisterType: { column: 'baptism_minister_type', kind: 'ministerType', label: 'Minister type' },
  baptismSponsors: { column: 'baptism_sponsors', kind: 'text', label: 'Godparents' },
  baptismEntryNumber: { column: 'baptism_entry_number', kind: 'text', label: 'Baptism entry number', max: 50 },
  otherDenomination: { column: 'other_denomination', kind: 'text', label: 'Other Christian community', max: 200 },
  otherDenominationChurch: { column: 'other_denomination_church', kind: 'text', label: 'Church of baptism (other community)' },
  otherDenominationDate: { column: 'other_denomination_date', kind: 'date', label: 'Date of baptism (other community)' },
  professionOfFaithDate: { column: 'profession_of_faith_date', kind: 'date', label: 'Profession of faith date' },
  isBaptizedHere: { column: 'is_baptized_here', kind: 'bool', label: 'Baptized here' },
  notes: { column: 'notes', kind: 'longtext', label: 'Notes' },
};

function parseBool(value: unknown, label: string): number {
  if (value === undefined || value === null || value === '') return 0;
  if (value === true || value === 1 || value === '1' || value === 'true') return 1;
  if (value === false || value === 0 || value === '0' || value === 'false') return 0;
  throw badRequest(`${label} must be true or false`);
}

/** Validate one field and return the value to store (null clears it). */
function parseField(key: string, value: unknown): string | number | null {
  const rule = PERSON_FIELDS[key];
  switch (rule.kind) {
    case 'name':
      return requiredString(value, rule.label, 100);
    case 'text':
      return optionalString(value, rule.label, rule.max ?? 300);
    case 'longtext':
      return optionalString(value, rule.label, 20000);
    case 'date':
      return optionalDate(value, rule.label);
    case 'email':
      return optionalEmail(value, rule.label);
    case 'ministerType':
      return optionalOneOf(value, MINISTER_TYPES, rule.label);
    case 'bool':
      return parseBool(value, rule.label);
    case 'parishId': {
      const id = optionalString(value, rule.label, 64);
      if (id && !db.prepare('SELECT id FROM parishes WHERE id = ?').get(id)) {
        throw badRequest('The parish of baptism was not found in the parish directory. Choose it again from the list.');
      }
      return id;
    }
  }
}

/**
 * Rules that span fields, applied to the merged row (create or update):
 * - "Baptized here" means this parish keeps the baptismal record.
 * - A parish chosen from the directory fills in the church name and city when blank.
 * - Dates must be in a sensible order.
 */
function normalizePersonRow(row: Record<string, any>, parishId: string, baptizedHereSent = false) {
  if (row.is_baptized_here && row.baptism_parish_id && row.baptism_parish_id !== parishId) {
    // Another parish of baptism was chosen: it cannot also be "baptized here"
    if (baptizedHereSent) {
      throw badRequest('Choose either "baptized here" or another parish of baptism, not both.');
    }
    row.is_baptized_here = 0;
  }
  if (row.is_baptized_here && !row.baptism_parish_id) row.baptism_parish_id = parishId;
  if (row.baptism_parish_id && row.baptism_parish_id === parishId) row.is_baptized_here = 1;

  if (row.baptism_parish_id && !row.baptism_church) {
    const parish = db.prepare('SELECT name, city FROM parishes WHERE id = ?').get(row.baptism_parish_id) as any;
    if (parish) {
      row.baptism_church = parish.name;
      if (!row.baptism_church_city) row.baptism_church_city = parish.city || null;
    }
  }

  if (row.date_of_birth && row.baptism_date && row.baptism_date < row.date_of_birth) {
    throw badRequest('The baptism date is before the date of birth. Please check both dates.');
  }
  if (row.date_of_birth && row.profession_of_faith_date && row.profession_of_faith_date < row.date_of_birth) {
    throw badRequest('The profession of faith date is before the date of birth. Please check both dates.');
  }
  if (row.date_of_birth && row.other_denomination_date && row.other_denomination_date < row.date_of_birth) {
    throw badRequest('The date of baptism in the other Christian community is before the date of birth.');
  }
}

function personResponse(parishId: string, id: string) {
  return mapPerson(getOwnPersonRow(parishId, id));
}

// ---------------------------------------------------------------------------
// GET /api/persons?search&page&limit
// ---------------------------------------------------------------------------
router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const parishId = req.user!.parishId;
    const { page, limit, offset } = pagination(req.query, 50, 500);
    const search = optionalString(req.query.search, 'Search', 200);

    let where = 'WHERE p.parish_id = ?';
    const params: unknown[] = [parishId];
    if (search) {
      where += ` AND ${personSearchSql('p')}`;
      params.push(...personSearchParams(search));
    }

    const total = (db.prepare(`SELECT COUNT(*) AS total FROM persons p ${where}`).get(...params) as { total: number }).total;
    const rows = db
      .prepare(
        `SELECT p.* FROM persons p ${where}
         ORDER BY p.last_name COLLATE NOCASE, p.first_name COLLATE NOCASE, p.date_of_birth
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset);

    res.json({ data: rows.map(mapPerson), total, page, limit });
  })
);

// ---------------------------------------------------------------------------
// GET /api/persons/duplicates?firstName&lastName&dateOfBirth&excludeId
// Likely duplicates in this parish: same first and last name (any capitalization),
// and the same date of birth when one is given (records with no birth date also match).
// ---------------------------------------------------------------------------
router.get(
  '/duplicates',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const parishId = req.user!.parishId;
    const firstName = optionalString(req.query.firstName, 'First name', 100);
    const lastName = optionalString(req.query.lastName, 'Last name', 100);
    const dateOfBirth = optionalDate(req.query.dateOfBirth, 'Date of birth', { allowFuture: true });
    const excludeId = optionalString(req.query.excludeId, 'excludeId', 64);
    if (!firstName || !lastName) return res.json([]);

    let sql = `SELECT id, first_name, middle_name, last_name, date_of_birth, baptism_date
               FROM persons
               WHERE parish_id = ? AND lower(trim(first_name)) = lower(?) AND lower(trim(last_name)) = lower(?)`;
    const params: unknown[] = [parishId, firstName, lastName];
    if (dateOfBirth) {
      sql += ` AND (date_of_birth = ? OR date_of_birth IS NULL)`;
      params.push(dateOfBirth);
    }
    if (excludeId) {
      sql += ` AND id != ?`;
      params.push(excludeId);
    }
    sql += ` ORDER BY last_name, first_name LIMIT 20`;

    const rows = db.prepare(sql).all(...params) as any[];
    res.json(
      rows.map((r) => ({
        id: r.id,
        name: fullName(r.first_name, r.middle_name, r.last_name),
        dateOfBirth: r.date_of_birth,
        baptismDate: r.baptism_date,
      }))
    );
  })
);

// ---------------------------------------------------------------------------
// GET /api/persons/search/:query  (max 50)
// ---------------------------------------------------------------------------
router.get(
  '/search/:query',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const parishId = req.user!.parishId;
    const term = optionalString(req.params.query, 'Search', 200);
    if (!term) return res.json([]);
    const rows = db
      .prepare(
        `SELECT p.* FROM persons p
         WHERE p.parish_id = ? AND ${personSearchSql('p')}
         ORDER BY p.last_name COLLATE NOCASE, p.first_name COLLATE NOCASE
         LIMIT 50`
      )
      .all(parishId, ...personSearchParams(term));
    res.json(rows.map(mapPerson));
  })
);

// ---------------------------------------------------------------------------
// GET /api/persons/:id -> { person, events, relatedEvents, notifications }
// ---------------------------------------------------------------------------
router.get(
  '/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const parishId = req.user!.parishId;
    const person = getOwnPersonRow(parishId, req.params.id);

    const events = db
      .prepare(
        `SELECT se.*, ${EVENT_PERSON_COLUMNS}
         FROM sacramental_events se JOIN persons p ON p.id = se.person_id
         WHERE se.parish_id = ? AND se.person_id = ?
         ORDER BY se.date, ${entryOrderSql('se.entry_number')}`
      )
      .all(parishId, person.id);

    // Marriage entries kept under the other spouse's name that name this person
    const relatedEvents = db
      .prepare(
        `SELECT se.*, ${EVENT_PERSON_COLUMNS}
         FROM sacramental_events se JOIN persons p ON p.id = se.person_id
         WHERE se.parish_id = ? AND se.person_id != ? AND se.sacrament_type = 'marriage'
           AND json_valid(se.details) AND json_extract(se.details, '$.spousePersonId') = ?
         ORDER BY se.date`
      )
      .all(parishId, person.id, person.id);

    const notifications = db
      .prepare(`${NOTIFICATION_ITEM_SQL} WHERE n.sending_parish_id = ? AND n.person_id = ? ORDER BY n.created_at DESC`)
      .all(parishId, person.id);

    res.json({
      person: mapPerson(person),
      events: events.map(mapEvent),
      relatedEvents: relatedEvents.map(mapEvent),
      notifications: notifications.map((n) => mapNotificationItem(n, parishId)),
    });
  })
);

// ---------------------------------------------------------------------------
// POST /api/persons -> 201 Person
// ---------------------------------------------------------------------------
router.post(
  '/',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    const body = req.body && typeof req.body === 'object' ? req.body : {};

    const row: Record<string, any> = {};
    for (const key of Object.keys(PERSON_FIELDS)) {
      const rule = PERSON_FIELDS[key];
      if (rule.kind === 'name') {
        row[rule.column] = parseField(key, body[key]);
      } else if (body[key] !== undefined) {
        row[rule.column] = parseField(key, body[key]);
      } else {
        row[rule.column] = rule.kind === 'bool' ? 0 : null;
      }
    }
    normalizePersonRow(row, user.parishId, !!row.is_baptized_here);

    const id = uuidv4();
    const columns = Object.keys(row);
    db.transaction(() => {
      db.prepare(
        `INSERT INTO persons (id, parish_id, ${columns.join(', ')}, created_at, updated_at)
         VALUES (?, ?, ${columns.map(() => '?').join(', ')}, datetime('now'), datetime('now'))`
      ).run(id, user.parishId, ...columns.map((c) => row[c]));
      logAudit(user, 'person', id, 'create', null, row);
    })();

    res.status(201).json(personResponse(user.parishId, id));
  })
);

// ---------------------------------------------------------------------------
// PUT /api/persons/:id -> Person. Partial: only keys present in the body change.
// ---------------------------------------------------------------------------
router.put(
  '/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    const existing = getOwnPersonRow(user.parishId, req.params.id);
    const body = req.body && typeof req.body === 'object' ? req.body : {};

    const updates: Record<string, any> = {};
    for (const key of Object.keys(PERSON_FIELDS)) {
      if (!Object.prototype.hasOwnProperty.call(body, key) || body[key] === undefined) continue;
      updates[PERSON_FIELDS[key].column] = parseField(key, body[key]);
    }

    const merged: Record<string, any> = { ...existing, ...updates };
    // Unticking "baptized here" also unlinks this parish as the parish of baptism
    if (
      updates.is_baptized_here === 0 &&
      existing.is_baptized_here &&
      !('baptism_parish_id' in updates) &&
      merged.baptism_parish_id === user.parishId
    ) {
      merged.baptism_parish_id = null;
    }
    normalizePersonRow(merged, user.parishId, updates.is_baptized_here === 1);

    // Only columns whose value actually changes (normalization can touch related columns)
    const changed: string[] = Object.values(PERSON_FIELDS)
      .map((r) => r.column)
      .filter((c) => (merged[c] ?? null) !== (existing[c] ?? null));

    if (changed.length > 0) {
      const previous: Record<string, unknown> = {};
      const next: Record<string, unknown> = {};
      for (const c of changed) {
        previous[c] = existing[c] ?? null;
        next[c] = merged[c] ?? null;
      }
      db.transaction(() => {
        db.prepare(
          `UPDATE persons SET ${changed.map((c) => `${c} = ?`).join(', ')}, updated_at = datetime('now')
           WHERE id = ? AND parish_id = ?`
        ).run(...changed.map((c) => merged[c] ?? null), existing.id, user.parishId);
        logAudit(user, 'person', existing.id, 'update', previous, next);
      })();
    }

    res.json(personResponse(user.parishId, existing.id));
  })
);

// ---------------------------------------------------------------------------
// DELETE /api/persons/:id -> 204. Only a record with nothing attached to it.
// ---------------------------------------------------------------------------
router.delete(
  '/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    const person = getOwnPersonRow(user.parishId, req.params.id);

    const count = (sql: string, ...params: unknown[]) => (db.prepare(sql).get(...params) as { n: number }).n;

    const entries = count(`SELECT COUNT(*) AS n FROM sacramental_events WHERE person_id = ?`, person.id);
    if (entries > 0) {
      throw conflict(
        `This person has ${entries} register ${entries === 1 ? 'entry' : 'entries'}, so the record cannot be deleted. ` +
          'Register entries are permanent. Correct the entry instead, or add a note to it.'
      );
    }
    const asSpouse = count(
      `SELECT COUNT(*) AS n FROM sacramental_events
       WHERE parish_id = ? AND sacrament_type = 'marriage' AND json_valid(details) AND json_extract(details, '$.spousePersonId') = ?`,
      user.parishId,
      person.id
    );
    if (asSpouse > 0) {
      throw conflict('This person is named as a spouse in a marriage entry, so the record cannot be deleted.');
    }
    const notices = count(
      `SELECT COUNT(*) AS n FROM notifications WHERE person_id = ? OR receiving_person_id = ?`,
      person.id,
      person.id
    );
    if (notices > 0) {
      throw conflict('This person has notifications to or from another parish, so the record cannot be deleted.');
    }
    const scanned = count(`SELECT COUNT(*) AS n FROM ocr_review_queue WHERE person_id = ?`, person.id);
    if (scanned > 0) {
      throw conflict('This person is linked to a scanned register page, so the record cannot be deleted.');
    }

    db.transaction(() => {
      db.prepare(`DELETE FROM persons WHERE id = ? AND parish_id = ?`).run(person.id, user.parishId);
      logAudit(user, 'person', person.id, 'delete', person, null);
    })();
    res.status(204).end();
  })
);

export default router;
