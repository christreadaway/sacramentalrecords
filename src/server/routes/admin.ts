// Administration: backups and the audit trail.
import { Router, Response } from 'express';
import fs from 'fs';
import db from '../db/index.js';
import { AuthRequest, requireRole } from '../middleware/auth.js';
import { asyncHandler, optionalString, pagination, parseJson } from '../lib/http.js';
import { logAudit } from '../lib/registers.js';
import { createParishBackup, listAutomaticBackups } from '../lib/backup.js';
import { logger, serializeError } from '../lib/logger.js';

const router = Router();
const BACKUP_REMINDER_DAYS = 30;

router.get('/backup/status', requireRole('admin', 'pastor'), (req: AuthRequest, res: Response) => {
  const row = db.prepare('SELECT last_backup_at FROM parishes WHERE id = ?').get(req.user!.parishId) as any;
  const lastBackupAt: string | null = row?.last_backup_at ?? null;
  const daysSinceBackup = lastBackupAt ? Math.floor((Date.now() - new Date(lastBackupAt).getTime()) / 86_400_000) : null;
  const newestAuto = listAutomaticBackups()[0];
  res.json({
    lastBackupAt,
    daysSinceBackup,
    backupRecommended: daysSinceBackup === null || daysSinceBackup >= BACKUP_REMINDER_DAYS,
    reminderDays: BACKUP_REMINDER_DAYS,
    lastAutomaticBackupAt: newestAuto ? newestAuto.createdAt.toISOString() : null,
  });
});

router.get(
  '/backup',
  requireRole('admin'),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const parish = db.prepare('SELECT name FROM parishes WHERE id = ?').get(req.user!.parishId) as any;
    const file = await createParishBackup(req.user!.parishId);
    const safeName = String(parish?.name || 'parish').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'parish';
    const day = new Date().toISOString().slice(0, 10);
    const now = new Date().toISOString();

    db.prepare('UPDATE parishes SET last_backup_at = ? WHERE id = ?').run(now, req.user!.parishId);
    logAudit(req.user, 'parish', req.user!.parishId, 'backup', null, { bytes: fs.statSync(file).size });
    logger.info('parish backup downloaded', { reqId: req.requestId, parishId: req.user!.parishId });

    res.download(file, `${safeName}-records-backup-${day}.db`, (err) => {
      fs.unlink(file, () => undefined);
      if (err && !res.headersSent) {
        logger.error('backup download failed', { reqId: req.requestId, error: serializeError(err) });
      }
    });
  })
);

router.get('/audit', requireRole('admin', 'pastor'), (req: AuthRequest, res: Response) => {
  const { page, limit, offset } = pagination(req.query as any, 50, 200);
  const entityType = optionalString(req.query.entityType, 'Entity type', 50);
  const entityId = optionalString(req.query.entityId, 'Entity id', 100);
  const action = optionalString(req.query.action, 'Action', 50);
  // Everything about one person: their record and every one of their register entries
  const personId = optionalString(req.query.personId, 'Person', 100);

  const where = ['a.parish_id = ?'];
  const params: unknown[] = [req.user!.parishId];
  if (entityType) {
    where.push('a.entity_type = ?');
    params.push(entityType);
  }
  if (entityId) {
    where.push('a.entity_id = ?');
    params.push(entityId);
  }
  if (action) {
    where.push('a.action = ?');
    params.push(action);
  }
  if (personId) {
    where.push(`(a.entity_id = ? OR a.entity_id IN (SELECT id FROM sacramental_events WHERE person_id = ? AND parish_id = ?))`);
    params.push(personId, personId, req.user!.parishId);
  }
  const whereSql = where.join(' AND ');
  const total = (db.prepare(`SELECT COUNT(*) AS c FROM audit_logs a WHERE ${whereSql}`).get(...params) as any).c;
  const rows = db
    .prepare(
      `SELECT a.*, u.first_name, u.last_name, u.email,
         se.sacrament_type AS subject_sacrament, se.entry_number AS subject_entry,
         COALESCE(p.id, sp.id) AS subject_person_id,
         COALESCE(p.first_name || ' ' || p.last_name, sp.first_name || ' ' || sp.last_name) AS subject_person_name
       FROM audit_logs a
       LEFT JOIN users u ON a.user_id = u.id
       LEFT JOIN persons p ON a.entity_type = 'person' AND p.id = a.entity_id AND p.parish_id = a.parish_id
       LEFT JOIN sacramental_events se ON a.entity_type = 'sacramental_event' AND se.id = a.entity_id AND se.parish_id = a.parish_id
       LEFT JOIN persons sp ON sp.id = se.person_id AND sp.parish_id = a.parish_id
       WHERE ${whereSql}
       ORDER BY a.created_at DESC, a.rowid DESC LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset) as any[];

  res.json({
    data: rows.map((r) => ({
      id: r.id,
      entityType: r.entity_type,
      entityId: r.entity_id,
      action: r.action,
      previousValue: parseJson(r.previous_value, null),
      newValue: parseJson(r.new_value, null),
      userId: r.user_id,
      userName: r.first_name ? `${r.first_name} ${r.last_name}` : null,
      userEmail: r.email ?? null,
      personId: r.subject_person_id ?? null,
      personName: r.subject_person_name ?? null,
      sacramentType: r.subject_sacrament ?? null,
      entryNumber: r.subject_entry ?? null,
      createdAt: r.created_at,
    })),
    total,
    page,
    limit,
  });
});

export default router;
