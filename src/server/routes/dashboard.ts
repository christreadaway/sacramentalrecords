import { Router, Request, Response } from 'express';
import db from '../db/index.js';

const router = Router();

// Get dashboard statistics
router.get('/stats', (req: Request, res: Response) => {
  try {
    // Get our parish
    const ourParish = db.prepare('SELECT * FROM parishes WHERE is_on_platform = 1 LIMIT 1').get() as any;

    // Total persons
    const totalPersons = db.prepare('SELECT COUNT(*) as count FROM persons').get() as { count: number };

    // Total events by type
    const eventCounts = db.prepare(`
      SELECT sacrament_type, COUNT(*) as count
      FROM sacramental_events
      GROUP BY sacrament_type
    `).all() as { sacrament_type: string; count: number }[];

    // Recent entries (last 30 days)
    const recentEntries = db.prepare(`
      SELECT se.*, p.first_name, p.last_name
      FROM sacramental_events se
      JOIN persons p ON se.person_id = p.id
      WHERE se.created_at >= datetime('now', '-30 days')
      ORDER BY se.created_at DESC
      LIMIT 10
    `).all();

    // Pending outgoing notifications
    const pendingOutgoing = ourParish
      ? db.prepare(`
          SELECT n.*, p.first_name, p.last_name
          FROM notifications n
          JOIN persons p ON n.person_id = p.id
          WHERE n.sending_parish_id = ? AND n.status IN ('pending', 'sent')
          ORDER BY n.created_at DESC
          LIMIT 10
        `).all(ourParish.id)
      : [];

    // Pending incoming notifications (received but not recorded)
    const pendingIncoming = ourParish
      ? db.prepare(`
          SELECT n.*, p.first_name, p.last_name
          FROM notifications n
          JOIN persons p ON n.person_id = p.id
          WHERE n.receiving_parish_id = ? AND n.status = 'received'
          ORDER BY n.created_at DESC
          LIMIT 10
        `).all(ourParish.id)
      : [];

    // Events this year by month
    const currentYear = new Date().getFullYear();
    const monthlyStats = db.prepare(`
      SELECT strftime('%m', date) as month, sacrament_type, COUNT(*) as count
      FROM sacramental_events
      WHERE strftime('%Y', date) = ?
      GROUP BY strftime('%m', date), sacrament_type
      ORDER BY month
    `).all(String(currentYear)) as { month: string; sacrament_type: string; count: number }[];

    res.json({
      parish: ourParish ? {
        id: ourParish.id,
        name: ourParish.name,
        diocese: ourParish.diocese,
      } : null,
      totalPersons: totalPersons.count,
      eventCounts: eventCounts.reduce((acc, e) => {
        acc[e.sacrament_type] = e.count;
        return acc;
      }, {} as Record<string, number>),
      recentEntries: recentEntries.map(mapEventFromDb),
      pendingOutgoingNotifications: pendingOutgoing.map(mapNotificationFromDb),
      pendingIncomingNotifications: pendingIncoming.map(mapNotificationFromDb),
      monthlyStats,
    });
  } catch (error) {
    console.error('Error fetching dashboard stats:', error);
    res.status(500).json({ error: 'Failed to fetch dashboard stats' });
  }
});

// Quick search for autocomplete
router.get('/quick-search', (req: Request, res: Response) => {
  try {
    const { q } = req.query;
    if (!q || typeof q !== 'string' || q.length < 2) {
      return res.json([]);
    }

    const searchPattern = `%${q}%`;
    const results = db.prepare(`
      SELECT id, first_name, middle_name, last_name, date_of_birth,
        baptism_date, baptism_church
      FROM persons
      WHERE first_name LIKE ? OR last_name LIKE ?
        OR (first_name || ' ' || last_name) LIKE ?
      ORDER BY last_name, first_name
      LIMIT 10
    `).all(searchPattern, searchPattern, searchPattern);

    res.json(results.map((r: any) => ({
      id: r.id,
      name: `${r.first_name} ${r.middle_name || ''} ${r.last_name}`.replace(/\s+/g, ' '),
      dateOfBirth: r.date_of_birth,
      baptismDate: r.baptism_date,
      baptismChurch: r.baptism_church,
    })));
  } catch (error) {
    console.error('Error in quick search:', error);
    res.status(500).json({ error: 'Search failed' });
  }
});

// Get register years (for dropdown)
router.get('/register-years/:type', (req: Request, res: Response) => {
  try {
    const { type } = req.params;

    const years = db.prepare(`
      SELECT DISTINCT strftime('%Y', date) as year
      FROM sacramental_events
      WHERE sacrament_type = ?
      ORDER BY year DESC
    `).all(type) as { year: string }[];

    res.json(years.map(y => parseInt(y.year)));
  } catch (error) {
    console.error('Error fetching register years:', error);
    res.status(500).json({ error: 'Failed to fetch years' });
  }
});

function mapEventFromDb(row: any) {
  return {
    id: row.id,
    personId: row.person_id,
    personName: row.first_name && row.last_name ? `${row.first_name} ${row.last_name}` : undefined,
    sacramentType: row.sacrament_type,
    date: row.date,
    church: row.church,
    entryNumber: row.entry_number,
    createdAt: row.created_at,
  };
}

function mapNotificationFromDb(row: any) {
  return {
    id: row.id,
    personId: row.person_id,
    personName: row.first_name && row.last_name ? `${row.first_name} ${row.last_name}` : undefined,
    sacramentType: row.sacrament_type,
    eventDate: row.event_date,
    status: row.status,
    receivingParishName: row.receiving_parish_name,
    createdAt: row.created_at,
  };
}

export default router;
