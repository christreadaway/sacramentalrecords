// Parish staff accounts: list, invite, change roles, deactivate.
// Only an administrator can change who has access. There is always at least one
// active administrator per parish, so a parish can never lock itself out.
import { Router, Response } from 'express';
import { randomUUID as uuidv4 } from 'crypto';
import crypto from 'crypto';
import db from '../db/index.js';
import { AuthRequest, requireRole, UserRole } from '../middleware/auth.js';
import { asyncHandler, badRequest, conflict, notFound, oneOf, optionalEmail, optionalString } from '../lib/http.js';
import { logAudit } from '../lib/registers.js';
import { USER_ROLES } from '../db/schema.js';
import { createPasswordReset } from '../lib/password-reset.js';

const router = Router();
const adminOnly = requireRole('admin');
const STAFF_INVITE_DAYS = 14;

function mapUser(row: any) {
  return {
    id: row.id,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    role: row.role,
    isActive: !!row.is_active,
    createdAt: row.created_at,
  };
}

function mapInvitation(row: any) {
  const expired = new Date(row.expires_at).getTime() <= Date.now();
  return {
    id: row.id,
    invitedEmail: row.invited_email,
    role: row.role || 'secretary',
    status: row.status === 'pending' && expired ? 'expired' : row.status,
    invitedBy: row.inviter_name || null,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    // The link is shown only while it can still be used
    registrationLink: row.status === 'pending' && !expired ? `/register?invitation=${row.token}` : null,
  };
}

function ownUser(parishId: string, userId: string): any {
  const row = db.prepare('SELECT * FROM users WHERE id = ? AND parish_id = ?').get(userId, parishId);
  if (!row) throw notFound('Staff member');
  return row;
}

function activeAdminCount(parishId: string): number {
  return (db.prepare(`SELECT COUNT(*) AS c FROM users WHERE parish_id = ? AND role = 'admin' AND is_active = 1`).get(parishId) as any).c;
}

// ---------------------------------------------------------------------------- list
router.get('/', (req: AuthRequest, res: Response) => {
  const rows = db
    .prepare(`SELECT * FROM users WHERE parish_id = ? ORDER BY is_active DESC, last_name, first_name`)
    .all(req.user!.parishId);
  res.json(rows.map(mapUser));
});

// ---------------------------------------------------------------------------- invitations
router.get('/invitations', adminOnly, (req: AuthRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT i.*, u.first_name || ' ' || u.last_name AS inviter_name
       FROM invitations i LEFT JOIN users u ON i.inviting_user_id = u.id
       WHERE i.inviting_parish_id = ? AND i.kind = 'staff'
       ORDER BY i.created_at DESC`
    )
    .all(req.user!.parishId);
  res.json(rows.map(mapInvitation));
});

router.post(
  '/invitations',
  adminOnly,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const email = optionalEmail(req.body?.email);
    if (!email) throw badRequest('Email is required');
    const role = oneOf(req.body?.role ?? 'secretary', USER_ROLES, 'Role') as UserRole;
    const message = optionalString(req.body?.message, 'Message', 1000);

    const existingUser = db.prepare('SELECT parish_id FROM users WHERE email = ?').get(email) as any;
    if (existingUser) {
      throw conflict(
        existingUser.parish_id === req.user!.parishId
          ? 'This person already has an account at your parish.'
          : 'This email address already has an account with another parish.'
      );
    }
    const pending = db
      .prepare(
        `SELECT id FROM invitations WHERE invited_email = ? AND kind = 'staff' AND status = 'pending' AND inviting_parish_id = ? AND expires_at > ?`
      )
      .get(email, req.user!.parishId, new Date().toISOString());
    if (pending) throw conflict('This person already has an open invitation. Revoke it first to send a new one.');

    const id = uuidv4();
    const token = crypto.randomBytes(32).toString('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + STAFF_INVITE_DAYS * 86_400_000).toISOString();
    db.prepare(
      `INSERT INTO invitations (id, inviting_user_id, inviting_parish_id, invited_email, token, status, message, kind, role, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?, 'staff', ?, ?, ?)`
    ).run(id, req.user!.id, req.user!.parishId, email, token, message, role, now.toISOString(), expiresAt);
    logAudit(req.user, 'invitation', id, 'invite', null, { kind: 'staff', email, role });

    res.status(201).json({ id, token, invitedEmail: email, role, expiresAt, registrationLink: `/register?invitation=${token}` });
  })
);

router.post('/invitations/:id/revoke', adminOnly, (req: AuthRequest, res: Response) => {
  const inv = db
    .prepare(`SELECT * FROM invitations WHERE id = ? AND inviting_parish_id = ? AND kind = 'staff'`)
    .get(req.params.id, req.user!.parishId) as any;
  if (!inv) throw notFound('Invitation');
  if (inv.status !== 'pending') throw conflict('This invitation has already been used or has expired.');
  // The status CHECK allows pending/accepted/expired; a revoked link is simply expired now.
  db.prepare(`UPDATE invitations SET status = 'expired', expires_at = ? WHERE id = ?`).run(new Date().toISOString(), inv.id);
  logAudit(req.user, 'invitation', inv.id, 'revoke', { status: 'pending' }, { status: 'revoked' });
  res.json({ success: true });
});

// ---------------------------------------------------------------------------- roles and access
router.put('/:id/role', adminOnly, (req: AuthRequest, res: Response) => {
  const target = ownUser(req.user!.parishId, req.params.id);
  const role = oneOf(req.body?.role, USER_ROLES, 'Role');
  if (target.role === role) return res.json(mapUser(target));
  if (target.role === 'admin' && target.is_active && activeAdminCount(req.user!.parishId) <= 1) {
    throw conflict('Your parish needs at least one administrator. Make someone else an administrator first.');
  }
  db.prepare('UPDATE users SET role = ?, updated_at = ? WHERE id = ?').run(role, new Date().toISOString(), target.id);
  logAudit(req.user, 'user', target.id, 'update', { role: target.role }, { role });
  res.json(mapUser(db.prepare('SELECT * FROM users WHERE id = ?').get(target.id)));
});

router.post('/:id/deactivate', adminOnly, (req: AuthRequest, res: Response) => {
  const target = ownUser(req.user!.parishId, req.params.id);
  if (target.id === req.user!.id) throw badRequest('You cannot deactivate your own account.');
  if (!target.is_active) return res.json(mapUser(target));
  if (target.role === 'admin' && activeAdminCount(req.user!.parishId) <= 1) {
    throw conflict('Your parish needs at least one active administrator.');
  }
  db.prepare('UPDATE users SET is_active = 0, updated_at = ? WHERE id = ?').run(new Date().toISOString(), target.id);
  logAudit(req.user, 'user', target.id, 'deactivate', { isActive: true }, { isActive: false });
  res.json(mapUser(db.prepare('SELECT * FROM users WHERE id = ?').get(target.id)));
});

router.post('/:id/reactivate', adminOnly, (req: AuthRequest, res: Response) => {
  const target = ownUser(req.user!.parishId, req.params.id);
  if (target.is_active) return res.json(mapUser(target));
  db.prepare('UPDATE users SET is_active = 1, updated_at = ? WHERE id = ?').run(new Date().toISOString(), target.id);
  logAudit(req.user, 'user', target.id, 'reactivate', { isActive: false }, { isActive: true });
  res.json(mapUser(db.prepare('SELECT * FROM users WHERE id = ?').get(target.id)));
});

// A one-time link the administrator gives to a staff member who forgot their password
router.post('/:id/password-reset', adminOnly, (req: AuthRequest, res: Response) => {
  const target = ownUser(req.user!.parishId, req.params.id);
  if (!target.is_active) throw conflict('Turn this person\'s access back on before making a reset link.');
  const link = createPasswordReset(target, req.user!.id);
  logAudit(req.user, 'user', target.id, 'update', null, { field: 'password_reset_link' });
  res.status(201).json({ resetLink: link.resetLink, expiresAt: link.expiresAt, email: target.email });
});

export default router;
