// Record requests between parishes ("please send us the baptismal record for ...")
// and invitations for other parishes to join the platform.
import { Router, Response } from 'express';
import { randomUUID as uuidv4 } from 'crypto';
import crypto from 'crypto';
import db from '../db/index.js';
import { AuthRequest, extractDomain, isPublicEmailDomain } from '../middleware/auth.js';
import {
  asyncHandler,
  badRequest,
  conflict,
  notFound,
  oneOf,
  optionalDate,
  optionalEmail,
  optionalOneOf,
  optionalString,
  pagination,
  parseJson,
  requiredString,
} from '../lib/http.js';
import { logAudit } from '../lib/registers.js';
import { SACRAMENT_TYPES } from '../db/schema.js';

const router = Router();
const PARISH_INVITE_DAYS = 30;
const STATUSES = ['pending', 'fulfilled', 'denied', 'cancelled'] as const;

const SELECT_REQUEST = `
  SELECT rr.*,
    rp.name AS requesting_parish_name, rp.city AS requesting_parish_city, rp.state AS requesting_parish_state,
    rp.email AS requesting_parish_email,
    tp.name AS target_parish_full_name, tp.city AS target_parish_full_city, tp.state AS target_parish_full_state,
    tp.is_on_platform AS target_on_platform,
    ru.first_name AS requester_first_name, ru.last_name AS requester_last_name, ru.email AS requester_email,
    fu.first_name AS fulfiller_first_name, fu.last_name AS fulfiller_last_name
  FROM record_requests rr
  LEFT JOIN parishes rp ON rr.requesting_parish_id = rp.id
  LEFT JOIN parishes tp ON rr.target_parish_id = tp.id
  LEFT JOIN users ru ON rr.requesting_user_id = ru.id
  LEFT JOIN users fu ON rr.fulfilled_by_user_id = fu.id`;

function mapRequestFromDb(row: any, viewerParishId: string) {
  return {
    id: row.id,
    direction: row.requesting_parish_id === viewerParishId ? 'outgoing' : 'incoming',
    requestingUserId: row.requesting_user_id,
    requestingParishId: row.requesting_parish_id,
    requestingParishName: row.requesting_parish_name,
    requestingParishCity: row.requesting_parish_city,
    requestingParishState: row.requesting_parish_state,
    requestingParishEmail: row.requesting_parish_email,
    requesterName: row.requester_first_name ? `${row.requester_first_name} ${row.requester_last_name}` : undefined,
    requesterEmail: row.requester_email,
    targetParishId: row.target_parish_id,
    targetParishName: row.target_parish_full_name || row.target_parish_name,
    targetParishCity: row.target_parish_full_city || row.target_parish_city,
    targetParishState: row.target_parish_full_state || row.target_parish_state,
    targetOnPlatform: !!row.target_on_platform,
    personFirstName: row.person_first_name,
    personLastName: row.person_last_name,
    personDob: row.person_dob,
    sacramentType: row.sacrament_type,
    requestNotes: row.request_notes,
    status: row.status,
    responseNotes: row.response_notes,
    responseData: parseJson(row.response_data, null),
    fulfilledByUserId: row.fulfilled_by_user_id,
    fulfillerName: row.fulfiller_first_name ? `${row.fulfiller_first_name} ${row.fulfiller_last_name}` : undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getVisibleRequest(id: string, parishId: string): any {
  return db
    .prepare(`${SELECT_REQUEST} WHERE rr.id = ? AND (rr.requesting_parish_id = ? OR rr.target_parish_id = ?)`)
    .get(id, parishId, parishId);
}

// ---------------------------------------------------------------------------- fixed paths first
// (they must be registered before /:id or Express would treat "counts" as an id)

router.get('/counts', (req: AuthRequest, res: Response) => {
  const parishId = req.user!.parishId;
  const count = (sql: string) => (db.prepare(sql).get(parishId) as any).c as number;
  res.json({
    outgoingPending: count(`SELECT COUNT(*) AS c FROM record_requests WHERE requesting_parish_id = ? AND status = 'pending'`),
    incomingPending: count(`SELECT COUNT(*) AS c FROM record_requests WHERE target_parish_id = ? AND status = 'pending'`),
    newlyFulfilled: count(
      `SELECT COUNT(*) AS c FROM record_requests WHERE requesting_parish_id = ? AND status = 'fulfilled' AND updated_at >= datetime('now', '-30 days')`
    ),
  });
});

router.get('/invitations/sent', (req: AuthRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT i.*, u.first_name || ' ' || u.last_name AS inviter_name
       FROM invitations i LEFT JOIN users u ON i.inviting_user_id = u.id
       WHERE i.inviting_parish_id = ? AND i.kind = 'parish'
       ORDER BY i.created_at DESC`
    )
    .all(req.user!.parishId) as any[];
  res.json(
    rows.map((inv) => {
      const expired = new Date(inv.expires_at).getTime() <= Date.now();
      const usable = inv.status === 'pending' && !expired;
      return {
        id: inv.id,
        inviterName: inv.inviter_name,
        invitedEmail: inv.invited_email,
        invitedParishName: inv.invited_parish_name,
        invitedParishCity: inv.invited_parish_city,
        invitedParishState: inv.invited_parish_state,
        status: inv.status === 'pending' && expired ? 'expired' : inv.status,
        message: inv.message,
        registrationLink: usable ? `/register?invitation=${inv.token}` : null,
        createdAt: inv.created_at,
        expiresAt: inv.expires_at,
      };
    })
  );
});

// Invite another parish to join the platform
router.post('/invite', (req: AuthRequest, res: Response) => {
  const email = optionalEmail(req.body?.email);
  if (!email) throw badRequest('Email address is required');
  const parishName = requiredString(req.body?.parishName, 'Parish name', 200);
  const parishCity = optionalString(req.body?.parishCity, 'City', 100);
  const parishState = optionalString(req.body?.parishState, 'State', 50);
  const message = optionalString(req.body?.message, 'Message', 1000);

  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
    throw conflict('Someone with this email address already uses the app.');
  }
  const domain = extractDomain(email);
  if (!isPublicEmailDomain(domain)) {
    const claimed = db
      .prepare(`SELECT p.name FROM parish_domains pd JOIN parishes p ON pd.parish_id = p.id WHERE pd.domain = ?`)
      .get(domain) as any;
    if (claimed) throw conflict(`${claimed.name} is already using the app with @${domain} email addresses.`);
  }
  const existing = db
    .prepare(`SELECT id FROM invitations WHERE invited_email = ? AND kind = 'parish' AND status = 'pending' AND expires_at > ?`)
    .get(email, new Date().toISOString());
  if (existing) throw conflict('An invitation has already been sent to this email address and is still open.');

  const id = uuidv4();
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + PARISH_INVITE_DAYS * 86_400_000).toISOString();
  db.prepare(
    `INSERT INTO invitations (id, inviting_user_id, inviting_parish_id, invited_email,
       invited_parish_name, invited_parish_city, invited_parish_state,
       token, status, message, kind, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, 'parish', ?, ?)`
  ).run(id, req.user!.id, req.user!.parishId, email, parishName, parishCity, parishState, token, message, now.toISOString(), expiresAt);
  logAudit(req.user, 'invitation', id, 'invite', null, { kind: 'parish', email, parishName });

  res.status(201).json({
    id,
    token,
    invitedEmail: email,
    invitedParishName: parishName,
    expiresAt,
    // Email delivery is not built yet: the sender copies this link into their own email.
    registrationLink: `/register?invitation=${token}`,
  });
});

// ---------------------------------------------------------------------------- list and create
router.get('/', (req: AuthRequest, res: Response) => {
  const parishId = req.user!.parishId;
  const { page, limit, offset } = pagination(req.query as any, 25, 200);
  const direction = optionalOneOf(req.query.direction || null, ['incoming', 'outgoing'] as const, 'Direction');
  const status = optionalOneOf(req.query.status || null, STATUSES, 'Status');

  const where: string[] = [];
  const params: unknown[] = [];
  if (direction === 'outgoing') {
    where.push('rr.requesting_parish_id = ?');
    params.push(parishId);
  } else if (direction === 'incoming') {
    where.push('rr.target_parish_id = ?');
    params.push(parishId);
  } else {
    where.push('(rr.requesting_parish_id = ? OR rr.target_parish_id = ?)');
    params.push(parishId, parishId);
  }
  if (status) {
    where.push('rr.status = ?');
    params.push(status);
  }
  const whereSql = where.join(' AND ');
  const total = (db.prepare(`SELECT COUNT(*) AS c FROM record_requests rr WHERE ${whereSql}`).get(...params) as any).c;
  const rows = db.prepare(`${SELECT_REQUEST} WHERE ${whereSql} ORDER BY rr.created_at DESC LIMIT ? OFFSET ?`).all(...params, limit, offset);
  res.json({ data: rows.map((r) => mapRequestFromDb(r, parishId)), total, page, limit });
});

router.post('/', (req: AuthRequest, res: Response) => {
  const body = req.body || {};
  const parishId = req.user!.parishId;
  const personFirstName = requiredString(body.personFirstName, 'First name', 100);
  const personLastName = requiredString(body.personLastName, 'Last name', 100);
  const personDob = optionalDate(body.personDob, 'Date of birth');
  const sacramentType = oneOf(body.sacramentType, SACRAMENT_TYPES, 'Sacrament type');
  const requestNotes = optionalString(body.requestNotes, 'Notes', 2000);

  let targetParishId: string | null = optionalString(body.targetParishId, 'Target parish', 100);
  let targetParishName = optionalString(body.targetParishName, 'Parish name', 200);
  const targetParishCity = optionalString(body.targetParishCity, 'City', 100);
  const targetParishState = optionalString(body.targetParishState, 'State', 50);

  if (targetParishId) {
    const target = db.prepare('SELECT id, name FROM parishes WHERE id = ?').get(targetParishId) as any;
    if (!target) throw badRequest('The selected parish was not found');
    if (target.id === parishId) throw badRequest('You cannot send a record request to your own parish');
    targetParishName = target.name;
  } else if (!targetParishName) {
    throw badRequest('Choose the parish that holds the record, or type its name');
  }

  const id = uuidv4();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO record_requests (
       id, requesting_user_id, requesting_parish_id,
       target_parish_id, target_parish_name, target_parish_city, target_parish_state,
       person_first_name, person_last_name, person_dob,
       sacrament_type, request_notes, status, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
  ).run(
    id, req.user!.id, parishId, targetParishId, targetParishName, targetParishCity, targetParishState,
    personFirstName, personLastName, personDob, sacramentType, requestNotes, now, now
  );
  logAudit(req.user, 'record_request', id, 'create', null, { sacramentType, targetParishId, targetParishName });
  res.status(201).json(mapRequestFromDb(getVisibleRequest(id, parishId), parishId));
});

// ---------------------------------------------------------------------------- single request
router.get('/:id', (req: AuthRequest, res: Response) => {
  const row = getVisibleRequest(req.params.id, req.user!.parishId);
  if (!row) throw notFound('Record request');
  res.json(mapRequestFromDb(row, req.user!.parishId));
});

function pendingIncoming(id: string, parishId: string): any {
  const row = db.prepare(`SELECT * FROM record_requests WHERE id = ? AND target_parish_id = ?`).get(id, parishId) as any;
  if (!row) throw notFound('Record request');
  if (row.status !== 'pending') throw conflict(`This request is already ${row.status}.`);
  return row;
}

router.post(
  '/:id/fulfill',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const parishId = req.user!.parishId;
    const existing = pendingIncoming(req.params.id, parishId);
    const responseNotes = optionalString(req.body?.responseNotes, 'Response notes', 4000);
    const raw = req.body?.responseData;
    let responseData: Record<string, string | null> | null = null;
    if (raw && typeof raw === 'object') {
      responseData = {
        sacramentType: optionalOneOf(raw.sacramentType || null, SACRAMENT_TYPES, 'Sacrament type') ?? existing.sacrament_type,
        date: optionalDate(raw.date, 'Date of the sacrament'),
        church: optionalString(raw.church, 'Church', 200),
        minister: optionalString(raw.minister, 'Minister', 200),
        entryNumber: optionalString(raw.entryNumber, 'Entry number', 50),
        notations: optionalString(raw.notations, 'Notations', 4000),
      };
    }
    if (!responseNotes && !responseData) {
      throw badRequest('Add the record details or a note before marking this request fulfilled');
    }
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE record_requests SET status = 'fulfilled', response_notes = ?, response_data = ?, fulfilled_by_user_id = ?, updated_at = ?
       WHERE id = ?`
    ).run(responseNotes, responseData ? JSON.stringify(responseData) : null, req.user!.id, now, existing.id);
    logAudit(req.user, 'record_request', existing.id, 'status_change', { status: 'pending' }, { status: 'fulfilled' });
    res.json(mapRequestFromDb(getVisibleRequest(existing.id, parishId), parishId));
  })
);

router.post('/:id/deny', (req: AuthRequest, res: Response) => {
  const parishId = req.user!.parishId;
  const existing = pendingIncoming(req.params.id, parishId);
  const responseNotes = optionalString(req.body?.responseNotes, 'Reason', 4000);
  db.prepare(`UPDATE record_requests SET status = 'denied', response_notes = ?, updated_at = ? WHERE id = ?`).run(
    responseNotes, new Date().toISOString(), existing.id
  );
  logAudit(req.user, 'record_request', existing.id, 'status_change', { status: 'pending' }, { status: 'denied' });
  res.json(mapRequestFromDb(getVisibleRequest(existing.id, parishId), parishId));
});

router.post('/:id/cancel', (req: AuthRequest, res: Response) => {
  const parishId = req.user!.parishId;
  const row = db.prepare(`SELECT * FROM record_requests WHERE id = ? AND requesting_parish_id = ?`).get(req.params.id, parishId) as any;
  if (!row) throw notFound('Record request');
  if (row.status !== 'pending') throw conflict(`This request is already ${row.status}.`);
  db.prepare(`UPDATE record_requests SET status = 'cancelled', updated_at = ? WHERE id = ?`).run(new Date().toISOString(), row.id);
  logAudit(req.user, 'record_request', row.id, 'status_change', { status: 'pending' }, { status: 'cancelled' });
  res.json(mapRequestFromDb(getVisibleRequest(row.id, parishId), parishId));
});

export default router;
