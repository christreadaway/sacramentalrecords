import { Router, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import bcrypt from 'bcryptjs';
import db from '../db/index.js';
import { AuthRequest, authRequired, generateToken, extractDomain } from '../middleware/auth.js';

const router = Router();

// Register a new user + parish
router.post('/register', async (req: AuthRequest, res: Response) => {
  try {
    const {
      email, password, firstName, lastName,
      parishName, diocese, address, city, state, zipCode, phone,
      invitationToken,
    } = req.body;

    if (!email || !password || !firstName || !lastName) {
      return res.status(400).json({ error: 'Email, password, first name, and last name are required' });
    }

    const domain = extractDomain(email);
    if (!domain) {
      return res.status(400).json({ error: 'Invalid email address' });
    }

    // Check if user already exists
    const existingUser = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
    if (existingUser) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const userId = uuidv4();
    const now = new Date().toISOString();
    let parishId: string;

    // Check if this domain already has a parish
    const existingDomain = db.prepare(`
      SELECT pd.parish_id, p.name FROM parish_domains pd
      JOIN parishes p ON pd.parish_id = p.id
      WHERE pd.domain = ?
    `).get(domain) as any;

    if (existingDomain) {
      // Join existing parish
      parishId = existingDomain.parish_id;
    } else if (invitationToken) {
      // Accepting an invitation
      const invitation = db.prepare(`
        SELECT * FROM invitations WHERE token = ? AND status = 'pending' AND expires_at > datetime('now')
      `).get(invitationToken) as any;

      if (!invitation) {
        return res.status(400).json({ error: 'Invalid or expired invitation' });
      }

      if (!parishName) {
        return res.status(400).json({ error: 'Parish name is required' });
      }

      // Create new parish
      parishId = uuidv4();
      db.prepare(`
        INSERT INTO parishes (id, name, diocese, address, city, state, zip_code, phone, email, domain, is_on_platform, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `).run(parishId, parishName, diocese || '', address || '', city || '', state || '', zipCode || '', phone || null, email.toLowerCase(), domain, now, now);

      // Register the domain
      db.prepare(`
        INSERT INTO parish_domains (id, parish_id, domain, created_at) VALUES (?, ?, ?, ?)
      `).run(uuidv4(), parishId, domain, now);

      // Mark invitation as accepted
      db.prepare(`UPDATE invitations SET status = 'accepted' WHERE id = ?`).run(invitation.id);

    } else {
      // New parish registration
      if (!parishName) {
        return res.status(400).json({ error: 'Parish name is required for new registrations' });
      }

      parishId = uuidv4();
      db.prepare(`
        INSERT INTO parishes (id, name, diocese, address, city, state, zip_code, phone, email, domain, is_on_platform, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `).run(parishId, parishName, diocese || '', address || '', city || '', state || '', zipCode || '', phone || null, email.toLowerCase(), domain, now, now);

      // Register the domain
      db.prepare(`
        INSERT INTO parish_domains (id, parish_id, domain, created_at) VALUES (?, ?, ?, ?)
      `).run(uuidv4(), parishId, domain, now);
    }

    // Create user
    db.prepare(`
      INSERT INTO users (id, email, password_hash, first_name, last_name, role, parish_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'secretary', ?, ?, ?)
    `).run(userId, email.toLowerCase(), passwordHash, firstName, lastName, parishId, now, now);

    const parish = db.prepare('SELECT * FROM parishes WHERE id = ?').get(parishId) as any;

    const user = {
      id: userId,
      email: email.toLowerCase(),
      firstName,
      lastName,
      role: 'secretary',
      parishId,
      parishName: parish.name,
    };

    const token = generateToken(user);

    res.status(201).json({
      token,
      user,
      parish: {
        id: parish.id,
        name: parish.name,
        diocese: parish.diocese,
        domain,
      },
    });
  } catch (error: any) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Registration failed' });
  }
});

// Login
router.post('/login', async (req: AuthRequest, res: Response) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = db.prepare(`
      SELECT u.*, p.name as parish_name, p.domain as parish_domain
      FROM users u
      LEFT JOIN parishes p ON u.parish_id = p.id
      WHERE u.email = ? AND u.is_active = 1
    `).get(email.toLowerCase()) as any;

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const validPassword = await bcrypt.compare(password, user.password_hash);
    if (!validPassword) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const authUser = {
      id: user.id,
      email: user.email,
      firstName: user.first_name,
      lastName: user.last_name,
      role: user.role,
      parishId: user.parish_id,
      parishName: user.parish_name,
    };

    const token = generateToken(authUser);

    res.json({
      token,
      user: authUser,
      parish: {
        id: user.parish_id,
        name: user.parish_name,
        domain: user.parish_domain,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

// Get current user
router.get('/me', authRequired, (req: AuthRequest, res: Response) => {
  const parish = db.prepare('SELECT * FROM parishes WHERE id = ?').get(req.user!.parishId) as any;

  res.json({
    user: req.user,
    parish: parish ? {
      id: parish.id,
      name: parish.name,
      diocese: parish.diocese,
      domain: parish.domain,
      city: parish.city,
      state: parish.state,
    } : null,
  });
});

// Check if a domain is already claimed
router.get('/check-domain/:domain', (req: AuthRequest, res: Response) => {
  const { domain } = req.params;
  const existing = db.prepare(`
    SELECT pd.domain, p.name as parish_name, p.city, p.state
    FROM parish_domains pd
    JOIN parishes p ON pd.parish_id = p.id
    WHERE pd.domain = ?
  `).get(domain.toLowerCase()) as any;

  res.json({
    claimed: !!existing,
    parishName: existing?.parish_name,
    city: existing?.city,
    state: existing?.state,
  });
});

// Validate invitation token
router.get('/invitation/:token', (req: AuthRequest, res: Response) => {
  const { token } = req.params;
  const invitation = db.prepare(`
    SELECT i.*, p.name as inviting_parish_name
    FROM invitations i
    JOIN parishes p ON i.inviting_parish_id = p.id
    WHERE i.token = ? AND i.status = 'pending' AND i.expires_at > datetime('now')
  `).get(token) as any;

  if (!invitation) {
    return res.status(404).json({ error: 'Invalid or expired invitation' });
  }

  res.json({
    invitingParishName: invitation.inviting_parish_name,
    invitedParishName: invitation.invited_parish_name,
    invitedParishCity: invitation.invited_parish_city,
    invitedEmail: invitation.invited_email,
    message: invitation.message,
  });
});

export default router;
