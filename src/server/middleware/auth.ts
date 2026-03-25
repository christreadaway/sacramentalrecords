import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import db from '../db/index.js';

const JWT_SECRET = process.env.JWT_SECRET || 'srms-secret-change-in-production';

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  parishId: string;
  parishName?: string;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

export function generateToken(user: AuthUser): string {
  return jwt.sign(
    { id: user.id, email: user.email, parishId: user.parishId, role: user.role },
    JWT_SECRET,
    { expiresIn: '24h' }
  );
}

export function authRequired(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const token = authHeader.substring(7);
  try {
    const payload = jwt.verify(token, JWT_SECRET) as any;

    const user = db.prepare(`
      SELECT u.*, p.name as parish_name
      FROM users u
      LEFT JOIN parishes p ON u.parish_id = p.id
      WHERE u.id = ? AND u.is_active = 1
    `).get(payload.id) as any;

    if (!user) {
      return res.status(401).json({ error: 'User not found or inactive' });
    }

    req.user = {
      id: user.id,
      email: user.email,
      firstName: user.first_name,
      lastName: user.last_name,
      role: user.role,
      parishId: user.parish_id,
      parishName: user.parish_name,
    };

    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// Optional auth - sets user if token present, but doesn't require it
export function authOptional(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }

  const token = authHeader.substring(7);
  try {
    const payload = jwt.verify(token, JWT_SECRET) as any;
    const user = db.prepare(`
      SELECT u.*, p.name as parish_name
      FROM users u
      LEFT JOIN parishes p ON u.parish_id = p.id
      WHERE u.id = ? AND u.is_active = 1
    `).get(payload.id) as any;

    if (user) {
      req.user = {
        id: user.id,
        email: user.email,
        firstName: user.first_name,
        lastName: user.last_name,
        role: user.role,
        parishId: user.parish_id,
        parishName: user.parish_name,
      };
    }
  } catch {
    // Token invalid, continue without auth
  }

  next();
}

export function extractDomain(email: string): string {
  return email.split('@')[1]?.toLowerCase() || '';
}
