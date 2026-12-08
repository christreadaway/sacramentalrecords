// Parish directory and the signed-in user's own parish.
//
// - The directory (GET /, GET /:id, POST /) lists every parish with public facts only.
//   POST adds a parish that is NOT on the platform, typically someone's parish of baptism.
// - /our-parish is the signed-in user's parish. Only its administrator may change it, and
//   nobody can change another parish's details.
import { Router, Response } from 'express';
import { randomUUID as uuidv4 } from 'crypto';
import db from '../db/index.js';
import type { AuthRequest } from '../middleware/auth.js';
import { requireRole } from '../middleware/auth.js';
import {
  HttpError,
  asyncHandler,
  likePattern,
  notFound,
  optionalEmail,
  optionalString,
  requiredString,
} from '../lib/http.js';
import { logAudit } from '../lib/registers.js';
import { mapParishFull, mapParishPublic } from '../types/index.js';

const router = Router();

// Editable fields of a parish: API key -> column, label, max length, required
const PARISH_FIELDS: { key: string; column: string; label: string; max: number; required: boolean }[] = [
  { key: 'name', column: 'name', label: 'Parish name', max: 200, required: true },
  { key: 'diocese', column: 'diocese', label: 'Diocese', max: 200, required: true },
  { key: 'address', column: 'address', label: 'Street address', max: 300, required: true },
  { key: 'city', column: 'city', label: 'City', max: 100, required: true },
  { key: 'state', column: 'state', label: 'State', max: 50, required: true },
  { key: 'zipCode', column: 'zip_code', label: 'ZIP code', max: 20, required: true },
  { key: 'phone', column: 'phone', label: 'Phone', max: 50, required: false },
  { key: 'email', column: 'email', label: 'Email', max: 254, required: false },
];

function parseParishField(field: (typeof PARISH_FIELDS)[number], value: unknown): string | null {
  if (field.key === 'email') return optionalEmail(value, field.label);
  return field.required ? requiredString(value, field.label, field.max) : optionalString(value, field.label, field.max);
}

// ---------------------------------------------------------------------------
// GET /api/parishes?search -> directory
// ---------------------------------------------------------------------------
router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const search = optionalString(req.query.search, 'Search', 200);
    let sql = 'SELECT * FROM parishes';
    const params: string[] = [];
    if (search) {
      const pattern = likePattern(search);
      sql += ` WHERE name LIKE ? ESCAPE '\\' OR city LIKE ? ESCAPE '\\' OR diocese LIKE ? ESCAPE '\\'`;
      params.push(pattern, pattern, pattern);
    }
    sql += ' ORDER BY name COLLATE NOCASE, city COLLATE NOCASE LIMIT 500';
    res.json(db.prepare(sql).all(...params).map(mapParishPublic));
  })
);

// ---------------------------------------------------------------------------
// GET /api/parishes/our-parish -> the signed-in user's parish (full)
// ---------------------------------------------------------------------------
router.get(
  '/our-parish',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const parish = db.prepare('SELECT * FROM parishes WHERE id = ?').get(req.user!.parishId);
    if (!parish) throw notFound('Parish');
    res.json(mapParishFull(parish));
  })
);

// ---------------------------------------------------------------------------
// PUT /api/parishes/our-parish (administrator) -> Parish
// Only keys present in the body change. Platform membership and email domain cannot be
// changed here.
// ---------------------------------------------------------------------------
router.put(
  '/our-parish',
  requireRole('admin'),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    const existing = db.prepare('SELECT * FROM parishes WHERE id = ?').get(user.parishId) as any;
    if (!existing) throw notFound('Parish');
    const body = req.body && typeof req.body === 'object' ? req.body : {};

    const updates: Record<string, string | null> = {};
    for (const field of PARISH_FIELDS) {
      if (!Object.prototype.hasOwnProperty.call(body, field.key) || body[field.key] === undefined) continue;
      updates[field.column] = parseParishField(field, body[field.key]);
    }
    const changed = Object.keys(updates).filter((c) => (existing[c] ?? null) !== updates[c]);

    if (changed.length > 0) {
      db.transaction(() => {
        db.prepare(
          `UPDATE parishes SET ${changed.map((c) => `${c} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`
        ).run(...changed.map((c) => updates[c]), user.parishId);
        logAudit(
          user,
          'parish',
          user.parishId,
          'update',
          Object.fromEntries(changed.map((c) => [c, existing[c] ?? null])),
          Object.fromEntries(changed.map((c) => [c, updates[c]]))
        );
      })();
    }
    res.json(mapParishFull(db.prepare('SELECT * FROM parishes WHERE id = ?').get(user.parishId)));
  })
);

// ---------------------------------------------------------------------------
// Removed endpoints: changing a parish by id, and first-time setup
// ---------------------------------------------------------------------------
const GONE_MESSAGE =
  'This way of changing parish details was removed. An administrator can update your parish under Parish Settings (PUT /api/parishes/our-parish).';

router.put(
  '/:id',
  asyncHandler(async () => {
    throw new HttpError(410, GONE_MESSAGE);
  })
);

router.post(
  '/setup',
  asyncHandler(async () => {
    throw new HttpError(410, GONE_MESSAGE);
  })
);

// ---------------------------------------------------------------------------
// GET /api/parishes/:id -> directory entry (full details for your own parish)
// ---------------------------------------------------------------------------
router.get(
  '/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const parish = db.prepare('SELECT * FROM parishes WHERE id = ?').get(req.params.id) as any;
    if (!parish) throw notFound('Parish');
    res.json(parish.id === req.user!.parishId ? mapParishFull(parish) : mapParishPublic(parish));
  })
);

// ---------------------------------------------------------------------------
// POST /api/parishes {name, city, state, diocese?, address?, zipCode?, phone?, email?}
// Adds a directory entry for a parish NOT on the platform (for example a parish of
// baptism). If one with the same name and city already exists, that one is returned.
// ---------------------------------------------------------------------------
router.post(
  '/',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    const body = req.body || {};
    const name = requiredString(body.name, 'Parish name', 200);
    const city = requiredString(body.city, 'City', 100);
    const state = requiredString(body.state, 'State', 50);
    const diocese = optionalString(body.diocese, 'Diocese', 200);
    const address = optionalString(body.address, 'Street address', 300);
    const zipCode = optionalString(body.zipCode, 'ZIP code', 20);
    const phone = optionalString(body.phone, 'Phone', 50);
    const email = optionalEmail(body.email, 'Email');

    const existing = db
      .prepare(
        `SELECT * FROM parishes
         WHERE lower(trim(name)) = lower(?) AND lower(trim(city)) = lower(?)
         ORDER BY is_on_platform DESC, created_at LIMIT 1`
      )
      .get(name, city);
    if (existing) return res.status(200).json(mapParishPublic(existing));

    const id = uuidv4();
    db.transaction(() => {
      db.prepare(
        `INSERT INTO parishes (id, name, diocese, address, city, state, zip_code, phone, email, is_on_platform, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, datetime('now'), datetime('now'))`
      ).run(id, name, diocese ?? '', address ?? '', city, state, zipCode ?? '', phone, email);
      logAudit(user, 'parish', id, 'create', null, { name, city, state, diocese, address, zipCode, phone, email });
    })();
    res.status(201).json(mapParishPublic(db.prepare('SELECT * FROM parishes WHERE id = ?').get(id)));
  })
);

export default router;
