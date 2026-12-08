// Sign-in, registration, and invitations.
//
// Security model:
//   - The first person to register a parish becomes its administrator.
//   - Nobody can join an existing parish on their own. An administrator sends a staff
//     invitation link, and the registering email must match the invited address.
//   - Free email domains (gmail.com etc.) never identify or claim a parish.
//   - Sign-in and registration are rate limited; failed sign-ins are audited.
import { Router, Response } from 'express';
import { randomUUID as uuidv4 } from 'crypto';
import bcrypt from 'bcryptjs';
import db from '../db/index.js';
import {
  AuthRequest,
  authRequired,
  extractDomain,
  generateToken,
  isPublicEmailDomain,
} from '../middleware/auth.js';
import { rateLimit } from '../middleware/rate-limit.js';
import { asyncHandler, badRequest, conflict, notFound, optionalString, requiredString } from '../lib/http.js';
import { logAudit } from '../lib/registers.js';
import { logger } from '../lib/logger.js';
import { findPasswordReset } from '../lib/password-reset.js';

const router = Router();

export const MIN_PASSWORD_LENGTH = 10;
const BCRYPT_ROUNDS = 12;
// Compared against when the email is unknown, so a wrong email takes as long as a wrong password
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password-placeholder', BCRYPT_ROUNDS);

const loginLimiter = rateLimit({
  name: 'login',
  windowMs: 15 * 60_000,
  max: 10,
  key: (req) => String(req.body?.email || '').toLowerCase(),
  message: 'Too many sign-in attempts. Please wait 15 minutes and try again.',
});
const registerLimiter = rateLimit({ name: 'register', windowMs: 60 * 60_000, max: 10 });
const lookupLimiter = rateLimit({ name: 'auth-lookup', windowMs: 60_000, max: 30 });

function validatePassword(password: unknown): string {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw badRequest(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long`);
  }
  if (password.length > 200) throw badRequest('Password is too long');
  return password;
}

function requireEmail(value: unknown): string {
  const email = requiredString(value, 'Email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw badRequest('Please enter a valid email address');
  return email;
}

function parishSummary(parishId: string) {
  const parish = db.prepare('SELECT * FROM parishes WHERE id = ?').get(parishId) as any;
  return parish
    ? { id: parish.id, name: parish.name, diocese: parish.diocese, domain: parish.domain, city: parish.city, state: parish.state }
    : null;
}

function sessionPayload(userRow: any) {
  const user = {
    id: userRow.id,
    email: userRow.email,
    firstName: userRow.first_name,
    lastName: userRow.last_name,
    role: userRow.role,
    parishId: userRow.parish_id,
    parishName: (db.prepare('SELECT name FROM parishes WHERE id = ?').get(userRow.parish_id) as any)?.name,
  };
  return { token: generateToken(user), user, parish: parishSummary(userRow.parish_id) };
}

function findPendingInvitation(token: string): any {
  const invitation = db
    .prepare(
      `SELECT i.*, p.name AS inviting_parish_name
       FROM invitations i JOIN parishes p ON i.inviting_parish_id = p.id
       WHERE i.token = ? AND i.status = 'pending' AND i.kind IN ('parish', 'staff')`
    )
    .get(token) as any;
  if (!invitation) return null;
  if (new Date(invitation.expires_at).getTime() <= Date.now()) return null;
  return invitation;
}

function claimedDomain(domain: string): any {
  return db
    .prepare(
      `SELECT pd.parish_id, p.name, p.city, p.state FROM parish_domains pd
       JOIN parishes p ON pd.parish_id = p.id WHERE pd.domain = ?`
    )
    .get(domain);
}

// ---------------------------------------------------------------------------- register
router.post(
  '/register',
  registerLimiter,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const body = req.body || {};
    const email = requireEmail(body.email);
    const password = validatePassword(body.password);
    const firstName = requiredString(body.firstName, 'First name', 100);
    const lastName = requiredString(body.lastName, 'Last name', 100);
    const invitationToken = optionalString(body.invitationToken, 'Invitation', 200);

    if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
      throw conflict('An account with this email already exists. Try signing in instead.');
    }

    const domain = extractDomain(email);
    const publicDomain = isPublicEmailDomain(domain);
    const invitation = invitationToken ? findPendingInvitation(invitationToken) : null;
    if (invitationToken && !invitation) {
      throw badRequest('This invitation link is invalid, has already been used, or has expired. Ask for a new one.');
    }
    if (invitation && invitation.invited_email.toLowerCase() !== email) {
      throw badRequest(`This invitation was sent to ${invitation.invited_email}. Register with that email address.`);
    }

    // Staff invitation: join the inviting parish with the invited role
    const joiningParishId: string | null = invitation?.kind === 'staff' ? invitation.inviting_parish_id : null;

    let parishFields: Record<string, string | null> | null = null;
    if (!joiningParishId) {
      if (!publicDomain) {
        const claimed = claimedDomain(domain);
        if (claimed) {
          throw conflict(
            `${claimed.name} is already using this app with @${domain} email addresses. ` +
              `Ask your parish administrator to send you an invitation link.`
          );
        }
      }
      parishFields = {
        name: requiredString(body.parishName ?? invitation?.invited_parish_name, 'Parish name', 200),
        diocese: optionalString(body.diocese, 'Diocese', 200) ?? '',
        address: optionalString(body.address, 'Address', 300) ?? '',
        city: optionalString(body.city ?? invitation?.invited_parish_city, 'City', 100) ?? '',
        state: optionalString(body.state ?? invitation?.invited_parish_state, 'State', 50) ?? '',
        zip: optionalString(body.zipCode, 'ZIP code', 20) ?? '',
        phone: optionalString(body.phone, 'Phone', 50),
      };
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const userId = uuidv4();
    const now = new Date().toISOString();

    const userRow = db.transaction(() => {
      let parishId: string;
      let role: string;
      if (joiningParishId) {
        parishId = joiningParishId;
        role = ['secretary', 'pastor', 'admin'].includes(invitation.role) ? invitation.role : 'secretary';
      } else {
        parishId = uuidv4();
        role = 'admin'; // the person who registers a parish administers it
        db.prepare(
          `INSERT INTO parishes (id, name, diocese, address, city, state, zip_code, phone, email, domain, is_on_platform, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
        ).run(
          parishId, parishFields!.name, parishFields!.diocese, parishFields!.address, parishFields!.city,
          parishFields!.state, parishFields!.zip, parishFields!.phone, email, publicDomain ? null : domain, now, now
        );
        if (!publicDomain) {
          db.prepare(`INSERT INTO parish_domains (id, parish_id, domain, created_at) VALUES (?, ?, ?, ?)`).run(uuidv4(), parishId, domain, now);
        }
      }
      db.prepare(
        `INSERT INTO users (id, email, password_hash, first_name, last_name, role, parish_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(userId, email, passwordHash, firstName, lastName, role, parishId, now, now);
      if (invitation) {
        db.prepare(`UPDATE invitations SET status = 'accepted' WHERE id = ?`).run(invitation.id);
      }
      logAudit({ id: userId, parishId }, 'user', userId, 'create', null, { role, via: invitation ? `${invitation.kind}_invitation` : 'registration' });
      return db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    })();

    logger.info('user registered', { reqId: req.requestId, userId, viaInvitation: invitation?.kind ?? null });
    res.status(201).json(sessionPayload(userRow));
  })
);

// ---------------------------------------------------------------------------- login
router.post(
  '/login',
  loginLimiter,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!email || !password) throw badRequest('Email and password are required');

    const user = db.prepare(`SELECT * FROM users WHERE email = ?`).get(email) as any;
    const valid = await bcrypt.compare(password, user?.password_hash || DUMMY_HASH);

    if (!user || !valid || !user.is_active || !user.parish_id) {
      if (user) logAudit({ id: user.id, parishId: user.parish_id }, 'user', user.id, 'login_failed', null, { reason: !valid ? 'password' : 'inactive' });
      logger.warn('sign-in failed', { reqId: req.requestId, knownUser: !!user });
      return res.status(401).json({
        error: user && valid && !user.is_active
          ? 'This account has been deactivated. Ask your parish administrator.'
          : 'Invalid email or password',
        requestId: req.requestId,
      });
    }

    logAudit({ id: user.id, parishId: user.parish_id }, 'user', user.id, 'login', null, null);
    res.json(sessionPayload(user));
  })
);

// ---------------------------------------------------------------------------- current user
router.get('/me', authRequired, (req: AuthRequest, res: Response) => {
  res.json({ user: req.user, parish: parishSummary(req.user!.parishId) });
});

router.post(
  '/change-password',
  authRequired,
  rateLimit({ name: 'change-password', windowMs: 15 * 60_000, max: 10 }),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const current = String(req.body?.currentPassword || '');
    const next = validatePassword(req.body?.newPassword);
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as any;
    if (!row || !(await bcrypt.compare(current, row.password_hash))) {
      throw badRequest('Your current password is not correct');
    }
    if (current === next) throw badRequest('Choose a new password that is different from the current one');
    const hash = await bcrypt.hash(next, BCRYPT_ROUNDS);
    db.prepare(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`).run(hash, new Date().toISOString(), req.user!.id);
    logAudit(req.user, 'user', req.user!.id, 'update', null, { field: 'password' });
    res.json({ success: true });
  })
);

// ---------------------------------------------------------------------------- lookups for the registration page
router.get('/check-domain/:domain', lookupLimiter, (req: AuthRequest, res: Response) => {
  const domain = String(req.params.domain || '').toLowerCase().slice(0, 253);
  if (isPublicEmailDomain(domain)) {
    return res.json({ claimed: false, publicDomain: true });
  }
  const existing = claimedDomain(domain);
  res.json({
    claimed: !!existing,
    publicDomain: false,
    parishName: existing?.name,
    city: existing?.city,
    state: existing?.state,
  });
});

router.get('/invitation/:token', lookupLimiter, (req: AuthRequest, res: Response) => {
  const invitation = findPendingInvitation(String(req.params.token || ''));
  if (!invitation) throw notFound('Invitation');
  res.json({
    kind: invitation.kind === 'staff' ? 'staff' : 'parish',
    invitingParishName: invitation.inviting_parish_name,
    invitedParishName: invitation.invited_parish_name,
    invitedParishCity: invitation.invited_parish_city,
    invitedParishState: invitation.invited_parish_state,
    invitedEmail: invitation.invited_email,
    role: invitation.role,
    message: invitation.message,
    expiresAt: invitation.expires_at,
  });
});

// ---------------------------------------------------------------------------- password reset links
// Links are made by a parish administrator (Settings, Staff) or with `npm run reset-password`.
router.get('/password-reset/:token', lookupLimiter, (req: AuthRequest, res: Response) => {
  const row = findPasswordReset(String(req.params.token || ''));
  if (!row) throw notFound('Password reset link');
  res.json({ email: row.email, firstName: row.first_name, expiresAt: row.expires_at });
});

router.post(
  '/password-reset',
  registerLimiter,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const row = findPasswordReset(String(req.body?.token || ''));
    if (!row) throw badRequest('This reset link is invalid, has already been used, or has expired. Ask your parish administrator for a new one.');
    const password = validatePassword(req.body?.newPassword);
    if (!row.is_active) throw badRequest('This account has been deactivated. Ask your parish administrator.');
    const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const now = new Date().toISOString();
    db.transaction(() => {
      db.prepare(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`).run(hash, now, row.id);
      db.prepare(`UPDATE invitations SET status = 'accepted' WHERE id = ?`).run(row.reset_id);
      logAudit({ id: row.id, parishId: row.parish_id }, 'user', row.id, 'update', null, { field: 'password', via: 'reset_link' });
    })();
    logger.info('password reset with link', { reqId: req.requestId, userId: row.id });
    res.json(sessionPayload(db.prepare('SELECT * FROM users WHERE id = ?').get(row.id)));
  })
);

export default router;
