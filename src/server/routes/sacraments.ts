// Sacramental register entries (baptism, First Communion, confirmation, marriage, death,
// and receptions into full communion, which go in the baptismal register).
//
// Every query is scoped to the signed-in user's parish (sacramental_events.parish_id).
// Entry numbers are assigned inside the same transaction as the insert, so a failed
// insert never uses up a number. Notices to other parishes are created in that same
// transaction through lib/notifications.ts.
import { Router, Response } from 'express';
import { randomUUID as uuidv4 } from 'crypto';
import db from '../db/index.js';
import { MINISTER_TYPES, REGISTER_TYPES, SACRAMENT_TYPES } from '../db/schema.js';
import type { AuthRequest, AuthUser } from '../middleware/auth.js';
import {
  HttpError,
  asyncHandler,
  badRequest,
  conflict,
  oneOf,
  optionalDate,
  optionalOneOf,
  optionalString,
  pagination,
  requiredDate,
  requiredString,
  todayIso,
} from '../lib/http.js';
import { assertEntryNumberFree, getOwnEventRow, getOwnPersonRow, logAudit, nextEntryNumber } from '../lib/registers.js';
import { createBaptismalNotification, notificationWarning } from '../lib/notifications.js';
import { loadRegisterEntries } from '../services/pdf.js';
import {
  EVENT_PERSON_COLUMNS,
  MARRIAGE_TYPES,
  fullName,
  mapEvent,
  parseDetails,
  sacramentLabel,
  type MinisterType,
  type RegisterType,
  type SacramentDetails,
  type SacramentType,
} from '../types/index.js';

const router = Router();

/** Sacraments received only once; a second entry for the same person is refused. */
const ONCE_ONLY: SacramentType[] = ['baptism', 'first_communion', 'confirmation', 'death', 'profession_of_faith'];

const DETAIL_TEXT_FIELDS: Record<string, string> = {
  sponsors: 'Godparents',
  residence: 'Residence',
  confirmationName: 'Confirmation name',
  sponsor: 'Sponsor',
  bishopName: 'Bishop',
  spouseName: 'Spouse name',
  witnesses: 'Witnesses',
  dispensationDetails: 'Dispensation details',
  burialPlace: 'Place of burial',
  tribunalReference: 'Tribunal reference',
  causeOfDeath: 'Cause of death',
  lastSacraments: 'Last sacraments',
};

// Keys the server computes; never taken from the request
const COMPUTED_DETAIL_KEYS = new Set(['age', 'deathDate', 'personName']);

interface EventInput {
  sacramentType: SacramentType;
  date: string;
  church: string;
  churchCity: string | null;
  minister: string;
  ministerType: MinisterType;
  details: SacramentDetails;
  remarks: string | null;
  entryNumber: string | null;
}

function dateLabel(type: SacramentType): string {
  return type === 'death' ? 'Date of death' : `Date of ${sacramentLabel(type).toLowerCase()}`;
}

function personName(row: any): string {
  return fullName(row.first_name, row.middle_name, row.last_name);
}

/**
 * Validate the type-specific details object. Known fields are checked; other simple
 * values (from imports or scanned pages) are kept as they are.
 */
function cleanDetails(raw: unknown, type: SacramentType, date: string, parishId: string, personId: string): SacramentDetails {
  if (raw === undefined || raw === null || raw === '') return type === 'death' ? { deathDate: date } : {};
  if (typeof raw !== 'object' || Array.isArray(raw)) throw badRequest('details must be an object');
  const input = raw as Record<string, unknown>;
  const out: SacramentDetails = {};

  for (const [key, value] of Object.entries(input)) {
    if (COMPUTED_DETAIL_KEYS.has(key) || value === undefined || value === null || value === '') continue;
    if (key in DETAIL_TEXT_FIELDS) {
      const v = optionalString(value, DETAIL_TEXT_FIELDS[key], 1000);
      if (v) out[key] = v;
    } else if (key === 'marriageType') {
      const v = optionalOneOf(value, MARRIAGE_TYPES, 'Marriage type');
      if (v) out.marriageType = v;
    } else if (key === 'spousePersonId') {
      const v = optionalString(value, 'Spouse', 64);
      if (v) out.spousePersonId = v;
    } else if (key === 'burialDate' || key === 'funeralDate') {
      const v = optionalDate(value, key === 'burialDate' ? 'Burial date' : 'Funeral date', { allowFuture: true });
      if (v) out[key] = v;
    } else if (key === 'annulmentDate') {
      const v = optionalDate(value, 'Date of the declaration of nullity');
      if (v) out.annulmentDate = v;
    } else if (typeof value === 'string') {
      const v = optionalString(value, key, 2000);
      if (v) out[key] = v;
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      out[key] = value;
    }
    // nested objects and arrays are dropped
  }
  if (Object.keys(out).length > 60) throw badRequest('details has too many fields');

  if (type === 'death') {
    out.deathDate = date;
    if (out.burialDate && out.burialDate < date) throw badRequest('The burial date is before the date of death.');
    if (out.funeralDate && out.funeralDate < date) throw badRequest('The funeral date is before the date of death.');
  }

  if (type === 'marriage') {
    if (out.spousePersonId) {
      if (out.spousePersonId === personId) throw badRequest('A person cannot be recorded as their own spouse.');
      const spouse = db
        .prepare('SELECT first_name, middle_name, last_name FROM persons WHERE id = ? AND parish_id = ?')
        .get(out.spousePersonId, parishId) as any;
      if (!spouse) throw badRequest("The spouse must be a person in your parish's records. Choose the spouse again.");
      if (!out.spouseName) out.spouseName = personName(spouse);
    }
    if (out.annulmentDate && out.annulmentDate <= date) {
      throw badRequest('The date of the declaration of nullity must be after the wedding date.');
    }
  } else {
    delete out.spousePersonId;
  }
  return out;
}

function parseEventInput(body: any, person: any, parishId: string): EventInput {
  if (!body || typeof body !== 'object') throw badRequest('The entry is missing');
  const sacramentType = oneOf(body.sacramentType, SACRAMENT_TYPES, 'Sacrament type');
  const date = requiredDate(body.date, dateLabel(sacramentType));
  if (person.date_of_birth && date < person.date_of_birth) {
    throw badRequest(`The ${dateLabel(sacramentType).toLowerCase()} is before ${personName(person)}'s date of birth.`);
  }
  const input: EventInput = {
    sacramentType,
    date,
    church: requiredString(body.church, 'Church', 300),
    churchCity: optionalString(body.churchCity, 'Church city', 100),
    minister: requiredString(body.minister, 'Minister', 200),
    ministerType: oneOf(body.ministerType, MINISTER_TYPES, 'Minister type'),
    details: cleanDetails(body.details, sacramentType, date, parishId, person.id),
    remarks: optionalString(body.remarks, 'Remarks', 5000),
    entryNumber: optionalString(body.entryNumber, 'Entry number', 50),
  };
  if (sacramentType === 'baptism' && !input.entryNumber) assertBaptismFacts(person);
  return input;
}

/**
 * Canon 877 asks the baptismal register for the date and place of birth and the parents.
 * A new baptism entry needs them on the person record. Entries copied from an old book
 * (typed with their original entry number) may lack them.
 */
function assertBaptismFacts(person: any) {
  const missing: string[] = [];
  if (!person.date_of_birth) missing.push('date of birth');
  if (!person.place_of_birth) missing.push('place of birth');
  if (!person.father_name && !person.mother_maiden_name) missing.push("parents' names");
  if (missing.length === 0) return;
  const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}`;
  throw badRequest(
    `Before recording the baptism, add ${personName(person)}'s ${list} to the person record. The baptismal register needs them.`
  );
}

// ---------------------------------------------------------------------------
// Person record kept in step with the register
// ---------------------------------------------------------------------------
/** Apply the register entry to the person's record; returns nothing when nothing changed. */
function syncPersonFromEvent(user: AuthUser, person: any, event: any, opts: { sponsorsCleared?: boolean } = {}) {
  const details = parseDetails(event.details);
  const next: Record<string, unknown> = {};
  if (event.sacrament_type === 'baptism') {
    Object.assign(next, {
      baptism_date: event.date,
      baptism_church: event.church,
      baptism_church_city: event.church_city ?? null,
      baptism_minister: event.minister,
      baptism_minister_type: event.minister_type,
      baptism_sponsors: (details.sponsors as string) ?? (opts.sponsorsCleared ? null : person.baptism_sponsors ?? null),
      baptism_entry_number: event.entry_number,
      is_baptized_here: 1,
      baptism_parish_id: user.parishId,
    });
  } else if (event.sacrament_type === 'confirmation' && details.confirmationName) {
    next.confirmation_name = details.confirmationName;
  } else if (event.sacrament_type === 'profession_of_faith') {
    next.profession_of_faith_date = event.date;
  }

  const changed = Object.keys(next).filter((c) => (person[c] ?? null) !== (next[c] ?? null));
  if (changed.length === 0) return;
  const previous: Record<string, unknown> = {};
  for (const c of changed) previous[c] = person[c] ?? null;
  db.prepare(
    `UPDATE persons SET ${changed.map((c) => `${c} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ? AND parish_id = ?`
  ).run(...changed.map((c) => next[c] ?? null), person.id, user.parishId);
  logAudit(user, 'person', person.id, 'update', previous, Object.fromEntries(changed.map((c) => [c, next[c] ?? null])));
}

/** Extra facts each notice carries, so the receiving parish can write the notation. */
function noticeExtra(event: any, otherPartyName?: string | null): Record<string, unknown> {
  const details = parseDetails(event.details);
  switch (event.sacrament_type) {
    case 'confirmation':
      return { confirmationName: details.confirmationName ?? null };
    case 'marriage':
      return { spouseName: otherPartyName ?? details.spouseName ?? null, marriageType: details.marriageType ?? null };
    case 'death':
      return { burialDate: details.burialDate ?? null, burialPlace: details.burialPlace ?? null };
    default:
      return {};
  }
}

interface NoticeResult {
  notificationIds: string[];
  warnings: string[];
}

/**
 * Notices to the parish(es) of baptism for an entry: the person, and for a marriage the
 * linked spouse as well. Call inside the entry's transaction.
 */
function createNoticesForEvent(user: AuthUser, event: any, skipPersonIds: Set<string> = new Set()): NoticeResult {
  const result: NoticeResult = { notificationIds: [], warnings: [] };
  const type = event.sacrament_type as string;
  if (!['confirmation', 'marriage', 'death'].includes(type)) return result;
  const details = parseDetails(event.details);

  const person = db.prepare('SELECT * FROM persons WHERE id = ? AND parish_id = ?').get(event.person_id, user.parishId) as any;
  const spouse =
    type === 'marriage' && details.spousePersonId
      ? (db.prepare('SELECT * FROM persons WHERE id = ? AND parish_id = ?').get(details.spousePersonId, user.parishId) as any)
      : null;

  const parties: { row: any; other: string | null }[] = [{ row: person, other: spouse ? personName(spouse) : (details.spouseName as string) ?? null }];
  if (spouse) parties.push({ row: spouse, other: personName(person) });

  for (const { row, other } of parties) {
    if (!row || skipPersonIds.has(row.id)) continue;
    const id = createBaptismalNotification({
      sendingParishId: user.parishId,
      person: row,
      eventId: event.id,
      type: type as 'confirmation' | 'marriage' | 'death',
      eventDate: event.date,
      church: withCity(event.church, event.church_city),
      minister: event.minister,
      entryNumber: event.entry_number,
      extra: noticeExtra(event, other),
    });
    if (id) {
      result.notificationIds.push(id);
      logAudit(user, 'notification', id, 'create', null, { sacramentType: type, eventId: event.id, personId: row.id });
    }
    const warning = notificationWarning(row, type, user.parishId);
    if (warning) result.warnings.push(warning);
  }

  if (type === 'marriage' && !spouse && details.spouseName) {
    result.warnings.push(
      `${details.spouseName} is not linked to a person record, so no notice was created for the spouse's parish of baptism. ` +
        'If the spouse was baptized in another parish, that parish must also be notified.'
    );
  }
  return result;
}

function withCity(church: string | null | undefined, city: string | null | undefined): string {
  if (!church) return city || '';
  return city && !church.includes(city) ? `${church}, ${city}` : church;
}

function assertNotAlreadyRecorded(person: any, type: SacramentType, excludeEventId?: string) {
  if (!ONCE_ONLY.includes(type)) return;
  const existing = db
    .prepare(
      `SELECT entry_number FROM sacramental_events WHERE person_id = ? AND sacrament_type = ? ${excludeEventId ? 'AND id != ?' : ''} LIMIT 1`
    )
    .get(...([person.id, type, excludeEventId].filter(Boolean) as string[])) as any;
  if (existing) {
    throw conflict(
      `${personName(person)} already has a ${sacramentLabel(type).toLowerCase()} entry (${existing.entry_number}). ` +
        'Open that entry to correct it instead of adding a second one.'
    );
  }
}

/** Insert one entry and everything that follows from it. Call inside db.transaction. */
function createEntry(user: AuthUser, person: any, input: EventInput) {
  assertNotAlreadyRecorded(person, input.sacramentType);
  let entryNumber: string;
  if (input.entryNumber) {
    assertEntryNumberFree(user.parishId, input.sacramentType, input.entryNumber);
    entryNumber = input.entryNumber;
  } else {
    entryNumber = nextEntryNumber(user.parishId, input.sacramentType, input.date);
  }

  const id = uuidv4();
  db.prepare(
    `INSERT INTO sacramental_events (
       id, person_id, sacrament_type, date, church, church_city, parish_id, minister, minister_type,
       entry_number, details, remarks, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
  ).run(
    id,
    person.id,
    input.sacramentType,
    input.date,
    input.church,
    input.churchCity,
    user.parishId,
    input.minister,
    input.ministerType,
    entryNumber,
    JSON.stringify(input.details),
    input.remarks
  );
  const event = getOwnEventRow(user.parishId, id);
  logAudit(user, 'sacramental_event', id, 'create', null, { ...input, entryNumber, personId: person.id });

  const freshPerson = getOwnPersonRow(user.parishId, person.id);
  syncPersonFromEvent(user, freshPerson, event);

  const notices = createNoticesForEvent(user, event);
  return { event, ...notices };
}

function eventWithPerson(parishId: string, id: string) {
  const row = db
    .prepare(
      `SELECT se.*, ${EVENT_PERSON_COLUMNS}
       FROM sacramental_events se JOIN persons p ON p.id = se.person_id
       WHERE se.id = ? AND se.parish_id = ?`
    )
    .get(id, parishId);
  if (!row) throw new HttpError(404, 'Sacramental record not found');
  return mapEvent(row);
}

/** Prefix validation messages with the entry's position in a batch. */
function inBatch<T>(index: number, type: unknown, fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof HttpError && err.status < 500) {
      const label = typeof type === 'string' && (SACRAMENT_TYPES as readonly string[]).includes(type) ? ` (${sacramentLabel(type)})` : '';
      throw new HttpError(err.status, `Entry ${index + 1}${label}: ${err.message}`, err.details);
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// GET /api/sacraments?type&startDate&endDate&page&limit
// ---------------------------------------------------------------------------
router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const parishId = req.user!.parishId;
    const { page, limit, offset } = pagination(req.query, 50, 500);
    const type = optionalOneOf(req.query.type, SACRAMENT_TYPES, 'Sacrament type');
    const startDate = optionalDate(req.query.startDate, 'Start date', { allowFuture: true });
    const endDate = optionalDate(req.query.endDate, 'End date', { allowFuture: true });

    let where = 'WHERE se.parish_id = ?';
    const params: unknown[] = [parishId];
    if (type) {
      where += ' AND se.sacrament_type = ?';
      params.push(type);
    }
    if (startDate) {
      where += ' AND se.date >= ?';
      params.push(startDate);
    }
    if (endDate) {
      where += ' AND se.date <= ?';
      params.push(endDate);
    }

    const total = (db.prepare(`SELECT COUNT(*) AS total FROM sacramental_events se ${where}`).get(...params) as any).total;
    const rows = db
      .prepare(
        `SELECT se.*, ${EVENT_PERSON_COLUMNS}
         FROM sacramental_events se JOIN persons p ON p.id = se.person_id
         ${where}
         ORDER BY se.date DESC, se.created_at DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset);
    res.json({ data: rows.map(mapEvent), total, page, limit });
  })
);

// ---------------------------------------------------------------------------
// GET /api/sacraments/register/:type?year -> RegisterEntry[] (all entries, numeric order)
// ---------------------------------------------------------------------------
router.get(
  '/register/:type',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const type = oneOf(req.params.type, REGISTER_TYPES, 'Register') as RegisterType;
    let year: number | null = null;
    if (req.query.year !== undefined && req.query.year !== '') {
      year = Number(req.query.year);
      if (!Number.isInteger(year) || year < 1500 || year > 2200) throw badRequest('Year must be a four-digit year');
    }
    res.json(loadRegisterEntries(req.user!.parishId, type, year));
  })
);

// ---------------------------------------------------------------------------
// POST /api/sacraments -> 201 {...Event, personName, warnings, notificationIds}
// ---------------------------------------------------------------------------
router.post(
  '/',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    const body = req.body || {};
    const personId = requiredString(body.personId, 'Person', 64);
    const person = getOwnPersonRow(user.parishId, personId);
    const input = parseEventInput(body, person, user.parishId);

    const result = db.transaction(() => createEntry(user, person, input))();
    res.status(201).json({
      ...eventWithPerson(user.parishId, result.event.id),
      warnings: result.warnings,
      notificationIds: result.notificationIds,
    });
  })
);

// ---------------------------------------------------------------------------
// POST /api/sacraments/batch {personId, events} -> 201 {created, warnings, notificationIds}
// All or nothing: one bad entry and nothing is saved.
// ---------------------------------------------------------------------------
router.post(
  '/batch',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    const body = req.body || {};
    const personId = requiredString(body.personId, 'Person', 64);
    const person = getOwnPersonRow(user.parishId, personId);
    if (!Array.isArray(body.events) || body.events.length === 0) {
      throw badRequest('Add at least one sacrament to record.');
    }
    if (body.events.length > 10) throw badRequest('Record at most 10 sacraments at a time.');

    const events: any[] = body.events;
    const inputs = events.map((raw, i) =>
      inBatch(i, raw?.sacramentType, () => {
        if (raw && raw.personId && raw.personId !== personId) throw badRequest('All entries must be for the same person');
        return parseEventInput(raw, person, user.parishId);
      })
    );

    const outcome = db.transaction(() => {
      const created: { id: string; entryNumber: string; sacramentType: string }[] = [];
      const warnings: string[] = [];
      const notificationIds: string[] = [];
      inputs.forEach((input, i) => {
        const fresh = getOwnPersonRow(user.parishId, personId); // reflects earlier entries in this batch
        const r = inBatch(i, input.sacramentType, () => createEntry(user, fresh, input));
        created.push({ id: r.event.id, entryNumber: r.event.entry_number, sacramentType: r.event.sacrament_type });
        warnings.push(...r.warnings);
        notificationIds.push(...r.notificationIds);
      });
      return { created, warnings: [...new Set(warnings)], notificationIds };
    })();

    res.status(201).json(outcome);
  })
);

// ---------------------------------------------------------------------------
// GET /api/sacraments/:id -> Event with personName
// ---------------------------------------------------------------------------
router.get(
  '/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    res.json(eventWithPerson(req.user!.parishId, req.params.id));
  })
);

// ---------------------------------------------------------------------------
// PUT /api/sacraments/:id -> Event. Partial correction of an entry, audited.
// ---------------------------------------------------------------------------
router.put(
  '/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    const existing = getOwnEventRow(user.parishId, req.params.id);
    const person = getOwnPersonRow(user.parishId, existing.person_id);
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k) && body[k] !== undefined;
    const type = existing.sacrament_type as SacramentType;

    if (has('sacramentType') && body.sacramentType !== type) {
      throw badRequest('The sacrament of an entry cannot be changed. Record a new entry in the right register instead.');
    }
    if (has('personId') && body.personId !== existing.person_id) {
      throw badRequest('An entry cannot be moved to another person.');
    }

    const next: Record<string, any> = {};
    if (has('date')) {
      next.date = requiredDate(body.date, dateLabel(type));
      if (person.date_of_birth && next.date < person.date_of_birth) {
        throw badRequest(`The ${dateLabel(type).toLowerCase()} is before ${personName(person)}'s date of birth.`);
      }
    }
    if (has('church')) next.church = requiredString(body.church, 'Church', 300);
    if (has('churchCity')) next.church_city = optionalString(body.churchCity, 'Church city', 100);
    if (has('minister')) next.minister = requiredString(body.minister, 'Minister', 200);
    if (has('ministerType')) next.minister_type = oneOf(body.ministerType, MINISTER_TYPES, 'Minister type');
    if (has('remarks')) next.remarks = optionalString(body.remarks, 'Remarks', 5000);
    if (has('entryNumber')) {
      next.entry_number = requiredString(body.entryNumber, 'Entry number', 50);
      if (next.entry_number !== existing.entry_number) assertEntryNumberFree(user.parishId, existing.sacrament_type, next.entry_number, existing.id);
    }

    const date = next.date ?? existing.date;
    const oldDetails = parseDetails(existing.details);
    let sponsorsCleared = false;
    if (has('details') || next.date) {
      if (has('details') && (body.details === null || typeof body.details !== 'object' || Array.isArray(body.details))) {
        throw badRequest('details must be an object');
      }
      // Keys sent replace the stored ones; keys sent empty are removed; others are kept
      const merged: Record<string, unknown> = { ...oldDetails };
      const incoming: Record<string, unknown> = has('details') ? body.details : {};
      // A different linked spouse brings their own name unless one is typed
      if ('spousePersonId' in incoming && incoming.spousePersonId !== oldDetails.spousePersonId && !incoming.spouseName) {
        delete merged.spouseName;
      }
      for (const [k, v] of Object.entries(incoming)) {
        if (v === null || v === '') {
          delete merged[k];
          if (k === 'sponsors') sponsorsCleared = true;
        } else {
          merged[k] = v;
        }
      }
      const cleaned = cleanDetails(merged, type, date, user.parishId, existing.person_id);
      if (JSON.stringify(cleaned) !== JSON.stringify(oldDetails)) next.details = JSON.stringify(cleaned);
    }

    const changed = Object.keys(next).filter((c) => (existing[c] ?? null) !== (next[c] ?? null));
    let notices: NoticeResult = { notificationIds: [], warnings: [] };

    if (changed.length > 0) {
      db.transaction(() => {
        const previous = Object.fromEntries(changed.map((c) => [c, existing[c] ?? null]));
        const values = Object.fromEntries(changed.map((c) => [c, next[c] ?? null]));
        db.prepare(
          `UPDATE sacramental_events SET ${changed.map((c) => `${c} = ?`).join(', ')}, updated_at = datetime('now')
           WHERE id = ? AND parish_id = ?`
        ).run(...changed.map((c) => next[c] ?? null), existing.id, user.parishId);
        logAudit(user, 'sacramental_event', existing.id, 'update', previous, values);

        const event = getOwnEventRow(user.parishId, existing.id);
        syncPersonFromEvent(user, getOwnPersonRow(user.parishId, existing.person_id), event, { sponsorsCleared });

        // Notices not yet sent carry the corrected facts
        const pending = db
          .prepare(
            `SELECT * FROM notifications
             WHERE sacramental_event_id = ? AND sending_parish_id = ? AND status = 'pending' AND sacrament_type = ?`
          )
          .all(existing.id, user.parishId, type) as any[];
        for (const n of pending) {
          const d = parseDetails(n.event_details);
          const updated = {
            ...d,
            date: event.date,
            church: withCity(event.church, event.church_city),
            minister: event.minister,
            entryNumber: event.entry_number,
            ...Object.fromEntries(Object.entries(noticeExtra(event)).filter(([k]) => k !== 'spouseName')),
          };
          db.prepare(
            `UPDATE notifications SET event_date = ?, event_details = ?, updated_at = datetime('now') WHERE id = ?`
          ).run(event.date, JSON.stringify(updated), n.id);
        }

        // A spouse linked now gets the notice the marriage requires
        const newSpouse = parseDetails(event.details).spousePersonId;
        if (type === 'marriage' && newSpouse && newSpouse !== oldDetails.spousePersonId) {
          const already = new Set(
            (
              db
                .prepare(`SELECT person_id FROM notifications WHERE sacramental_event_id = ? AND sacrament_type = 'marriage'`)
                .all(existing.id) as any[]
            ).map((r) => r.person_id)
          );
          notices = createNoticesForEvent(user, event, new Set([...already, existing.person_id]));
        }
      })();
    }

    res.json({ ...eventWithPerson(user.parishId, existing.id), ...notices });
  })
);

// ---------------------------------------------------------------------------
// POST /api/sacraments/:id/annotate {annotation} -> Event
// ---------------------------------------------------------------------------
router.post(
  '/:id/annotate',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    const existing = getOwnEventRow(user.parishId, req.params.id);
    const annotation = requiredString(req.body?.annotation, 'Note', 2000);
    const line = `[${todayIso()}] ${annotation}`;
    const remarks = existing.remarks ? `${existing.remarks}\n${line}` : line;

    db.transaction(() => {
      db.prepare(`UPDATE sacramental_events SET remarks = ?, updated_at = datetime('now') WHERE id = ? AND parish_id = ?`).run(
        remarks,
        existing.id,
        user.parishId
      );
      logAudit(user, 'sacramental_event', existing.id, 'annotate', { remarks: existing.remarks }, { remarks });
    })();
    res.json(eventWithPerson(user.parishId, existing.id));
  })
);

// ---------------------------------------------------------------------------
// POST /api/sacraments/:id/annulment {annulmentDate, tribunalReference?}
// -> {...Event, notificationIds, warnings}
// ---------------------------------------------------------------------------
router.post(
  '/:id/annulment',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    const existing = getOwnEventRow(user.parishId, req.params.id);
    if (existing.sacrament_type !== 'marriage') {
      throw badRequest('A declaration of nullity can only be recorded on a marriage entry.');
    }
    const details = parseDetails(existing.details);
    if (details.annulmentDate) {
      throw conflict(`A declaration of nullity is already recorded for this marriage (${details.annulmentDate}).`);
    }
    const annulmentDate = requiredDate(req.body?.annulmentDate, 'Date of the declaration of nullity');
    if (annulmentDate <= existing.date) {
      throw badRequest('The date of the declaration of nullity must be after the wedding date.');
    }
    const tribunalReference = optionalString(req.body?.tribunalReference, 'Tribunal reference', 100);

    const updatedDetails = { ...details, annulmentDate, ...(tribunalReference ? { tribunalReference } : {}) };
    const line =
      `[${todayIso()}] Declaration of nullity granted on ${annulmentDate}` +
      (tribunalReference ? ` (tribunal reference ${tribunalReference}).` : '.');
    const remarks = existing.remarks ? `${existing.remarks}\n${line}` : line;

    const notices: NoticeResult = { notificationIds: [], warnings: [] };
    db.transaction(() => {
      db.prepare(
        `UPDATE sacramental_events SET details = ?, remarks = ?, updated_at = datetime('now') WHERE id = ? AND parish_id = ?`
      ).run(JSON.stringify(updatedDetails), remarks, existing.id, user.parishId);
      logAudit(
        user,
        'sacramental_event',
        existing.id,
        'annotate',
        { details, remarks: existing.remarks },
        { details: updatedDetails, remarks }
      );

      // Notices of nullity to both spouses' parishes of baptism
      const person = getOwnPersonRow(user.parishId, existing.person_id);
      const spouse = details.spousePersonId
        ? (db.prepare('SELECT * FROM persons WHERE id = ? AND parish_id = ?').get(details.spousePersonId, user.parishId) as any)
        : null;
      const parties = [{ row: person, other: spouse ? personName(spouse) : (details.spouseName as string) ?? null }];
      if (spouse) parties.push({ row: spouse, other: personName(person) });
      for (const { row, other } of parties) {
        const id = createBaptismalNotification({
          sendingParishId: user.parishId,
          person: row,
          eventId: existing.id,
          type: 'annulment',
          eventDate: annulmentDate,
          church: withCity(existing.church, existing.church_city),
          minister: existing.minister,
          entryNumber: existing.entry_number,
          extra: { spouseName: other, marriageDate: existing.date, tribunalReference },
        });
        if (id) {
          notices.notificationIds.push(id);
          logAudit(user, 'notification', id, 'create', null, { sacramentType: 'annulment', eventId: existing.id, personId: row.id });
        }
        const warning = notificationWarning(row, 'annulment', user.parishId);
        if (warning) notices.warnings.push(warning);
      }
    })();

    res.json({ ...eventWithPerson(user.parishId, existing.id), ...notices });
  })
);

export default router;
