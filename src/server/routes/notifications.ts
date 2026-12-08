// Cross-parish notices to the parish of baptism (Canon Law c. 535 §2).
//
// Who sees what:
//   - The SENDING parish sees its own notices in every status ('outgoing').
//   - The RECEIVING parish sees a notice once the sender has marked it sent ('incoming').
//     It never gets the sender's person or register entry ids: everything it needs to
//     find its baptismal entry is in eventDetails.
//   - Nobody else can see a notice at all (404).
//
// Status workflow (409 for anything else):
//   pending  -> sent      sender ("I mailed it" / "send it")
//   sent     -> received  receiver
//   sent/received -> recorded   receiver (writes the notation on its own person record),
//                               or the sender for a paper notice the other parish confirmed by mail
import { Router, Response } from 'express';
import { randomUUID as uuidv4 } from 'crypto';
import db from '../db/index.js';
import type { AuthRequest, AuthUser } from '../middleware/auth.js';
import {
  asyncHandler,
  badRequest,
  conflict,
  notFound,
  oneOf,
  optionalOneOf,
  optionalString,
  pagination,
  requiredDate,
  requiredString,
  todayIso,
} from '../lib/http.js';
import { getOwnPersonRow, logAudit } from '../lib/registers.js';
import {
  NOTIFICATION_ITEM_SQL,
  formatDateLong,
  fullName,
  mapNotificationItem,
  parseDetails,
  sacramentLabel,
} from '../types/index.js';

const router = Router();

const STATUSES = ['pending', 'sent', 'received', 'recorded'] as const;
const DIRECTIONS = ['outgoing', 'incoming'] as const;
const INCOMING_TYPES = ['confirmation', 'marriage', 'death', 'annulment', 'first_communion', 'profession_of_faith'] as const;
const INCOMING_DETAIL_KEYS = [
  'church',
  'minister',
  'entryNumber',
  'spouseName',
  'confirmationName',
  'marriageDate',
  'tribunalReference',
  'firstName',
  'middleName',
  'lastName',
  'dateOfBirth',
  'fatherName',
  'motherMaidenName',
  'baptismDate',
  'baptismChurch',
  'baptismEntryNumber',
  'burialPlace',
];

/** Notices this parish may see: its own, and those sent to it. */
const VISIBLE_SQL = `(n.sending_parish_id = ? OR (n.receiving_parish_id = ? AND n.status != 'pending'))`;

function loadItem(parishId: string, id: string) {
  const row = db.prepare(`${NOTIFICATION_ITEM_SQL} WHERE n.id = ? AND ${VISIBLE_SQL}`).get(id, parishId, parishId);
  if (!row) throw notFound('Notification');
  return mapNotificationItem(row, parishId);
}

function loadVisibleRow(parishId: string, id: string): any {
  const row = db.prepare(`SELECT n.* FROM notifications n WHERE n.id = ? AND ${VISIBLE_SQL}`).get(id, parishId, parishId);
  if (!row) throw notFound('Notification');
  return row;
}

function alreadyMessage(status: string): string {
  return status === 'recorded' ? 'This notification was already recorded' : `This notification was already marked ${status}`;
}

function setStatus(user: AuthUser, row: any, status: string, extra: Record<string, unknown> = {}) {
  const now = new Date().toISOString();
  const columns: Record<string, unknown> = { status, ...extra };
  if (status === 'sent') columns.date_sent = now;
  if (status === 'received') columns.date_received = now;
  if (status === 'recorded') {
    columns.date_recorded = now;
    if (!row.date_received && row.receiving_parish_id === user.parishId) columns.date_received = now;
  }
  const keys = Object.keys(columns);
  db.prepare(`UPDATE notifications SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`).run(
    ...keys.map((k) => columns[k]),
    row.id
  );
  logAudit(
    user,
    'notification',
    row.id,
    'status_change',
    { status: row.status },
    Object.fromEntries(keys.map((k) => [k, columns[k]]))
  );
}

/** The dated margin notation written on the receiving parish's person record. */
function notationText(row: any, senderName: string): string {
  const d = parseDetails(row.event_details) as Record<string, any>;
  const date = formatDateLong(row.event_date);
  const where = d.church ? ` at ${d.church}` : '';
  const entry = d.entryNumber ? ` (their entry ${d.entryNumber})` : '';
  let text: string;
  switch (row.sacrament_type) {
    case 'confirmation':
      text = `Confirmed on ${date}${where}${d.confirmationName ? `, taking the name ${d.confirmationName}` : ''}${entry}.`;
      break;
    case 'marriage':
      text = `Married${d.spouseName ? ' ' + d.spouseName : ''} on ${date}${where}${entry}.`;
      break;
    case 'death':
      text = `Died on ${date}${entry}.`;
      break;
    case 'annulment':
      text =
        `Declaration of Nullity of the marriage${d.spouseName ? ' to ' + d.spouseName : ''}` +
        `${d.marriageDate ? ' of ' + formatDateLong(d.marriageDate) : ''} granted on ${date}` +
        `${d.tribunalReference ? ' (tribunal reference ' + d.tribunalReference + ')' : ''}.`;
      break;
    default:
      text = `${sacramentLabel(row.sacrament_type)} on ${date}${where}${entry}.`;
  }
  return `[${todayIso()}] Notation: ${text} Notice from ${senderName}.`;
}

// ---------------------------------------------------------------------------
// GET /api/notifications?status&direction&page&limit
// ---------------------------------------------------------------------------
router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const parishId = req.user!.parishId;
    const { page, limit, offset } = pagination(req.query, 50, 200);
    const status = optionalOneOf(req.query.status, STATUSES, 'Status');
    const direction = optionalOneOf(req.query.direction, DIRECTIONS, 'Direction');

    let where: string;
    const params: unknown[] = [];
    if (direction === 'outgoing') {
      where = 'WHERE n.sending_parish_id = ?';
      params.push(parishId);
    } else if (direction === 'incoming') {
      where = `WHERE n.receiving_parish_id = ? AND n.status != 'pending' AND (n.sending_parish_id IS NULL OR n.sending_parish_id != ?)`;
      params.push(parishId, parishId);
    } else {
      where = `WHERE ${VISIBLE_SQL}`;
      params.push(parishId, parishId);
    }
    if (status) {
      where += ' AND n.status = ?';
      params.push(status);
    }

    const total = (db.prepare(`SELECT COUNT(*) AS total FROM notifications n ${where}`).get(...params) as any).total;
    const rows = db
      .prepare(`${NOTIFICATION_ITEM_SQL} ${where} ORDER BY n.created_at DESC, n.id LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    res.json({ data: rows.map((r) => mapNotificationItem(r, parishId)), total, page, limit });
  })
);

// ---------------------------------------------------------------------------
// GET /api/notifications/pending-count -> {outgoing, incoming}
// ---------------------------------------------------------------------------
router.get(
  '/pending-count',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const parishId = req.user!.parishId;
    const outgoing = (
      db.prepare(`SELECT COUNT(*) AS n FROM notifications WHERE sending_parish_id = ? AND status = 'pending'`).get(parishId) as any
    ).n;
    const incoming = (
      db
        .prepare(
          `SELECT COUNT(*) AS n FROM notifications
           WHERE receiving_parish_id = ? AND status IN ('sent', 'received')
             AND (sending_parish_id IS NULL OR sending_parish_id != ?)`
        )
        .get(parishId, parishId) as any
    ).n;
    res.json({ outgoing, incoming });
  })
);

// ---------------------------------------------------------------------------
// POST /api/notifications/incoming -> 201 item. Log a paper notice that came by mail.
// ---------------------------------------------------------------------------
router.post(
  '/incoming',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    const body = req.body || {};
    const sendingParishName = requiredString(body.sendingParishName, 'The parish that sent the notice', 300);
    const sacramentType = oneOf(body.sacramentType, INCOMING_TYPES, 'Sacrament type');
    const eventDate = requiredDate(body.eventDate, 'Date');
    const localPersonId = optionalString(body.localPersonId, 'Person', 64);
    const local = localPersonId ? getOwnPersonRow(user.parishId, localPersonId) : null;
    const notes = optionalString(body.notes, 'Notes', 5000);

    const rawDetails = body.eventDetails ?? {};
    if (typeof rawDetails !== 'object' || Array.isArray(rawDetails)) throw badRequest('eventDetails must be an object');
    const details: Record<string, string> = {};
    for (const key of INCOMING_DETAIL_KEYS) {
      const value = optionalString((rawDetails as any)[key], key, 500);
      if (value) details[key] = value;
    }
    const personName =
      optionalString(body.personName, 'Name', 200) ||
      fullName(details.firstName, details.middleName, details.lastName) ||
      (local ? fullName(local.first_name, local.middle_name, local.last_name) : '');
    if (!personName) throw badRequest("Enter the person's name, or choose the person from your records.");

    const parish = db.prepare('SELECT name, city FROM parishes WHERE id = ?').get(user.parishId) as any;
    const id = uuidv4();
    const eventDetails = { ...details, personName, sacramentType, date: eventDate };

    db.transaction(() => {
      db.prepare(
        `INSERT INTO notifications (
           id, sending_parish_id, sending_parish_name, receiving_parish_id, receiving_parish_name,
           person_id, sacramental_event_id, receiving_person_id, sacrament_type, event_date, event_details,
           status, method, date_received, notes, created_at, updated_at
         ) VALUES (?, NULL, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, 'received', 'paper', ?, ?, datetime('now'), datetime('now'))`
      ).run(
        id,
        sendingParishName,
        user.parishId,
        parish ? `${parish.name}${parish.city ? ', ' + parish.city : ''}` : user.parishName || '',
        local ? local.id : null,
        sacramentType,
        eventDate,
        JSON.stringify(eventDetails),
        new Date().toISOString(),
        notes
      );
      logAudit(user, 'notification', id, 'create', null, { direction: 'incoming', method: 'paper', sacramentType, eventDate });
    })();

    res.status(201).json(loadItem(user.parishId, id));
  })
);

// ---------------------------------------------------------------------------
// GET /api/notifications/:id -> item
// ---------------------------------------------------------------------------
router.get(
  '/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    res.json(loadItem(req.user!.parishId, req.params.id));
  })
);

// ---------------------------------------------------------------------------
// POST /api/notifications/:id/send  (sender, from pending)
// ---------------------------------------------------------------------------
router.post(
  '/:id/send',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    const row = loadVisibleRow(user.parishId, req.params.id);
    if (row.sending_parish_id !== user.parishId) {
      throw conflict('Only the parish that created this notice can mark it sent.');
    }
    if (row.status !== 'pending') throw conflict(alreadyMessage(row.status));
    db.transaction(() => setStatus(user, row, 'sent'))();
    res.json(loadItem(user.parishId, row.id));
  })
);

// ---------------------------------------------------------------------------
// POST /api/notifications/:id/receive  (receiver, from sent)
// ---------------------------------------------------------------------------
router.post(
  '/:id/receive',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    const row = loadVisibleRow(user.parishId, req.params.id);
    if (row.receiving_parish_id !== user.parishId || row.sending_parish_id === user.parishId) {
      throw conflict('Only the parish this notice was sent to can mark it received.');
    }
    if (row.status !== 'sent') throw conflict(alreadyMessage(row.status));
    db.transaction(() => setStatus(user, row, 'received'))();
    res.json(loadItem(user.parishId, row.id));
  })
);

// ---------------------------------------------------------------------------
// POST /api/notifications/:id/record {localPersonId?}
// ---------------------------------------------------------------------------
router.post(
  '/:id/record',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    const row = loadVisibleRow(user.parishId, req.params.id);
    const isSender = row.sending_parish_id === user.parishId;
    const isReceiver = !isSender && row.receiving_parish_id === user.parishId;
    const localPersonId = optionalString(req.body?.localPersonId, 'Person', 64);

    if (row.status === 'recorded') throw conflict(alreadyMessage('recorded'));

    if (isSender) {
      if (localPersonId) throw badRequest('Only the parish that keeps the baptismal record can choose its person record.');
      if (row.method !== 'paper') {
        throw conflict('The parish of baptism marks a digital notice recorded once it has written the notation.');
      }
      if (row.status !== 'sent') throw conflict('Mark this notice sent before marking it recorded.');
      db.transaction(() => setStatus(user, row, 'recorded'))();
      return res.json(loadItem(user.parishId, row.id));
    }

    if (!isReceiver) throw notFound('Notification');
    if (row.status !== 'sent' && row.status !== 'received') throw conflict(alreadyMessage(row.status));

    const targetId = localPersonId || row.receiving_person_id || null;
    const local = targetId ? getOwnPersonRow(user.parishId, targetId) : null;

    db.transaction(() => {
      const extra: Record<string, unknown> = {};
      if (local) {
        const senderName =
          row.sending_parish_name ||
          (row.sending_parish_id
            ? ((db.prepare('SELECT name FROM parishes WHERE id = ?').get(row.sending_parish_id) as any)?.name ?? '')
            : '') ||
          'another parish';
        const line = notationText(row, senderName);
        const notes = local.notes ? `${local.notes}\n${line}` : line;
        db.prepare(`UPDATE persons SET notes = ?, updated_at = datetime('now') WHERE id = ? AND parish_id = ?`).run(
          notes,
          local.id,
          user.parishId
        );
        logAudit(user, 'person', local.id, 'annotate', { notes: local.notes ?? null }, { notes, notificationId: row.id });
        extra.receiving_person_id = local.id;
      }
      setStatus(user, row, 'recorded', extra);
    })();

    res.json(loadItem(user.parishId, row.id));
  })
);

export default router;
