import { Router, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import crypto from 'crypto';
import db from '../db/index.js';
import { AuthRequest, authRequired } from '../middleware/auth.js';

const router = Router();

// All routes require authentication
router.use(authRequired);

// Get record requests (incoming + outgoing for current parish)
router.get('/', (req: AuthRequest, res: Response) => {
  try {
    const { direction, status, page = '1', limit = '25' } = req.query;
    const offset = (parseInt(page as string) - 1) * parseInt(limit as string);
    const parishId = req.user!.parishId;

    let query = `
      SELECT rr.*,
        rp.name as requesting_parish_name, rp.city as requesting_parish_city, rp.state as requesting_parish_state,
        tp.name as target_parish_full_name, tp.city as target_parish_full_city,
        ru.first_name as requester_first_name, ru.last_name as requester_last_name,
        fu.first_name as fulfiller_first_name, fu.last_name as fulfiller_last_name
      FROM record_requests rr
      LEFT JOIN parishes rp ON rr.requesting_parish_id = rp.id
      LEFT JOIN parishes tp ON rr.target_parish_id = tp.id
      LEFT JOIN users ru ON rr.requesting_user_id = ru.id
      LEFT JOIN users fu ON rr.fulfilled_by_user_id = fu.id
      WHERE 1=1
    `;
    let countQuery = `SELECT COUNT(*) as total FROM record_requests rr WHERE 1=1`;
    const params: any[] = [];

    if (direction === 'outgoing') {
      query += ` AND rr.requesting_parish_id = ?`;
      countQuery += ` AND rr.requesting_parish_id = ?`;
      params.push(parishId);
    } else if (direction === 'incoming') {
      query += ` AND rr.target_parish_id = ?`;
      countQuery += ` AND rr.target_parish_id = ?`;
      params.push(parishId);
    } else {
      query += ` AND (rr.requesting_parish_id = ? OR rr.target_parish_id = ?)`;
      countQuery += ` AND (rr.requesting_parish_id = ? OR rr.target_parish_id = ?)`;
      params.push(parishId, parishId);
    }

    if (status) {
      query += ` AND rr.status = ?`;
      countQuery += ` AND rr.status = ?`;
      params.push(status);
    }

    query += ` ORDER BY rr.created_at DESC LIMIT ? OFFSET ?`;

    const countResult = db.prepare(countQuery).get(...params) as { total: number };
    const requests = db.prepare(query).all(...params, parseInt(limit as string), offset);

    res.json({
      data: requests.map(mapRequestFromDb),
      total: countResult.total,
      page: parseInt(page as string),
      limit: parseInt(limit as string),
    });
  } catch (error) {
    console.error('Error fetching record requests:', error);
    res.status(500).json({ error: 'Failed to fetch record requests' });
  }
});

// Get single record request
router.get('/:id', (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const parishId = req.user!.parishId;

    const request = db.prepare(`
      SELECT rr.*,
        rp.name as requesting_parish_name, rp.city as requesting_parish_city, rp.state as requesting_parish_state,
        rp.email as requesting_parish_email,
        tp.name as target_parish_full_name, tp.city as target_parish_full_city,
        ru.first_name as requester_first_name, ru.last_name as requester_last_name, ru.email as requester_email,
        fu.first_name as fulfiller_first_name, fu.last_name as fulfiller_last_name
      FROM record_requests rr
      LEFT JOIN parishes rp ON rr.requesting_parish_id = rp.id
      LEFT JOIN parishes tp ON rr.target_parish_id = tp.id
      LEFT JOIN users ru ON rr.requesting_user_id = ru.id
      LEFT JOIN users fu ON rr.fulfilled_by_user_id = fu.id
      WHERE rr.id = ? AND (rr.requesting_parish_id = ? OR rr.target_parish_id = ?)
    `).get(id, parishId, parishId);

    if (!request) {
      return res.status(404).json({ error: 'Record request not found' });
    }

    res.json(mapRequestFromDb(request));
  } catch (error) {
    console.error('Error fetching record request:', error);
    res.status(500).json({ error: 'Failed to fetch record request' });
  }
});

// Create a new record request
router.post('/', (req: AuthRequest, res: Response) => {
  try {
    const {
      targetParishId, targetParishName, targetParishCity, targetParishState,
      personFirstName, personLastName, personDob,
      sacramentType, requestNotes,
    } = req.body;

    if (!personFirstName || !personLastName || !sacramentType) {
      return res.status(400).json({ error: 'Person name and sacrament type are required' });
    }

    if (!targetParishId && !targetParishName) {
      return res.status(400).json({ error: 'Target parish must be specified' });
    }

    const id = uuidv4();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO record_requests (
        id, requesting_user_id, requesting_parish_id,
        target_parish_id, target_parish_name, target_parish_city, target_parish_state,
        person_first_name, person_last_name, person_dob,
        sacrament_type, request_notes, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
    `).run(
      id,
      req.user!.id,
      req.user!.parishId,
      targetParishId || null,
      targetParishName || null,
      targetParishCity || null,
      targetParishState || null,
      personFirstName,
      personLastName,
      personDob || null,
      sacramentType,
      requestNotes || null,
      now,
      now
    );

    const created = db.prepare(`
      SELECT rr.*,
        rp.name as requesting_parish_name, rp.city as requesting_parish_city, rp.state as requesting_parish_state,
        tp.name as target_parish_full_name
      FROM record_requests rr
      LEFT JOIN parishes rp ON rr.requesting_parish_id = rp.id
      LEFT JOIN parishes tp ON rr.target_parish_id = tp.id
      WHERE rr.id = ?
    `).get(id);

    res.status(201).json(mapRequestFromDb(created));
  } catch (error) {
    console.error('Error creating record request:', error);
    res.status(500).json({ error: 'Failed to create record request' });
  }
});

// Fulfill a record request (target parish provides the record)
router.post('/:id/fulfill', (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { responseNotes, responseData } = req.body;
    const parishId = req.user!.parishId;
    const now = new Date().toISOString();

    const existing = db.prepare(`
      SELECT * FROM record_requests WHERE id = ? AND target_parish_id = ? AND status = 'pending'
    `).get(id, parishId) as any;

    if (!existing) {
      return res.status(404).json({ error: 'Pending record request not found for your parish' });
    }

    db.prepare(`
      UPDATE record_requests
      SET status = 'fulfilled', response_notes = ?, response_data = ?,
          fulfilled_by_user_id = ?, updated_at = ?
      WHERE id = ?
    `).run(
      responseNotes || null,
      responseData ? JSON.stringify(responseData) : null,
      req.user!.id,
      now,
      id
    );

    const updated = db.prepare('SELECT * FROM record_requests WHERE id = ?').get(id);
    res.json(mapRequestFromDb(updated));
  } catch (error) {
    console.error('Error fulfilling record request:', error);
    res.status(500).json({ error: 'Failed to fulfill record request' });
  }
});

// Deny a record request
router.post('/:id/deny', (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { responseNotes } = req.body;
    const parishId = req.user!.parishId;
    const now = new Date().toISOString();

    const existing = db.prepare(`
      SELECT * FROM record_requests WHERE id = ? AND target_parish_id = ? AND status = 'pending'
    `).get(id, parishId) as any;

    if (!existing) {
      return res.status(404).json({ error: 'Pending record request not found for your parish' });
    }

    db.prepare(`
      UPDATE record_requests SET status = 'denied', response_notes = ?, updated_at = ? WHERE id = ?
    `).run(responseNotes || null, now, id);

    const updated = db.prepare('SELECT * FROM record_requests WHERE id = ?').get(id);
    res.json(mapRequestFromDb(updated));
  } catch (error) {
    console.error('Error denying record request:', error);
    res.status(500).json({ error: 'Failed to deny record request' });
  }
});

// Cancel a record request (requester cancels)
router.post('/:id/cancel', (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const parishId = req.user!.parishId;
    const now = new Date().toISOString();

    const existing = db.prepare(`
      SELECT * FROM record_requests WHERE id = ? AND requesting_parish_id = ? AND status = 'pending'
    `).get(id, parishId) as any;

    if (!existing) {
      return res.status(404).json({ error: 'Pending record request not found' });
    }

    db.prepare(`
      UPDATE record_requests SET status = 'cancelled', updated_at = ? WHERE id = ?
    `).run(now, id);

    const updated = db.prepare('SELECT * FROM record_requests WHERE id = ?').get(id);
    res.json(mapRequestFromDb(updated));
  } catch (error) {
    console.error('Error cancelling record request:', error);
    res.status(500).json({ error: 'Failed to cancel record request' });
  }
});

// Invite a parish to join the platform
router.post('/invite', (req: AuthRequest, res: Response) => {
  try {
    const { email, parishName, parishCity, parishState, message } = req.body;

    if (!email) {
      return res.status(400).json({ error: 'Email address is required' });
    }

    const id = uuidv4();
    const token = crypto.randomBytes(32).toString('hex');
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(); // 30 days

    // Check if already invited
    const existingInvite = db.prepare(`
      SELECT id FROM invitations WHERE invited_email = ? AND status = 'pending' AND expires_at > datetime('now')
    `).get(email.toLowerCase()) as any;

    if (existingInvite) {
      return res.status(409).json({ error: 'An invitation has already been sent to this email' });
    }

    // Check if already on platform
    const domain = email.split('@')[1]?.toLowerCase();
    const existingDomain = db.prepare('SELECT id FROM parish_domains WHERE domain = ?').get(domain);
    if (existingDomain) {
      return res.status(409).json({ error: 'This parish domain is already registered on the platform' });
    }

    db.prepare(`
      INSERT INTO invitations (id, inviting_user_id, inviting_parish_id, invited_email,
        invited_parish_name, invited_parish_city, invited_parish_state,
        token, status, message, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
    `).run(
      id,
      req.user!.id,
      req.user!.parishId,
      email.toLowerCase(),
      parishName || null,
      parishCity || null,
      parishState || null,
      token,
      message || null,
      now,
      expiresAt
    );

    res.status(201).json({
      id,
      token,
      invitedEmail: email.toLowerCase(),
      invitedParishName: parishName,
      expiresAt,
      // In production, this would trigger an email. For now, return the registration link.
      registrationLink: `/register?invitation=${token}`,
    });
  } catch (error) {
    console.error('Error creating invitation:', error);
    res.status(500).json({ error: 'Failed to create invitation' });
  }
});

// Get pending invitations sent by current parish
router.get('/invitations/sent', (req: AuthRequest, res: Response) => {
  try {
    const invitations = db.prepare(`
      SELECT i.*, u.first_name || ' ' || u.last_name as inviter_name
      FROM invitations i
      JOIN users u ON i.inviting_user_id = u.id
      WHERE i.inviting_parish_id = ?
      ORDER BY i.created_at DESC
    `).all(req.user!.parishId);

    res.json(invitations.map((inv: any) => ({
      id: inv.id,
      inviterName: inv.inviter_name,
      invitedEmail: inv.invited_email,
      invitedParishName: inv.invited_parish_name,
      invitedParishCity: inv.invited_parish_city,
      invitedParishState: inv.invited_parish_state,
      status: inv.status,
      message: inv.message,
      token: inv.token,
      registrationLink: `/register?invitation=${inv.token}`,
      createdAt: inv.created_at,
      expiresAt: inv.expires_at,
    })));
  } catch (error) {
    console.error('Error fetching invitations:', error);
    res.status(500).json({ error: 'Failed to fetch invitations' });
  }
});

// Get pending request counts for dashboard
router.get('/counts', (req: AuthRequest, res: Response) => {
  try {
    const parishId = req.user!.parishId;

    const outgoing = db.prepare(`
      SELECT COUNT(*) as count FROM record_requests
      WHERE requesting_parish_id = ? AND status = 'pending'
    `).get(parishId) as { count: number };

    const incoming = db.prepare(`
      SELECT COUNT(*) as count FROM record_requests
      WHERE target_parish_id = ? AND status = 'pending'
    `).get(parishId) as { count: number };

    const fulfilled = db.prepare(`
      SELECT COUNT(*) as count FROM record_requests
      WHERE requesting_parish_id = ? AND status = 'fulfilled'
    `).get(parishId) as { count: number };

    res.json({
      outgoingPending: outgoing.count,
      incomingPending: incoming.count,
      newlyFulfilled: fulfilled.count,
    });
  } catch (error) {
    console.error('Error fetching request counts:', error);
    res.status(500).json({ error: 'Failed to fetch counts' });
  }
});

function mapRequestFromDb(row: any) {
  return {
    id: row.id,
    requestingUserId: row.requesting_user_id,
    requestingParishId: row.requesting_parish_id,
    requestingParishName: row.requesting_parish_name,
    requestingParishCity: row.requesting_parish_city,
    requestingParishState: row.requesting_parish_state,
    requestingParishEmail: row.requesting_parish_email,
    requesterName: row.requester_first_name && row.requester_last_name
      ? `${row.requester_first_name} ${row.requester_last_name}` : undefined,
    requesterEmail: row.requester_email,
    targetParishId: row.target_parish_id,
    targetParishName: row.target_parish_name || row.target_parish_full_name,
    targetParishCity: row.target_parish_city || row.target_parish_full_city,
    targetParishState: row.target_parish_state,
    personFirstName: row.person_first_name,
    personLastName: row.person_last_name,
    personDob: row.person_dob,
    sacramentType: row.sacrament_type,
    requestNotes: row.request_notes,
    status: row.status,
    responseNotes: row.response_notes,
    responseData: row.response_data ? (typeof row.response_data === 'string' ? JSON.parse(row.response_data) : row.response_data) : null,
    fulfilledByUserId: row.fulfilled_by_user_id,
    fulfillerName: row.fulfiller_first_name && row.fulfiller_last_name
      ? `${row.fulfiller_first_name} ${row.fulfiller_last_name}` : undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export default router;
