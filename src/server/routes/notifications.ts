import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import db from '../db/index.js';

const router = Router();

// Get all notifications with filtering
router.get('/', (req: Request, res: Response) => {
  try {
    const { status, direction, page = '1', limit = '50' } = req.query;
    const offset = (parseInt(page as string) - 1) * parseInt(limit as string);

    // Get our parish
    const ourParish = db.prepare('SELECT * FROM parishes WHERE is_on_platform = 1 LIMIT 1').get() as any;

    let query = `
      SELECT n.*,
        p.first_name, p.last_name,
        sp.name as sending_parish_name,
        rp.name as receiving_parish_full_name
      FROM notifications n
      JOIN persons p ON n.person_id = p.id
      LEFT JOIN parishes sp ON n.sending_parish_id = sp.id
      LEFT JOIN parishes rp ON n.receiving_parish_id = rp.id
      WHERE 1=1
    `;
    let countQuery = `SELECT COUNT(*) as total FROM notifications n WHERE 1=1`;
    const params: any[] = [];

    if (status) {
      query += ` AND n.status = ?`;
      countQuery += ` AND n.status = ?`;
      params.push(status);
    }

    if (direction === 'outgoing' && ourParish) {
      query += ` AND n.sending_parish_id = ?`;
      countQuery += ` AND n.sending_parish_id = ?`;
      params.push(ourParish.id);
    } else if (direction === 'incoming' && ourParish) {
      query += ` AND n.receiving_parish_id = ?`;
      countQuery += ` AND n.receiving_parish_id = ?`;
      params.push(ourParish.id);
    }

    query += ` ORDER BY n.created_at DESC LIMIT ? OFFSET ?`;

    const countResult = db.prepare(countQuery).get(...params) as { total: number };
    const notifications = db.prepare(query).all(...params, parseInt(limit as string), offset);

    res.json({
      data: notifications.map(mapNotificationFromDb),
      total: countResult.total,
      page: parseInt(page as string),
      limit: parseInt(limit as string),
    });
  } catch (error) {
    console.error('Error fetching notifications:', error);
    res.status(500).json({ error: 'Failed to fetch notifications' });
  }
});

// Get pending notifications count
router.get('/pending-count', (req: Request, res: Response) => {
  try {
    const ourParish = db.prepare('SELECT * FROM parishes WHERE is_on_platform = 1 LIMIT 1').get() as any;

    const outgoing = ourParish
      ? db.prepare(`
          SELECT COUNT(*) as count FROM notifications
          WHERE sending_parish_id = ? AND status IN ('pending', 'sent')
        `).get(ourParish.id) as { count: number }
      : { count: 0 };

    const incoming = ourParish
      ? db.prepare(`
          SELECT COUNT(*) as count FROM notifications
          WHERE receiving_parish_id = ? AND status IN ('received')
        `).get(ourParish.id) as { count: number }
      : { count: 0 };

    res.json({
      outgoing: outgoing.count,
      incoming: incoming.count,
    });
  } catch (error) {
    console.error('Error fetching pending count:', error);
    res.status(500).json({ error: 'Failed to fetch pending count' });
  }
});

// Get single notification
router.get('/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const notification = db.prepare(`
      SELECT n.*,
        p.first_name, p.last_name, p.date_of_birth,
        p.baptism_date, p.baptism_church,
        sp.name as sending_parish_name, sp.address as sending_parish_address,
        sp.city as sending_parish_city, sp.state as sending_parish_state,
        rp.name as receiving_parish_full_name
      FROM notifications n
      JOIN persons p ON n.person_id = p.id
      LEFT JOIN parishes sp ON n.sending_parish_id = sp.id
      LEFT JOIN parishes rp ON n.receiving_parish_id = rp.id
      WHERE n.id = ?
    `).get(id);

    if (!notification) {
      return res.status(404).json({ error: 'Notification not found' });
    }

    res.json(mapNotificationFromDb(notification));
  } catch (error) {
    console.error('Error fetching notification:', error);
    res.status(500).json({ error: 'Failed to fetch notification' });
  }
});

// Mark notification as sent
router.post('/:id/send', (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const now = new Date().toISOString();

    const existing = db.prepare('SELECT * FROM notifications WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Notification not found' });
    }

    db.prepare(`
      UPDATE notifications SET status = 'sent', date_sent = ?, updated_at = ? WHERE id = ?
    `).run(now, now, id);

    logAudit('notification', id, 'update', existing, { status: 'sent', date_sent: now });

    const updated = db.prepare('SELECT * FROM notifications WHERE id = ?').get(id);
    res.json(mapNotificationFromDb(updated));
  } catch (error) {
    console.error('Error marking notification as sent:', error);
    res.status(500).json({ error: 'Failed to update notification' });
  }
});

// Mark notification as received
router.post('/:id/receive', (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const now = new Date().toISOString();

    const existing = db.prepare('SELECT * FROM notifications WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Notification not found' });
    }

    db.prepare(`
      UPDATE notifications SET status = 'received', date_received = ?, updated_at = ? WHERE id = ?
    `).run(now, now, id);

    logAudit('notification', id, 'update', existing, { status: 'received', date_received: now });

    const updated = db.prepare('SELECT * FROM notifications WHERE id = ?').get(id);
    res.json(mapNotificationFromDb(updated));
  } catch (error) {
    console.error('Error marking notification as received:', error);
    res.status(500).json({ error: 'Failed to update notification' });
  }
});

// Mark notification as recorded (sacrament added to baptismal record)
router.post('/:id/record', (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const now = new Date().toISOString();

    const existing = db.prepare('SELECT * FROM notifications WHERE id = ?').get(id) as any;
    if (!existing) {
      return res.status(404).json({ error: 'Notification not found' });
    }

    db.prepare(`
      UPDATE notifications SET status = 'recorded', date_recorded = ?, updated_at = ? WHERE id = ?
    `).run(now, now, id);

    // Add annotation to the person's record
    const eventDetails = JSON.parse(existing.event_details);
    const annotation = `Received notification: ${eventDetails.sacramentType} on ${eventDetails.date} at ${eventDetails.church}`;

    db.prepare(`
      UPDATE persons
      SET notes = COALESCE(notes || '\n', '') || ?, updated_at = ?
      WHERE id = ?
    `).run(`[${now}] ${annotation}`, now, existing.person_id);

    logAudit('notification', id, 'update', existing, { status: 'recorded', date_recorded: now });

    const updated = db.prepare('SELECT * FROM notifications WHERE id = ?').get(id);
    res.json(mapNotificationFromDb(updated));
  } catch (error) {
    console.error('Error recording notification:', error);
    res.status(500).json({ error: 'Failed to record notification' });
  }
});

// Create incoming notification manually (for paper notifications received)
router.post('/incoming', (req: Request, res: Response) => {
  try {
    const {
      personId,
      sendingParishName,
      sacramentType,
      eventDate,
      eventDetails,
      notes,
    } = req.body;

    const id = uuidv4();
    const now = new Date().toISOString();

    // Get our parish
    const ourParish = db.prepare('SELECT * FROM parishes WHERE is_on_platform = 1 LIMIT 1').get() as any;
    if (!ourParish) {
      return res.status(400).json({ error: 'No parish configured' });
    }

    db.prepare(`
      INSERT INTO notifications (
        id, sending_parish_id, receiving_parish_id, receiving_parish_name,
        person_id, sacramental_event_id, sacrament_type, event_date,
        event_details, status, method, date_received, notes,
        created_at, updated_at
      ) VALUES (?, NULL, ?, ?, ?, '', ?, ?, ?, 'received', 'paper', ?, ?, datetime('now'), datetime('now'))
    `).run(
      id,
      ourParish.id,
      sendingParishName,
      personId,
      sacramentType,
      eventDate,
      JSON.stringify(eventDetails),
      now,
      notes || null
    );

    const created = db.prepare('SELECT * FROM notifications WHERE id = ?').get(id);
    res.status(201).json(mapNotificationFromDb(created));
  } catch (error) {
    console.error('Error creating incoming notification:', error);
    res.status(500).json({ error: 'Failed to create notification' });
  }
});

// Helper functions
function mapNotificationFromDb(row: any) {
  return {
    id: row.id,
    sendingParishId: row.sending_parish_id,
    sendingParishName: row.sending_parish_name,
    receivingParishId: row.receiving_parish_id,
    receivingParishName: row.receiving_parish_name || row.receiving_parish_full_name,
    personId: row.person_id,
    personName: row.first_name && row.last_name ? `${row.first_name} ${row.last_name}` : undefined,
    personDob: row.date_of_birth,
    personBaptismDate: row.baptism_date,
    personBaptismChurch: row.baptism_church,
    sacramentalEventId: row.sacramental_event_id,
    sacramentType: row.sacrament_type,
    eventDate: row.event_date,
    eventDetails: typeof row.event_details === 'string' ? JSON.parse(row.event_details) : row.event_details,
    status: row.status,
    method: row.method,
    dateSent: row.date_sent,
    dateReceived: row.date_received,
    dateRecorded: row.date_recorded,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    // For letter generation
    sendingParishAddress: row.sending_parish_address,
    sendingParishCity: row.sending_parish_city,
    sendingParishState: row.sending_parish_state,
  };
}

function logAudit(entityType: string, entityId: string, action: string, previousValue: any, newValue: any) {
  const id = uuidv4();
  db.prepare(`
    INSERT INTO audit_logs (id, entity_type, entity_id, action, previous_value, new_value, created_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
  `).run(
    id,
    entityType,
    entityId,
    action,
    previousValue ? JSON.stringify(previousValue) : null,
    JSON.stringify(newValue)
  );
}

export default router;
