import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import db from '../db/index.js';
import type { Person, CreatePersonRequest } from '../types/index.js';

const router = Router();

// Get all persons with pagination and search
router.get('/', (req: Request, res: Response) => {
  try {
    const { search, page = '1', limit = '50' } = req.query;
    const offset = (parseInt(page as string) - 1) * parseInt(limit as string);

    let query = 'SELECT * FROM persons';
    let countQuery = 'SELECT COUNT(*) as total FROM persons';
    const params: any[] = [];

    if (search) {
      const searchPattern = `%${search}%`;
      query += ` WHERE first_name LIKE ? OR last_name LIKE ? OR maiden_name LIKE ?`;
      countQuery += ` WHERE first_name LIKE ? OR last_name LIKE ? OR maiden_name LIKE ?`;
      params.push(searchPattern, searchPattern, searchPattern);
    }

    query += ` ORDER BY last_name, first_name LIMIT ? OFFSET ?`;

    const countResult = db.prepare(countQuery).get(...params) as { total: number };
    const persons = db.prepare(query).all(...params, parseInt(limit as string), offset);

    res.json({
      data: persons.map(mapPersonFromDb),
      total: countResult.total,
      page: parseInt(page as string),
      limit: parseInt(limit as string),
    });
  } catch (error) {
    console.error('Error fetching persons:', error);
    res.status(500).json({ error: 'Failed to fetch persons' });
  }
});

// Get single person with full sacramental history
router.get('/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const person = db.prepare('SELECT * FROM persons WHERE id = ?').get(id);
    if (!person) {
      return res.status(404).json({ error: 'Person not found' });
    }

    // Get all sacramental events for this person
    const events = db.prepare(`
      SELECT * FROM sacramental_events
      WHERE person_id = ?
      ORDER BY date ASC
    `).all(id);

    // Get all notifications related to this person
    const notifications = db.prepare(`
      SELECT * FROM notifications
      WHERE person_id = ?
      ORDER BY created_at DESC
    `).all(id);

    res.json({
      person: mapPersonFromDb(person),
      events: events.map(mapEventFromDb),
      notifications: notifications.map(mapNotificationFromDb),
    });
  } catch (error) {
    console.error('Error fetching person:', error);
    res.status(500).json({ error: 'Failed to fetch person' });
  }
});

// Create new person
router.post('/', (req: Request, res: Response) => {
  try {
    const data: CreatePersonRequest = req.body;
    const id = uuidv4();
    const now = new Date().toISOString();

    const stmt = db.prepare(`
      INSERT INTO persons (
        id, first_name, middle_name, last_name, maiden_name,
        date_of_birth, place_of_birth, father_name, mother_maiden_name,
        current_address, city, state, zip_code, phone, email,
        baptism_date, baptism_place, baptism_church, baptism_church_city,
        baptism_parish_id, baptism_minister, baptism_minister_type, baptism_sponsors,
        other_denomination, other_denomination_church, other_denomination_date,
        profession_of_faith_date, is_baptized_here, notes,
        created_at, updated_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      )
    `);

    stmt.run(
      id,
      data.firstName,
      data.middleName || null,
      data.lastName,
      data.maidenName || null,
      data.dateOfBirth,
      data.placeOfBirth,
      data.fatherName,
      data.motherMaidenName,
      data.currentAddress || null,
      data.city || null,
      data.state || null,
      data.zipCode || null,
      data.phone || null,
      data.email || null,
      data.baptismDate || null,
      data.baptismPlace || null,
      data.baptismChurch || null,
      data.baptismChurchCity || null,
      data.baptismParishId || null,
      data.baptismMinister || null,
      data.baptismMinisterType || null,
      data.baptismSponsors || null,
      data.otherDenomination || null,
      data.otherDenominationChurch || null,
      data.otherDenominationDate || null,
      data.professionOfFaithDate || null,
      data.isBaptizedHere ? 1 : 0,
      data.notes || null,
      now,
      now
    );

    // Log the creation
    logAudit('person', id, 'create', null, data);

    const newPerson = db.prepare('SELECT * FROM persons WHERE id = ?').get(id);
    res.status(201).json(mapPersonFromDb(newPerson));
  } catch (error) {
    console.error('Error creating person:', error);
    res.status(500).json({ error: 'Failed to create person' });
  }
});

// Update person (annotation-style, preserving history)
router.put('/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const data = req.body;
    const now = new Date().toISOString();

    const existing = db.prepare('SELECT * FROM persons WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Person not found' });
    }

    const stmt = db.prepare(`
      UPDATE persons SET
        first_name = ?, middle_name = ?, last_name = ?, maiden_name = ?,
        confirmation_name = ?, date_of_birth = ?, place_of_birth = ?,
        father_name = ?, mother_maiden_name = ?,
        current_address = ?, city = ?, state = ?, zip_code = ?,
        phone = ?, email = ?,
        baptism_date = ?, baptism_place = ?, baptism_church = ?, baptism_church_city = ?,
        baptism_parish_id = ?, baptism_minister = ?, baptism_minister_type = ?, baptism_sponsors = ?,
        other_denomination = ?, other_denomination_church = ?, other_denomination_date = ?,
        profession_of_faith_date = ?, is_baptized_here = ?, notes = ?,
        updated_at = ?
      WHERE id = ?
    `);

    stmt.run(
      data.firstName,
      data.middleName || null,
      data.lastName,
      data.maidenName || null,
      data.confirmationName || null,
      data.dateOfBirth,
      data.placeOfBirth,
      data.fatherName,
      data.motherMaidenName,
      data.currentAddress || null,
      data.city || null,
      data.state || null,
      data.zipCode || null,
      data.phone || null,
      data.email || null,
      data.baptismDate || null,
      data.baptismPlace || null,
      data.baptismChurch || null,
      data.baptismChurchCity || null,
      data.baptismParishId || null,
      data.baptismMinister || null,
      data.baptismMinisterType || null,
      data.baptismSponsors || null,
      data.otherDenomination || null,
      data.otherDenominationChurch || null,
      data.otherDenominationDate || null,
      data.professionOfFaithDate || null,
      data.isBaptizedHere ? 1 : 0,
      data.notes || null,
      now,
      id
    );

    // Log the update
    logAudit('person', id, 'update', mapPersonFromDb(existing), data);

    const updated = db.prepare('SELECT * FROM persons WHERE id = ?').get(id);
    res.json(mapPersonFromDb(updated));
  } catch (error) {
    console.error('Error updating person:', error);
    res.status(500).json({ error: 'Failed to update person' });
  }
});

// Search persons
router.get('/search/:query', (req: Request, res: Response) => {
  try {
    const { query } = req.params;
    const searchPattern = `%${query}%`;

    const results = db.prepare(`
      SELECT * FROM persons
      WHERE first_name LIKE ?
        OR last_name LIKE ?
        OR maiden_name LIKE ?
        OR CONCAT(first_name, ' ', last_name) LIKE ?
      ORDER BY last_name, first_name
      LIMIT 50
    `).all(searchPattern, searchPattern, searchPattern, searchPattern);

    res.json(results.map(mapPersonFromDb));
  } catch (error) {
    console.error('Error searching persons:', error);
    res.status(500).json({ error: 'Failed to search persons' });
  }
});

// Helper functions
function mapPersonFromDb(row: any): Person {
  return {
    id: row.id,
    firstName: row.first_name,
    middleName: row.middle_name,
    lastName: row.last_name,
    maidenName: row.maiden_name,
    confirmationName: row.confirmation_name,
    dateOfBirth: row.date_of_birth,
    placeOfBirth: row.place_of_birth,
    fatherName: row.father_name,
    motherMaidenName: row.mother_maiden_name,
    currentAddress: row.current_address,
    city: row.city,
    state: row.state,
    zipCode: row.zip_code,
    phone: row.phone,
    email: row.email,
    baptismDate: row.baptism_date,
    baptismPlace: row.baptism_place,
    baptismChurch: row.baptism_church,
    baptismChurchCity: row.baptism_church_city,
    baptismParishId: row.baptism_parish_id,
    baptismMinister: row.baptism_minister,
    baptismMinisterType: row.baptism_minister_type,
    baptismSponsors: row.baptism_sponsors,
    baptismEntryNumber: row.baptism_entry_number,
    otherDenomination: row.other_denomination,
    otherDenominationChurch: row.other_denomination_church,
    otherDenominationDate: row.other_denomination_date,
    professionOfFaithDate: row.profession_of_faith_date,
    isBaptizedHere: !!row.is_baptized_here,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapEventFromDb(row: any) {
  return {
    id: row.id,
    personId: row.person_id,
    sacramentType: row.sacrament_type,
    date: row.date,
    church: row.church,
    churchCity: row.church_city,
    parishId: row.parish_id,
    minister: row.minister,
    ministerType: row.minister_type,
    entryNumber: row.entry_number,
    details: row.details ? JSON.parse(row.details) : {},
    remarks: row.remarks,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapNotificationFromDb(row: any) {
  return {
    id: row.id,
    sendingParishId: row.sending_parish_id,
    receivingParishId: row.receiving_parish_id,
    receivingParishName: row.receiving_parish_name,
    personId: row.person_id,
    sacramentalEventId: row.sacramental_event_id,
    sacramentType: row.sacrament_type,
    eventDate: row.event_date,
    eventDetails: row.event_details,
    status: row.status,
    method: row.method,
    dateSent: row.date_sent,
    dateReceived: row.date_received,
    dateRecorded: row.date_recorded,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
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
