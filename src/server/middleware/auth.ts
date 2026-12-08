import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import db from '../db/index.js';
import { JWT_EXPIRES_IN, JWT_SECRET } from '../config.js';

export type UserRole = 'secretary' | 'admin' | 'pastor';

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  parishId: string;
  parishName?: string;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
  requestId?: string;
}

export function generateToken(user: Pick<AuthUser, 'id' | 'parishId' | 'role'>): string {
  // Only ids in the token: no names or emails, since tokens end up in browser storage.
  return jwt.sign({ id: user.id, parishId: user.parishId, role: user.role }, JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN,
  });
}

/** Load the user fresh from the database on every request so deactivation takes effect at once. */
function loadUser(userId: string): AuthUser | null {
  const user = db
    .prepare(
      `SELECT u.*, p.name AS parish_name
       FROM users u
       LEFT JOIN parishes p ON u.parish_id = p.id
       WHERE u.id = ? AND u.is_active = 1`
    )
    .get(userId) as any;
  if (!user || !user.parish_id) return null;
  return {
    id: user.id,
    email: user.email,
    firstName: user.first_name,
    lastName: user.last_name,
    role: user.role,
    parishId: user.parish_id,
    parishName: user.parish_name,
  };
}

export function authRequired(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Please sign in to continue', code: 'AUTH_REQUIRED', requestId: req.requestId });
  }

  let payload: any;
  try {
    payload = jwt.verify(authHeader.substring(7), JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Your session has expired. Please sign in again.', code: 'AUTH_EXPIRED', requestId: req.requestId });
  }

  const user = loadUser(payload.id);
  if (!user) {
    return res.status(401).json({ error: 'Your account is inactive or no longer exists', code: 'AUTH_INACTIVE', requestId: req.requestId });
  }
  req.user = user;
  next();
}

/** Allow only the listed roles. Use after authRequired. */
export function requireRole(...roles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Only a parish ${roles.join(' or ')} can do that`,
        code: 'FORBIDDEN',
        requestId: req.requestId,
      });
    }
    next();
  };
}

export function extractDomain(email: string): string {
  return email.split('@')[1]?.toLowerCase() || '';
}

// Free email providers are shared by millions of people, so they can never identify a parish.
const PUBLIC_EMAIL_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'ymail.com', 'hotmail.com', 'outlook.com', 'live.com',
  'msn.com', 'aol.com', 'icloud.com', 'me.com', 'mac.com', 'protonmail.com', 'proton.me', 'gmx.com',
  'mail.com', 'zoho.com', 'yandex.com', 'att.net', 'sbcglobal.net', 'comcast.net', 'verizon.net',
  'bellsouth.net', 'cox.net', 'charter.net', 'earthlink.net', 'fastmail.com', 'hey.com',
]);

export function isPublicEmailDomain(domain: string): boolean {
  return PUBLIC_EMAIL_DOMAINS.has(domain.toLowerCase());
}
