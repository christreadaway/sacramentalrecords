import { Router, Request, Response } from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { v4 as uuidv4 } from 'uuid';
import db, { getNextEntryNumber } from '../db/index.js';
import type { BatchImportRow, SacramentType } from '../types/index.js';

const router = Router();

// Configure multer for file uploads
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: (req, file, cb) => {
    const allowedTypes = [
      'text/csv',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ];
    if (allowedTypes.includes(file.mimetype) || file.originalname.match(/\.(csv|xlsx|xls)$/)) {
      cb(null, true);
    } else {
      cb(new Error('Only CSV and Excel files are allowed'));
    }
  },
});

// Preview import - parses file and returns parsed data for review
router.post('/preview', upload.single('file'), (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const { sacramentType } = req.body;
    if (!sacramentType) {
      return res.status(400).json({ error: 'Sacrament type is required' });
    }

    const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const data = XLSX.utils.sheet_to_json(sheet) as any[];

    // Map column names to our expected format
    const mappedData = data.map((row, index) => {
      const mapped: BatchImportRow & { rowNumber: number; errors: string[] } = {
        rowNumber: index + 2, // +2 for header row and 0-indexing
        firstName: normalizeField(row, ['first_name', 'firstName', 'First Name', 'first', 'First']),
        middleName: normalizeField(row, ['middle_name', 'middleName', 'Middle Name', 'middle', 'Middle']),
        lastName: normalizeField(row, ['last_name', 'lastName', 'Last Name', 'last', 'Last']),
        dateOfBirth: normalizeDate(row, ['date_of_birth', 'dateOfBirth', 'Date of Birth', 'DOB', 'dob', 'Birth Date']),
        placeOfBirth: normalizeField(row, ['place_of_birth', 'placeOfBirth', 'Place of Birth', 'birthplace']),
        fatherName: normalizeField(row, ['father_name', 'fatherName', 'Father Name', 'Father', 'father']),
        motherMaidenName: normalizeField(row, ['mother_maiden_name', 'motherMaidenName', 'Mother Maiden Name', 'Mother', 'mother']),
        baptismDate: normalizeDate(row, ['baptism_date', 'baptismDate', 'Baptism Date', 'Date of Baptism']),
        baptismChurch: normalizeField(row, ['baptism_church', 'baptismChurch', 'Baptism Church', 'Church of Baptism']),
        baptismChurchCity: normalizeField(row, ['baptism_church_city', 'baptismChurchCity', 'Baptism City']),
        residence: normalizeField(row, ['residence', 'Residence', 'address', 'Address', 'current_address']),
        sacramentDate: normalizeDate(row, ['sacrament_date', 'sacramentDate', 'Date', 'date', 'Event Date']),
        sponsor: normalizeField(row, ['sponsor', 'Sponsor', 'sponsors', 'Sponsors']),
        confirmationName: normalizeField(row, ['confirmation_name', 'confirmationName', 'Confirmation Name', 'Saint Name']),
        errors: [],
      };

      // Validate required fields
      if (!mapped.firstName) mapped.errors.push('First name is required');
      if (!mapped.lastName) mapped.errors.push('Last name is required');
      if (!mapped.sacramentDate) mapped.errors.push('Sacrament date is required');
      if (!mapped.dateOfBirth) mapped.errors.push('Date of birth is required');

      return mapped;
    });

    // Check for existing persons
    const enrichedData = mappedData.map(row => {
      if (row.firstName && row.lastName && row.dateOfBirth) {
        const existing = db.prepare(`
          SELECT id, first_name, last_name, date_of_birth
          FROM persons
          WHERE first_name = ? AND last_name = ? AND date_of_birth = ?
        `).get(row.firstName, row.lastName, row.dateOfBirth);

        return {
          ...row,
          existingPersonId: existing ? (existing as any).id : null,
          isNewPerson: !existing,
        };
      }
      return { ...row, existingPersonId: null, isNewPerson: true };
    });

    res.json({
      totalRows: enrichedData.length,
      validRows: enrichedData.filter(r => r.errors.length === 0).length,
      invalidRows: enrichedData.filter(r => r.errors.length > 0).length,
      newPersons: enrichedData.filter(r => r.isNewPerson && r.errors.length === 0).length,
      existingPersons: enrichedData.filter(r => !r.isNewPerson && r.errors.length === 0).length,
      data: enrichedData,
    });
  } catch (error) {
    console.error('Error previewing import:', error);
    res.status(500).json({ error: 'Failed to parse file' });
  }
});

// Execute import
router.post('/execute', upload.single('file'), (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const { sacramentType, church, churchCity, minister, ministerType } = req.body;
    if (!sacramentType || !church || !minister || !ministerType) {
      return res.status(400).json({ error: 'Sacrament type, church, minister, and minister type are required' });
    }

    const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const data = XLSX.utils.sheet_to_json(sheet) as any[];

    const now = new Date().toISOString();
    const results = {
      created: 0,
      updated: 0,
      errors: [] as { row: number; error: string }[],
    };

    // Get our parish
    const ourParish = db.prepare('SELECT * FROM parishes WHERE is_on_platform = 1 LIMIT 1').get() as any;

    for (let i = 0; i < data.length; i++) {
      const row = data[i];
      const rowNumber = i + 2;

      try {
        const mappedRow = {
          firstName: normalizeField(row, ['first_name', 'firstName', 'First Name', 'first', 'First']),
          middleName: normalizeField(row, ['middle_name', 'middleName', 'Middle Name', 'middle', 'Middle']),
          lastName: normalizeField(row, ['last_name', 'lastName', 'Last Name', 'last', 'Last']),
          dateOfBirth: normalizeDate(row, ['date_of_birth', 'dateOfBirth', 'Date of Birth', 'DOB', 'dob', 'Birth Date']),
          placeOfBirth: normalizeField(row, ['place_of_birth', 'placeOfBirth', 'Place of Birth', 'birthplace']) || '',
          fatherName: normalizeField(row, ['father_name', 'fatherName', 'Father Name', 'Father', 'father']) || '',
          motherMaidenName: normalizeField(row, ['mother_maiden_name', 'motherMaidenName', 'Mother Maiden Name', 'Mother', 'mother']) || '',
          baptismDate: normalizeDate(row, ['baptism_date', 'baptismDate', 'Baptism Date', 'Date of Baptism']),
          baptismChurch: normalizeField(row, ['baptism_church', 'baptismChurch', 'Baptism Church', 'Church of Baptism']),
          baptismChurchCity: normalizeField(row, ['baptism_church_city', 'baptismChurchCity', 'Baptism City']),
          residence: normalizeField(row, ['residence', 'Residence', 'address', 'Address', 'current_address']),
          sacramentDate: normalizeDate(row, ['sacrament_date', 'sacramentDate', 'Date', 'date', 'Event Date']),
          sponsor: normalizeField(row, ['sponsor', 'Sponsor', 'sponsors', 'Sponsors']),
          confirmationName: normalizeField(row, ['confirmation_name', 'confirmationName', 'Confirmation Name', 'Saint Name']),
        };

        if (!mappedRow.firstName || !mappedRow.lastName || !mappedRow.sacramentDate || !mappedRow.dateOfBirth) {
          results.errors.push({ row: rowNumber, error: 'Missing required fields' });
          continue;
        }

        // Find or create person
        let person = db.prepare(`
          SELECT * FROM persons
          WHERE first_name = ? AND last_name = ? AND date_of_birth = ?
        `).get(mappedRow.firstName, mappedRow.lastName, mappedRow.dateOfBirth) as any;

        let personId: string;
        let isBaptizedHere = false;

        if (person) {
          personId = person.id;
          isBaptizedHere = !!person.is_baptized_here;
        } else {
          // Create new person
          personId = uuidv4();

          // Check if baptized at our parish
          if (ourParish && mappedRow.baptismChurch === ourParish.name) {
            isBaptizedHere = true;
          }

          db.prepare(`
            INSERT INTO persons (
              id, first_name, middle_name, last_name,
              date_of_birth, place_of_birth, father_name, mother_maiden_name,
              current_address, baptism_date, baptism_church, baptism_church_city,
              is_baptized_here, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            personId,
            mappedRow.firstName,
            mappedRow.middleName || null,
            mappedRow.lastName,
            mappedRow.dateOfBirth,
            mappedRow.placeOfBirth,
            mappedRow.fatherName,
            mappedRow.motherMaidenName,
            mappedRow.residence || null,
            mappedRow.baptismDate || null,
            mappedRow.baptismChurch || null,
            mappedRow.baptismChurchCity || null,
            isBaptizedHere ? 1 : 0,
            now,
            now
          );

          results.created++;
        }

        // Create sacramental event
        const eventId = uuidv4();
        const entryNumber = getNextEntryNumber(sacramentType);

        const details: any = {
          residence: mappedRow.residence,
        };

        if (sacramentType === 'confirmation') {
          details.confirmationName = mappedRow.confirmationName;
          details.sponsor = mappedRow.sponsor;

          // Update person's confirmation name
          if (mappedRow.confirmationName) {
            db.prepare(`
              UPDATE persons SET confirmation_name = ?, updated_at = ? WHERE id = ?
            `).run(mappedRow.confirmationName, now, personId);
          }
        } else if (sacramentType === 'first_communion') {
          // Calculate age at first communion
          const birthDate = new Date(mappedRow.dateOfBirth);
          const eventDate = new Date(mappedRow.sacramentDate);
          let age = eventDate.getFullYear() - birthDate.getFullYear();
          const monthDiff = eventDate.getMonth() - birthDate.getMonth();
          if (monthDiff < 0 || (monthDiff === 0 && eventDate.getDate() < birthDate.getDate())) {
            age--;
          }
          details.age = age;
        }

        db.prepare(`
          INSERT INTO sacramental_events (
            id, person_id, sacrament_type, date, church, church_city,
            parish_id, minister, minister_type, entry_number, details,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          eventId,
          personId,
          sacramentType,
          mappedRow.sacramentDate,
          church,
          churchCity || null,
          ourParish ? ourParish.id : null,
          minister,
          ministerType,
          entryNumber,
          JSON.stringify(details),
          now,
          now
        );

        // Create notification if needed
        if (!isBaptizedHere && mappedRow.baptismChurch && ourParish) {
          const notificationId = uuidv4();
          const eventDetails = JSON.stringify({
            personName: `${mappedRow.firstName} ${mappedRow.lastName}`,
            sacramentType,
            date: mappedRow.sacramentDate,
            church,
            minister,
            entryNumber,
          });

          db.prepare(`
            INSERT INTO notifications (
              id, sending_parish_id, receiving_parish_name,
              person_id, sacramental_event_id, sacrament_type, event_date,
              event_details, status, method, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'paper', datetime('now'), datetime('now'))
          `).run(
            notificationId,
            ourParish.id,
            `${mappedRow.baptismChurch}${mappedRow.baptismChurchCity ? ', ' + mappedRow.baptismChurchCity : ''}`,
            personId,
            eventId,
            sacramentType,
            mappedRow.sacramentDate,
            eventDetails
          );
        }

        if (!person) {
          results.created++;
        } else {
          results.updated++;
        }
      } catch (err: any) {
        results.errors.push({ row: rowNumber, error: err.message });
      }
    }

    res.json({
      success: true,
      totalProcessed: data.length,
      personsCreated: results.created,
      eventsCreated: results.created + results.updated - results.errors.length,
      errors: results.errors,
    });
  } catch (error) {
    console.error('Error executing import:', error);
    res.status(500).json({ error: 'Failed to execute import' });
  }
});

// Get sample CSV template
router.get('/template/:sacramentType', (req: Request, res: Response) => {
  const { sacramentType } = req.params;

  let headers: string[];
  let sampleRow: string[];

  switch (sacramentType) {
    case 'first_communion':
      headers = ['First Name', 'Middle Name', 'Last Name', 'Date of Birth', 'Baptism Date', 'Baptism Church', 'Baptism City', 'Residence', 'Date'];
      sampleRow = ['John', 'Michael', 'Smith', '2018-05-15', '2018-07-20', 'St. Mary Church', 'Austin', '123 Main St, Austin, TX', '2026-05-01'];
      break;
    case 'confirmation':
      headers = ['First Name', 'Middle Name', 'Last Name', 'Date of Birth', 'Baptism Date', 'Baptism Church', 'Baptism City', 'Confirmation Name', 'Sponsor', 'Residence', 'Date'];
      sampleRow = ['Jane', 'Marie', 'Doe', '2010-03-22', '2010-06-15', 'St. Patrick Church', 'Dallas', 'Theresa', 'Mary Johnson', '456 Oak Ave, Austin, TX', '2026-04-15'];
      break;
    case 'baptism':
      headers = ['First Name', 'Middle Name', 'Last Name', 'Date of Birth', 'Place of Birth', 'Father Name', 'Mother Maiden Name', 'Sponsors', 'Date'];
      sampleRow = ['Baby', 'Grace', 'Williams', '2026-01-10', 'Austin, TX', 'Robert Williams', 'Sarah Johnson', 'Michael & Lisa Brown', '2026-02-15'];
      break;
    default:
      headers = ['First Name', 'Middle Name', 'Last Name', 'Date of Birth', 'Date'];
      sampleRow = ['John', 'Michael', 'Smith', '2000-01-01', '2026-01-01'];
  }

  const csv = [headers.join(','), sampleRow.join(',')].join('\n');

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${sacramentType}_import_template.csv"`);
  res.send(csv);
});

// Helper functions
function normalizeField(row: any, possibleNames: string[]): string | undefined {
  for (const name of possibleNames) {
    if (row[name] !== undefined && row[name] !== null && row[name] !== '') {
      return String(row[name]).trim();
    }
  }
  return undefined;
}

function normalizeDate(row: any, possibleNames: string[]): string | undefined {
  const value = normalizeField(row, possibleNames);
  if (!value) return undefined;

  // Handle Excel date serial numbers
  if (typeof value === 'number' || /^\d+$/.test(value)) {
    const serial = typeof value === 'number' ? value : parseInt(value);
    const date = new Date((serial - 25569) * 86400 * 1000);
    return date.toISOString().split('T')[0];
  }

  // Try to parse various date formats
  const date = new Date(value);
  if (!isNaN(date.getTime())) {
    return date.toISOString().split('T')[0];
  }

  // Handle MM/DD/YYYY format
  const parts = value.split('/');
  if (parts.length === 3) {
    const month = parseInt(parts[0]);
    const day = parseInt(parts[1]);
    const year = parseInt(parts[2]);
    if (month && day && year) {
      const fullYear = year < 100 ? (year > 50 ? 1900 + year : 2000 + year) : year;
      return `${fullYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  return value;
}

export default router;
