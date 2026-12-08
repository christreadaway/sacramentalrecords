// One-time password reset links.
//
// An administrator (or the person running the server, with `npm run reset-password`)
// creates a link for one staff member. The link works once and expires after 24 hours.
// Only a hash of the token is stored, so a copy of the database cannot be used to reset
// anyone's password.
import crypto from 'crypto';
import { randomUUID as uuidv4 } from 'crypto';
import db from '../db/index.js';

export const RESET_LINK_HOURS = 24;
export const RESET_KIND = 'password_reset';

export function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Create a reset link for a user. Any earlier unused link for that user stops working. */
export function createPasswordReset(user: { id: string; email: string; parish_id: string }, createdByUserId: string) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + RESET_LINK_HOURS * 3_600_000).toISOString();
  db.transaction(() => {
    db.prepare(
      `UPDATE invitations SET status = 'expired' WHERE kind = ? AND invited_email = ? AND status = 'pending'`
    ).run(RESET_KIND, user.email);
    db.prepare(
      `INSERT INTO invitations (id, inviting_user_id, inviting_parish_id, invited_email, token, status, kind, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
    ).run(uuidv4(), createdByUserId, user.parish_id, user.email, hashResetToken(token), RESET_KIND, now.toISOString(), expiresAt);
  })();
  return { token, resetLink: `/reset-password?token=${token}`, expiresAt };
}

/** The pending, unexpired reset row for a token, joined to its user; null if unusable. */
export function findPasswordReset(token: string): any {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const row = db
    .prepare(
      `SELECT i.id AS reset_id, i.expires_at, u.*
       FROM invitations i JOIN users u ON u.email = i.invited_email AND u.parish_id = i.inviting_parish_id
       WHERE i.token = ? AND i.kind = ? AND i.status = 'pending'`
    )
    .get(hashResetToken(token), RESET_KIND) as any;
  if (!row || new Date(row.expires_at).getTime() <= Date.now()) return null;
  return row;
}
