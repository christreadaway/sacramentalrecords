// PDF exports: certificates, notification letters, and printed registers.
// Everything is read from the signed-in user's parish only; another parish's person,
// entry, or notice is "not found". File names never contain person ids or names.
import { Router, Response } from 'express';
import { REGISTER_TYPES } from '../db/schema.js';
import type { AuthRequest } from '../middleware/auth.js';
import { asyncHandler, badRequest, oneOf, optionalString } from '../lib/http.js';
import { logAudit } from '../lib/registers.js';
import {
  CERTIFICATE_TYPES,
  generateCertificate,
  generateNotificationLetter,
  generateRegisterPdf,
  type CertificateType,
} from '../services/pdf.js';
import type { RegisterType } from '../types/index.js';

const router = Router();

function sendPdf(res: Response, buffer: Buffer, filename: string) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
  res.setHeader('Content-Length', String(buffer.length));
  res.send(buffer);
}

function optionalInt(value: unknown, label: string): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw badRequest(`${label} must be a whole number`);
  return n;
}

// GET /api/export/certificate/:type/:personId?eventId
router.get(
  '/certificate/:type/:personId',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    const type = oneOf(req.params.type, CERTIFICATE_TYPES, 'Certificate type') as CertificateType;
    const eventId = optionalString(req.query.eventId, 'eventId', 64);
    const result = await generateCertificate(user.parishId, type, req.params.personId, eventId);
    logAudit(user, 'person', req.params.personId, 'export', null, {
      document: `${type}_certificate`,
      eventId: result.eventId,
      entryNumber: result.entryNumber,
    });
    sendPdf(res, result.buffer, result.filename);
  })
);

// GET /api/export/notification-letter/:notificationId (the sending parish only)
router.get(
  '/notification-letter/:notificationId',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    const result = await generateNotificationLetter(user.parishId, req.params.notificationId);
    logAudit(user, 'notification', req.params.notificationId, 'export', null, { document: 'notification_letter' });
    sendPdf(res, result.buffer, result.filename);
  })
);

// GET /api/export/register/:type/:year?startEntry&endEntry
router.get(
  '/register/:type/:year',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    const type = oneOf(req.params.type, REGISTER_TYPES, 'Register') as RegisterType;
    const year = Number(req.params.year);
    if (!Number.isInteger(year) || year < 1500 || year > 2200) throw badRequest('Year must be a four-digit year');
    const startEntry = optionalInt(req.query.startEntry, 'Start entry');
    const endEntry = optionalInt(req.query.endEntry, 'End entry');
    if (startEntry !== null && endEntry !== null && startEntry > endEntry) {
      throw badRequest('The first entry number must not be greater than the last');
    }
    const result = await generateRegisterPdf(user.parishId, type, year, startEntry, endEntry);
    logAudit(user, 'register', `${type}:${year}`, 'export', null, {
      document: 'register',
      registerType: type,
      year,
      startEntry,
      endEntry,
      entries: result.count,
    });
    sendPdf(res, result.buffer, result.filename);
  })
);

export default router;
