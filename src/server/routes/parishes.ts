import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import db from '../db/index.js';

const router = Router();

// Get all parishes
router.get('/', (req: Request, res: Response) => {
  try {
    const { search } = req.query;

    let query = 'SELECT * FROM parishes';
    const params: any[] = [];

    if (search) {
      query += ` WHERE name LIKE ? OR city LIKE ? OR diocese LIKE ?`;
      const searchPattern = `%${search}%`;
      params.push(searchPattern, searchPattern, searchPattern);
    }

    query += ` ORDER BY name`;

    const parishes = db.prepare(query).all(...params);
    res.json(parishes.map(mapParishFromDb));
  } catch (error) {
    console.error('Error fetching parishes:', error);
    res.status(500).json({ error: 'Failed to fetch parishes' });
  }
});

// Get our parish (the one configured for this installation)
router.get('/our-parish', (req: Request, res: Response) => {
  try {
    const parish = db.prepare('SELECT * FROM parishes WHERE is_on_platform = 1 LIMIT 1').get();

    if (!parish) {
      return res.status(404).json({ error: 'No parish configured' });
    }

    res.json(mapParishFromDb(parish));
  } catch (error) {
    console.error('Error fetching our parish:', error);
    res.status(500).json({ error: 'Failed to fetch parish' });
  }
});

// Get single parish
router.get('/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const parish = db.prepare('SELECT * FROM parishes WHERE id = ?').get(id);

    if (!parish) {
      return res.status(404).json({ error: 'Parish not found' });
    }

    res.json(mapParishFromDb(parish));
  } catch (error) {
    console.error('Error fetching parish:', error);
    res.status(500).json({ error: 'Failed to fetch parish' });
  }
});

// Create parish
router.post('/', (req: Request, res: Response) => {
  try {
    const data = req.body;
    const id = uuidv4();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO parishes (
        id, name, diocese, address, city, state, zip_code,
        phone, email, is_on_platform, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      data.name,
      data.diocese,
      data.address,
      data.city,
      data.state,
      data.zipCode,
      data.phone || null,
      data.email || null,
      data.isOnPlatform ? 1 : 0,
      now,
      now
    );

    const created = db.prepare('SELECT * FROM parishes WHERE id = ?').get(id);
    res.status(201).json(mapParishFromDb(created));
  } catch (error) {
    console.error('Error creating parish:', error);
    res.status(500).json({ error: 'Failed to create parish' });
  }
});

// Update parish
router.put('/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const data = req.body;
    const now = new Date().toISOString();

    const existing = db.prepare('SELECT * FROM parishes WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Parish not found' });
    }

    db.prepare(`
      UPDATE parishes SET
        name = ?, diocese = ?, address = ?, city = ?, state = ?, zip_code = ?,
        phone = ?, email = ?, is_on_platform = ?, updated_at = ?
      WHERE id = ?
    `).run(
      data.name,
      data.diocese,
      data.address,
      data.city,
      data.state,
      data.zipCode,
      data.phone || null,
      data.email || null,
      data.isOnPlatform ? 1 : 0,
      now,
      id
    );

    const updated = db.prepare('SELECT * FROM parishes WHERE id = ?').get(id);
    res.json(mapParishFromDb(updated));
  } catch (error) {
    console.error('Error updating parish:', error);
    res.status(500).json({ error: 'Failed to update parish' });
  }
});

// Configure our parish (first-time setup)
router.post('/setup', (req: Request, res: Response) => {
  try {
    const data = req.body;

    // Check if already configured
    const existing = db.prepare('SELECT * FROM parishes WHERE is_on_platform = 1').get();
    if (existing) {
      return res.status(400).json({ error: 'Parish already configured. Use PUT to update.' });
    }

    const id = uuidv4();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO parishes (
        id, name, diocese, address, city, state, zip_code,
        phone, email, is_on_platform, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(
      id,
      data.name,
      data.diocese,
      data.address,
      data.city,
      data.state,
      data.zipCode,
      data.phone || null,
      data.email || null,
      now,
      now
    );

    const created = db.prepare('SELECT * FROM parishes WHERE id = ?').get(id);
    res.status(201).json(mapParishFromDb(created));
  } catch (error) {
    console.error('Error setting up parish:', error);
    res.status(500).json({ error: 'Failed to setup parish' });
  }
});

function mapParishFromDb(row: any) {
  return {
    id: row.id,
    name: row.name,
    diocese: row.diocese,
    address: row.address,
    city: row.city,
    state: row.state,
    zipCode: row.zip_code,
    phone: row.phone,
    email: row.email,
    domain: row.domain,
    isOnPlatform: !!row.is_on_platform,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export default router;
