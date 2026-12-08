// Dashboard: this parish's numbers, recent entries, and notices that need attention.
// Every query is scoped to the signed-in user's parish.
import { Router, Response } from 'express';
import db from '../db/index.js';
import { REGISTER_TYPES } from '../db/schema.js';
import type { AuthRequest } from '../middleware/auth.js';
import { asyncHandler, notFound, oneOf, optionalString } from '../lib/http.js';
import { registerSacramentTypes } from '../services/pdf.js';
import {
  EVENT_PERSON_COLUMNS,
  NOTIFICATION_ITEM_SQL,
  fullName,
  mapEvent,
  mapNotificationItem,
  personSearchParams,
  personSearchSql,
} from '../types/index.js';

const router = Router();

// ---------------------------------------------------------------------------
// GET /api/dashboard/stats
// ---------------------------------------------------------------------------
router.get(
  '/stats',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const parishId = req.user!.parishId;
    const parish = db.prepare('SELECT id, name, diocese FROM parishes WHERE id = ?').get(parishId) as any;
    if (!parish) throw notFound('Parish');

    const totalPersons = (db.prepare('SELECT COUNT(*) AS n FROM persons WHERE parish_id = ?').get(parishId) as any).n;

    const eventCounts = (
      db
        .prepare(`SELECT sacrament_type, COUNT(*) AS n FROM sacramental_events WHERE parish_id = ? GROUP BY sacrament_type`)
        .all(parishId) as { sacrament_type: string; n: number }[]
    ).reduce<Record<string, number>>((acc, r) => {
      acc[r.sacrament_type] = r.n;
      return acc;
    }, {});

    const recentEntries = db
      .prepare(
        `SELECT se.*, ${EVENT_PERSON_COLUMNS}
         FROM sacramental_events se JOIN persons p ON p.id = se.person_id
         WHERE se.parish_id = ? AND se.created_at >= datetime('now', '-30 days')
         ORDER BY se.created_at DESC, se.rowid DESC
         LIMIT 10`
      )
      .all(parishId);

    // Notices this parish still has to send
    const pendingOutgoing = db
      .prepare(`${NOTIFICATION_ITEM_SQL} WHERE n.sending_parish_id = ? AND n.status = 'pending' ORDER BY n.created_at DESC LIMIT 10`)
      .all(parishId);

    // Notices sent to this parish that still need a notation in the baptismal register
    const pendingIncoming = db
      .prepare(
        `${NOTIFICATION_ITEM_SQL}
         WHERE n.receiving_parish_id = ? AND n.status IN ('sent', 'received')
           AND (n.sending_parish_id IS NULL OR n.sending_parish_id != ?)
         ORDER BY n.created_at DESC LIMIT 10`
      )
      .all(parishId, parishId);

    const currentYear = String(new Date().getFullYear());
    const monthlyStats = db
      .prepare(
        `SELECT substr(date, 6, 2) AS month, sacrament_type, COUNT(*) AS count
         FROM sacramental_events
         WHERE parish_id = ? AND substr(date, 1, 4) = ?
         GROUP BY month, sacrament_type
         ORDER BY month`
      )
      .all(parishId, currentYear);

    res.json({
      parish: { id: parish.id, name: parish.name, diocese: parish.diocese },
      totalPersons,
      eventCounts,
      recentEntries: recentEntries.map(mapEvent),
      pendingOutgoingNotifications: pendingOutgoing.map((r) => mapNotificationItem(r, parishId)),
      pendingIncomingNotifications: pendingIncoming.map((r) => mapNotificationItem(r, parishId)),
      monthlyStats,
    });
  })
);

// ---------------------------------------------------------------------------
// GET /api/dashboard/quick-search?q -> [{id, name, dateOfBirth, baptismDate, baptismChurch}]
// ---------------------------------------------------------------------------
router.get(
  '/quick-search',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const q = optionalString(req.query.q, 'Search', 200);
    if (!q || q.length < 2) return res.json([]);
    const rows = db
      .prepare(
        `SELECT p.id, p.first_name, p.middle_name, p.last_name, p.date_of_birth, p.baptism_date, p.baptism_church
         FROM persons p
         WHERE p.parish_id = ? AND ${personSearchSql('p')}
         ORDER BY p.last_name COLLATE NOCASE, p.first_name COLLATE NOCASE
         LIMIT 10`
      )
      .all(req.user!.parishId, ...personSearchParams(q)) as any[];
    res.json(
      rows.map((r) => ({
        id: r.id,
        name: fullName(r.first_name, r.middle_name, r.last_name),
        dateOfBirth: r.date_of_birth,
        baptismDate: r.baptism_date,
        baptismChurch: r.baptism_church,
      }))
    );
  })
);

// ---------------------------------------------------------------------------
// GET /api/dashboard/register-years/:type -> number[] (newest first)
// ---------------------------------------------------------------------------
router.get(
  '/register-years/:type',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const type = oneOf(req.params.type, REGISTER_TYPES, 'Register');
    const rows = db
      .prepare(
        `SELECT DISTINCT CAST(substr(date, 1, 4) AS INTEGER) AS year
         FROM sacramental_events
         WHERE parish_id = ? AND sacrament_type IN (SELECT value FROM json_each(?))
         ORDER BY year DESC`
      )
      .all(req.user!.parishId, JSON.stringify(registerSacramentTypes(type))) as { year: number }[];
    res.json(rows.map((r) => r.year).filter((y) => Number.isInteger(y) && y > 0));
  })
);

export default router;
