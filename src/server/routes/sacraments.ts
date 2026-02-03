import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import db, { getNextEntryNumber } from '../db/index.js';
import type { CreateSacramentRequest, SacramentType } from '../types/index.js';

const router = Router();

// Get all sacramental events with filtering
router.get('/', (req: Request, res: Response) => {
  try {
    const { type, startDate, endDate, page = '1', limit = '50' } = req.query;
    const offset = (parseInt(page as string) - 1) * parseInt(limit as string);

    let query = `
      SELECT se.*, p.first_name, p.last_name, p.middle_name
      FROM sacramental_events se
      JOIN persons p ON se.person_id = p.id
      WHERE 1=1
    `;
    let countQuery = `
      SELECT COUNT(*) as total
      FROM sacramental_events se
      WHERE 1=1
    `;
    const params: any[] = [];

    if (type) {
      query += ` AND se.sacrament_type = ?`;
      countQuery += ` AND se.sacrament_type = ?`;
      params.push(type);
    }

    if (startDate) {
      query += ` AND se.date >= ?`;
      countQuery += ` AND se.date >= ?`;
      params.push(startDate);
    }

    if (endDate) {
      query += ` AND se.date <= ?`;
      countQuery += ` AND se.date <= ?`;
      params.push(endDate);
    }

    query += ` ORDER BY se.date DESC, se.entry_number DESC LIMIT ? OFFSET ?`;

    const countResult = db.prepare(countQuery).get(...params) as { total: number };
    const events = db.prepare(query).all(...params, parseInt(limit as string), offset);

    res.json({
      data: events.map(mapEventWithPersonFromDb),
      total: countResult.total,
      page: parseInt(page as string),
      limit: parseInt(limit as string),
    });
  } catch (error) {
    console.error('Error fetching sacramental events:', error);
    res.status(500).json({ error: 'Failed to fetch sacramental events' });
  }
});

// Get register view for a specific sacrament type
router.get('/register/:type', (req: Request, res: Response) => {
  try {
    const { type } = req.params;
    const { year, page = '1', limit = '100' } = req.query;
    const offset = (parseInt(page as string) - 1) * parseInt(limit as string);

    let query = `
      SELECT se.*, p.*,
        p.id as person_id,
        se.id as event_id
      FROM sacramental_events se
      JOIN persons p ON se.person_id = p.id
      WHERE se.sacrament_type = ?
    `;
    const params: any[] = [type];

    if (year) {
      query += ` AND strftime('%Y', se.date) = ?`;
      params.push(year);
    }

    query += ` ORDER BY se.entry_number ASC LIMIT ? OFFSET ?`;
    params.push(parseInt(limit as string), offset);

    const entries = db.prepare(query).all(...params);

    // Get all subsequent sacraments for remarks column (baptismal register)
    const enrichedEntries = entries.map((entry: any) => {
      const subsequentEvents = db.prepare(`
        SELECT sacrament_type, date, church
        FROM sacramental_events
        WHERE person_id = ? AND id != ?
        ORDER BY date ASC
      `).all(entry.person_id, entry.event_id);

      return {
        ...mapRegisterEntry(entry, type as string),
        subsequentSacraments: subsequentEvents.map((e: any) => ({
          type: e.sacrament_type,
          date: e.date,
          church: e.church,
        })),
      };
    });

    res.json(enrichedEntries);
  } catch (error) {
    console.error('Error fetching register:', error);
    res.status(500).json({ error: 'Failed to fetch register' });
  }
});

// Create new sacramental event
router.post('/', (req: Request, res: Response) => {
  try {
    const data: CreateSacramentRequest = req.body;
    const id = uuidv4();
    const now = new Date().toISOString();

    // Get the person to check baptismal parish
    const person = db.prepare('SELECT * FROM persons WHERE id = ?').get(data.personId) as any;
    if (!person) {
      return res.status(404).json({ error: 'Person not found' });
    }

    // Get next entry number for this sacrament type
    const registerType = data.sacramentType === 'profession_of_faith' ? 'baptism' : data.sacramentType;
    const entryNumber = getNextEntryNumber(registerType);

    const stmt = db.prepare(`
      INSERT INTO sacramental_events (
        id, person_id, sacrament_type, date, church, church_city,
        parish_id, minister, minister_type, entry_number, details, remarks,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      id,
      data.personId,
      data.sacramentType,
      data.date,
      data.church,
      data.churchCity || null,
      data.parishId || null,
      data.minister,
      data.ministerType,
      entryNumber,
      JSON.stringify(data.details || {}),
      data.remarks || null,
      now,
      now
    );

    // Update person record if needed (e.g., confirmation name)
    if (data.sacramentType === 'confirmation' && data.details?.confirmationName) {
      db.prepare(`
        UPDATE persons SET confirmation_name = ?, updated_at = ? WHERE id = ?
      `).run(data.details.confirmationName, now, data.personId);
    }

    // If baptized elsewhere, create notification to baptismal parish
    if (!person.is_baptized_here && person.baptism_church) {
      createNotification(
        data,
        id,
        person,
        entryNumber
      );
    }

    // Log the creation
    logAudit('sacramental_event', id, 'create', null, data);

    const newEvent = db.prepare(`
      SELECT se.*, p.first_name, p.last_name
      FROM sacramental_events se
      JOIN persons p ON se.person_id = p.id
      WHERE se.id = ?
    `).get(id);

    res.status(201).json(mapEventWithPersonFromDb(newEvent));
  } catch (error) {
    console.error('Error creating sacramental event:', error);
    res.status(500).json({ error: 'Failed to create sacramental event' });
  }
});

// Batch create sacramental events (for RCIA/Easter Vigil)
router.post('/batch', (req: Request, res: Response) => {
  try {
    const { personId, events } = req.body as {
      personId: string;
      events: CreateSacramentRequest[];
    };

    const person = db.prepare('SELECT * FROM persons WHERE id = ?').get(personId) as any;
    if (!person) {
      return res.status(404).json({ error: 'Person not found' });
    }

    const results: any[] = [];
    const now = new Date().toISOString();

    for (const eventData of events) {
      const id = uuidv4();
      const registerType = eventData.sacramentType === 'profession_of_faith' ? 'baptism' : eventData.sacramentType;
      const entryNumber = getNextEntryNumber(registerType);

      db.prepare(`
        INSERT INTO sacramental_events (
          id, person_id, sacrament_type, date, church, church_city,
          parish_id, minister, minister_type, entry_number, details, remarks,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        personId,
        eventData.sacramentType,
        eventData.date,
        eventData.church,
        eventData.churchCity || null,
        eventData.parishId || null,
        eventData.minister,
        eventData.ministerType,
        entryNumber,
        JSON.stringify(eventData.details || {}),
        eventData.remarks || null,
        now,
        now
      );

      // Update confirmation name if applicable
      if (eventData.sacramentType === 'confirmation' && eventData.details?.confirmationName) {
        db.prepare(`
          UPDATE persons SET confirmation_name = ?, updated_at = ? WHERE id = ?
        `).run(eventData.details.confirmationName, now, personId);
      }

      // Create notification if needed
      if (!person.is_baptized_here && person.baptism_church) {
        createNotification(eventData, id, person, entryNumber);
      }

      logAudit('sacramental_event', id, 'create', null, eventData);

      results.push({ id, entryNumber, sacramentType: eventData.sacramentType });
    }

    res.status(201).json({ created: results });
  } catch (error) {
    console.error('Error batch creating events:', error);
    res.status(500).json({ error: 'Failed to batch create events' });
  }
});

// Add annotation/remarks to an event
router.post('/:id/annotate', (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { annotation } = req.body;
    const now = new Date().toISOString();

    const existing = db.prepare('SELECT * FROM sacramental_events WHERE id = ?').get(id) as any;
    if (!existing) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const existingRemarks = existing.remarks || '';
    const newRemarks = existingRemarks
      ? `${existingRemarks}\n[${now}] ${annotation}`
      : `[${now}] ${annotation}`;

    db.prepare(`
      UPDATE sacramental_events SET remarks = ?, updated_at = ? WHERE id = ?
    `).run(newRemarks, now, id);

    logAudit('sacramental_event', id, 'annotate', { remarks: existingRemarks }, { remarks: newRemarks });

    const updated = db.prepare('SELECT * FROM sacramental_events WHERE id = ?').get(id);
    res.json(mapEventFromDb(updated));
  } catch (error) {
    console.error('Error annotating event:', error);
    res.status(500).json({ error: 'Failed to annotate event' });
  }
});

// Record annulment for a marriage
router.post('/:id/annulment', (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { annulmentDate, tribunalReference } = req.body;
    const now = new Date().toISOString();

    const existing = db.prepare('SELECT * FROM sacramental_events WHERE id = ?').get(id) as any;
    if (!existing) {
      return res.status(404).json({ error: 'Event not found' });
    }

    if (existing.sacrament_type !== 'marriage') {
      return res.status(400).json({ error: 'Annulment can only be recorded for marriage events' });
    }

    const existingDetails = existing.details ? JSON.parse(existing.details) : {};
    const updatedDetails = {
      ...existingDetails,
      annulmentDate,
      tribunalReference,
    };

    const annotation = `Marriage annulled on ${annulmentDate}. Tribunal ref: ${tribunalReference}`;

    db.prepare(`
      UPDATE sacramental_events
      SET details = ?, remarks = COALESCE(remarks || '\n', '') || ?, updated_at = ?
      WHERE id = ?
    `).run(JSON.stringify(updatedDetails), `[${now}] ${annotation}`, now, id);

    logAudit('sacramental_event', id, 'annotate', existing, { annulmentDate, tribunalReference });

    const updated = db.prepare('SELECT * FROM sacramental_events WHERE id = ?').get(id);
    res.json(mapEventFromDb(updated));
  } catch (error) {
    console.error('Error recording annulment:', error);
    res.status(500).json({ error: 'Failed to record annulment' });
  }
});

// Helper functions
function createNotification(
  eventData: CreateSacramentRequest,
  eventId: string,
  person: any,
  entryNumber: string
) {
  const notificationId = uuidv4();
  const now = new Date().toISOString();

  // Get our parish (sending parish) - use first parish or create default
  let ourParish = db.prepare('SELECT * FROM parishes LIMIT 1').get() as any;

  if (!ourParish) {
    // Create a default parish entry
    const parishId = uuidv4();
    db.prepare(`
      INSERT INTO parishes (id, name, diocese, address, city, state, zip_code, is_on_platform, created_at, updated_at)
      VALUES (?, 'Our Parish', 'Diocese', '123 Main St', 'City', 'ST', '12345', 1, datetime('now'), datetime('now'))
    `).run(parishId);
    ourParish = db.prepare('SELECT * FROM parishes WHERE id = ?').get(parishId);
  }

  // Check if baptismal parish is on platform
  const baptismalParish = person.baptism_parish_id
    ? db.prepare('SELECT * FROM parishes WHERE id = ?').get(person.baptism_parish_id)
    : null;

  const eventDetails = JSON.stringify({
    personName: `${person.first_name} ${person.last_name}`,
    sacramentType: eventData.sacramentType,
    date: eventData.date,
    church: eventData.church,
    minister: eventData.minister,
    entryNumber: entryNumber,
  });

  db.prepare(`
    INSERT INTO notifications (
      id, sending_parish_id, receiving_parish_id, receiving_parish_name,
      person_id, sacramental_event_id, sacrament_type, event_date,
      event_details, status, method, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, datetime('now'), datetime('now'))
  `).run(
    notificationId,
    ourParish.id,
    baptismalParish ? (baptismalParish as any).id : null,
    baptismalParish ? null : `${person.baptism_church}, ${person.baptism_church_city || ''}`,
    person.id,
    eventId,
    eventData.sacramentType,
    eventData.date,
    eventDetails,
    baptismalParish && (baptismalParish as any).is_on_platform ? 'digital' : 'paper'
  );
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

function mapEventWithPersonFromDb(row: any) {
  return {
    ...mapEventFromDb(row),
    personName: row.first_name && row.last_name
      ? `${row.first_name} ${row.middle_name ? row.middle_name + ' ' : ''}${row.last_name}`
      : undefined,
  };
}

function mapRegisterEntry(row: any, registerType: string) {
  const base = {
    entryNumber: row.entry_number,
    eventId: row.event_id,
    personId: row.person_id,
    date: row.date,
    personName: `${row.last_name}, ${row.first_name}${row.middle_name ? ' ' + row.middle_name : ''}`,
    dateOfBirth: row.date_of_birth,
    placeOfBirth: row.place_of_birth,
    fatherName: row.father_name,
    motherMaidenName: row.mother_maiden_name,
    minister: row.minister,
    ministerType: row.minister_type,
    church: row.church,
    remarks: row.remarks,
    details: row.details ? JSON.parse(row.details) : {},
  };

  // Add register-specific fields
  switch (registerType) {
    case 'baptism':
      return {
        ...base,
        sponsors: row.baptism_sponsors || (base.details as any).sponsors,
      };
    case 'first_communion':
      return {
        ...base,
        age: calculateAge(row.date_of_birth, row.date),
        baptismDate: row.baptism_date,
        baptismChurch: row.baptism_church,
        residence: (base.details as any).residence || row.current_address,
      };
    case 'confirmation':
      return {
        ...base,
        confirmationName: row.confirmation_name || (base.details as any).confirmationName,
        age: calculateAge(row.date_of_birth, row.date),
        baptismDate: row.baptism_date,
        baptismChurch: row.baptism_church,
        sponsor: (base.details as any).sponsor,
        residence: row.current_address,
      };
    case 'marriage':
      return {
        ...base,
        spouseName: (base.details as any).spouseName,
        marriageType: (base.details as any).marriageType,
        witnesses: (base.details as any).witnesses,
        dispensationDetails: (base.details as any).dispensationDetails,
      };
    case 'death':
      return {
        ...base,
        deathDate: (base.details as any).deathDate,
        burialDate: (base.details as any).burialDate,
        burialPlace: (base.details as any).burialPlace,
      };
    default:
      return base;
  }
}

function calculateAge(birthDate: string, eventDate: string): number {
  const birth = new Date(birthDate);
  const event = new Date(eventDate);
  let age = event.getFullYear() - birth.getFullYear();
  const monthDiff = event.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && event.getDate() < birth.getDate())) {
    age--;
  }
  return age;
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
