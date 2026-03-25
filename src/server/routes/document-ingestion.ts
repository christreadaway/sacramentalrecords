import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import db from '../db/index.js';

const router = Router();

// Configure multer for PDF uploads
const uploadDir = path.join(process.cwd(), 'uploads', 'documents');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueId = uuidv4();
    const ext = path.extname(file.originalname);
    cb(null, `${uniqueId}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 }, // 100MB limit
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['application/pdf', 'image/png', 'image/jpeg', 'image/tiff'];
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only PDF and image files are allowed.'));
    }
  },
});

// Get all document uploads for the parish
router.get('/uploads', (req: Request, res: Response) => {
  try {
    const { status, registerType, page = '1', limit = '20' } = req.query;
    const offset = (parseInt(page as string) - 1) * parseInt(limit as string);

    const ourParish = db.prepare('SELECT * FROM parishes WHERE is_on_platform = 1 LIMIT 1').get() as any;
    if (!ourParish) {
      return res.status(400).json({ error: 'No parish configured' });
    }

    let query = `
      SELECT d.*, u.first_name as uploader_first_name, u.last_name as uploader_last_name
      FROM document_uploads d
      LEFT JOIN users u ON d.uploaded_by_user_id = u.id
      WHERE d.parish_id = ?
    `;
    let countQuery = `SELECT COUNT(*) as total FROM document_uploads WHERE parish_id = ?`;
    const params: any[] = [ourParish.id];

    if (status) {
      query += ` AND d.status = ?`;
      countQuery += ` AND status = ?`;
      params.push(status);
    }

    if (registerType) {
      query += ` AND d.register_type = ?`;
      countQuery += ` AND register_type = ?`;
      params.push(registerType);
    }

    query += ` ORDER BY d.created_at DESC LIMIT ? OFFSET ?`;

    const countResult = db.prepare(countQuery).get(...params) as { total: number };
    const uploads = db.prepare(query).all(...params, parseInt(limit as string), offset);

    res.json({
      data: uploads.map(mapUploadFromDb),
      total: countResult.total,
      page: parseInt(page as string),
      limit: parseInt(limit as string),
    });
  } catch (error) {
    console.error('Error fetching document uploads:', error);
    res.status(500).json({ error: 'Failed to fetch document uploads' });
  }
});

// Get single document upload with review queue items
router.get('/uploads/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const upload = db.prepare(`
      SELECT d.*, u.first_name as uploader_first_name, u.last_name as uploader_last_name
      FROM document_uploads d
      LEFT JOIN users u ON d.uploaded_by_user_id = u.id
      WHERE d.id = ?
    `).get(id);

    if (!upload) {
      return res.status(404).json({ error: 'Document upload not found' });
    }

    const reviewItems = db.prepare(`
      SELECT * FROM ocr_review_queue
      WHERE document_upload_id = ?
      ORDER BY page_number ASC, entry_number_on_page ASC
    `).all(id);

    res.json({
      upload: mapUploadFromDb(upload),
      reviewItems: reviewItems.map(mapReviewItemFromDb),
    });
  } catch (error) {
    console.error('Error fetching document upload:', error);
    res.status(500).json({ error: 'Failed to fetch document upload' });
  }
});

// Upload a new document
router.post('/uploads', upload.single('document'), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const {
      registerType,
      firstPageDate,
      lastPageDate,
      firstEntryNumber,
      lastEntryNumber,
      bookVolume,
      bookYears,
      description,
    } = req.body;

    if (!registerType || !['baptism', 'first_communion', 'confirmation', 'marriage', 'death'].includes(registerType)) {
      // Clean up uploaded file
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: 'Valid register type is required' });
    }

    const ourParish = db.prepare('SELECT * FROM parishes WHERE is_on_platform = 1 LIMIT 1').get() as any;
    if (!ourParish) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: 'No parish configured' });
    }

    const id = uuidv4();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO document_uploads (
        id, parish_id, uploaded_by_user_id, register_type,
        filename, original_filename, file_path, file_size,
        first_page_date, last_page_date, first_entry_number, last_entry_number,
        book_volume, book_years, description, status,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
    `).run(
      id,
      ourParish.id,
      '', // TODO: get from auth context
      registerType,
      req.file.filename,
      req.file.originalname,
      req.file.path,
      req.file.size,
      firstPageDate || null,
      lastPageDate || null,
      firstEntryNumber || null,
      lastEntryNumber || null,
      bookVolume || null,
      bookYears || null,
      description || null,
      now,
      now
    );

    const created = db.prepare('SELECT * FROM document_uploads WHERE id = ?').get(id);
    res.status(201).json(mapUploadFromDb(created));
  } catch (error) {
    console.error('Error uploading document:', error);
    if (req.file) {
      try {
        fs.unlinkSync(req.file.path);
      } catch {}
    }
    res.status(500).json({ error: 'Failed to upload document' });
  }
});

// Start OCR processing for a document
router.post('/uploads/:id/process', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const now = new Date().toISOString();

    const upload = db.prepare('SELECT * FROM document_uploads WHERE id = ?').get(id) as any;
    if (!upload) {
      return res.status(404).json({ error: 'Document upload not found' });
    }

    if (upload.status !== 'pending' && upload.status !== 'failed') {
      return res.status(400).json({ error: 'Document is already being processed or completed' });
    }

    // Update status to processing
    db.prepare(`
      UPDATE document_uploads
      SET status = 'processing', processing_started_at = ?, updated_at = ?
      WHERE id = ?
    `).run(now, now, id);

    // Start async OCR processing
    processDocument(id, upload.file_path, upload.register_type)
      .then(() => console.log(`Document ${id} processing completed`))
      .catch((error) => {
        console.error(`Document ${id} processing failed:`, error);
        db.prepare(`
          UPDATE document_uploads
          SET status = 'failed', error_message = ?, updated_at = datetime('now')
          WHERE id = ?
        `).run(error.message, id);
      });

    res.json({ message: 'OCR processing started', uploadId: id });
  } catch (error) {
    console.error('Error starting OCR processing:', error);
    res.status(500).json({ error: 'Failed to start OCR processing' });
  }
});

// Get OCR review queue
router.get('/review-queue', (req: Request, res: Response) => {
  try {
    const { status = 'pending', registerType, uploadId, page = '1', limit = '20' } = req.query;
    const offset = (parseInt(page as string) - 1) * parseInt(limit as string);

    let query = `
      SELECT r.*, d.original_filename, d.register_type as upload_register_type,
        d.book_volume, d.book_years
      FROM ocr_review_queue r
      JOIN document_uploads d ON r.document_upload_id = d.id
      WHERE 1=1
    `;
    let countQuery = `
      SELECT COUNT(*) as total FROM ocr_review_queue r
      JOIN document_uploads d ON r.document_upload_id = d.id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (status) {
      query += ` AND r.status = ?`;
      countQuery += ` AND r.status = ?`;
      params.push(status);
    }

    if (registerType) {
      query += ` AND r.register_type = ?`;
      countQuery += ` AND r.register_type = ?`;
      params.push(registerType);
    }

    if (uploadId) {
      query += ` AND r.document_upload_id = ?`;
      countQuery += ` AND r.document_upload_id = ?`;
      params.push(uploadId);
    }

    query += ` ORDER BY r.created_at ASC LIMIT ? OFFSET ?`;

    const countResult = db.prepare(countQuery).get(...params) as { total: number };
    const items = db.prepare(query).all(...params, parseInt(limit as string), offset);

    res.json({
      data: items.map(mapReviewItemFromDb),
      total: countResult.total,
      page: parseInt(page as string),
      limit: parseInt(limit as string),
    });
  } catch (error) {
    console.error('Error fetching review queue:', error);
    res.status(500).json({ error: 'Failed to fetch review queue' });
  }
});

// Get single review queue item
router.get('/review-queue/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const item = db.prepare(`
      SELECT r.*, d.original_filename, d.register_type as upload_register_type,
        d.book_volume, d.book_years, d.file_path
      FROM ocr_review_queue r
      JOIN document_uploads d ON r.document_upload_id = d.id
      WHERE r.id = ?
    `).get(id);

    if (!item) {
      return res.status(404).json({ error: 'Review item not found' });
    }

    res.json(mapReviewItemFromDb(item));
  } catch (error) {
    console.error('Error fetching review item:', error);
    res.status(500).json({ error: 'Failed to fetch review item' });
  }
});

// Update review queue item with corrections
router.put('/review-queue/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { correctedData, notes, status } = req.body;
    const now = new Date().toISOString();

    const existing = db.prepare('SELECT * FROM ocr_review_queue WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Review item not found' });
    }

    db.prepare(`
      UPDATE ocr_review_queue
      SET corrected_data = ?, notes = ?, status = ?, reviewed_at = ?, updated_at = ?
      WHERE id = ?
    `).run(
      JSON.stringify(correctedData),
      notes || null,
      status || 'in_review',
      now,
      now,
      id
    );

    const updated = db.prepare(`
      SELECT r.*, d.original_filename, d.register_type as upload_register_type,
        d.book_volume, d.book_years
      FROM ocr_review_queue r
      JOIN document_uploads d ON r.document_upload_id = d.id
      WHERE r.id = ?
    `).get(id);

    res.json(mapReviewItemFromDb(updated));
  } catch (error) {
    console.error('Error updating review item:', error);
    res.status(500).json({ error: 'Failed to update review item' });
  }
});

// Create person/sacrament record from review item
router.post('/review-queue/:id/create-record', (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { personData, eventData } = req.body;
    const now = new Date().toISOString();

    const item = db.prepare('SELECT * FROM ocr_review_queue WHERE id = ?').get(id) as any;
    if (!item) {
      return res.status(404).json({ error: 'Review item not found' });
    }

    // Start transaction
    const transaction = db.transaction(() => {
      // Create or find person
      let personId = personData.existingPersonId;

      if (!personId) {
        personId = uuidv4();
        db.prepare(`
          INSERT INTO persons (
            id, first_name, middle_name, last_name, maiden_name,
            date_of_birth, place_of_birth, father_name, mother_maiden_name,
            baptism_date, baptism_church, baptism_minister, baptism_sponsors,
            is_baptized_here, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          personId,
          personData.firstName,
          personData.middleName || null,
          personData.lastName,
          personData.maidenName || null,
          personData.dateOfBirth || null,
          personData.placeOfBirth || null,
          personData.fatherName || null,
          personData.motherMaidenName || null,
          personData.baptismDate || null,
          personData.baptismChurch || null,
          personData.baptismMinister || null,
          personData.baptismSponsors || null,
          personData.isBaptizedHere ? 1 : 0,
          `[OCR Import] ${now}`,
          now,
          now
        );
      }

      // Create sacramental event
      const eventId = uuidv4();
      db.prepare(`
        INSERT INTO sacramental_events (
          id, person_id, sacrament_type, date, church, church_city,
          minister, minister_type, entry_number, details, remarks,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        eventId,
        personId,
        item.register_type,
        eventData.date,
        eventData.church || null,
        eventData.churchCity || null,
        eventData.minister || null,
        eventData.ministerType || 'priest',
        eventData.entryNumber || null,
        JSON.stringify(eventData.details || {}),
        `[OCR Import from ${item.document_upload_id}]`,
        now,
        now
      );

      // Update review item status
      db.prepare(`
        UPDATE ocr_review_queue
        SET status = 'created_record', person_id = ?, sacramental_event_id = ?,
          reviewed_at = ?, updated_at = ?
        WHERE id = ?
      `).run(personId, eventId, now, now, id);

      // Update document upload counts
      db.prepare(`
        UPDATE document_uploads
        SET records_extracted = records_extracted + 1,
          records_flagged = records_flagged - 1,
          updated_at = ?
        WHERE id = ?
      `).run(now, item.document_upload_id);

      return { personId, eventId };
    });

    const result = transaction();
    res.json({ success: true, ...result });
  } catch (error) {
    console.error('Error creating record from review item:', error);
    res.status(500).json({ error: 'Failed to create record' });
  }
});

// Skip/dismiss a review item
router.post('/review-queue/:id/skip', (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const now = new Date().toISOString();

    const existing = db.prepare('SELECT * FROM ocr_review_queue WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Review item not found' });
    }

    db.prepare(`
      UPDATE ocr_review_queue
      SET status = 'skipped', notes = COALESCE(notes || '\n', '') || ?, reviewed_at = ?, updated_at = ?
      WHERE id = ?
    `).run(`[Skipped: ${reason || 'No reason provided'}]`, now, now, id);

    res.json({ success: true });
  } catch (error) {
    console.error('Error skipping review item:', error);
    res.status(500).json({ error: 'Failed to skip review item' });
  }
});

// Get review queue stats
router.get('/stats', (req: Request, res: Response) => {
  try {
    const stats = {
      pending: (db.prepare(`SELECT COUNT(*) as count FROM ocr_review_queue WHERE status = 'pending'`).get() as any).count,
      inReview: (db.prepare(`SELECT COUNT(*) as count FROM ocr_review_queue WHERE status = 'in_review'`).get() as any).count,
      resolved: (db.prepare(`SELECT COUNT(*) as count FROM ocr_review_queue WHERE status = 'resolved'`).get() as any).count,
      createdRecords: (db.prepare(`SELECT COUNT(*) as count FROM ocr_review_queue WHERE status = 'created_record'`).get() as any).count,
      skipped: (db.prepare(`SELECT COUNT(*) as count FROM ocr_review_queue WHERE status = 'skipped'`).get() as any).count,
      byRegisterType: db.prepare(`
        SELECT register_type, COUNT(*) as count
        FROM ocr_review_queue
        WHERE status = 'pending'
        GROUP BY register_type
      `).all(),
      processingUploads: (db.prepare(`SELECT COUNT(*) as count FROM document_uploads WHERE status = 'processing'`).get() as any).count,
      pendingUploads: (db.prepare(`SELECT COUNT(*) as count FROM document_uploads WHERE status = 'pending'`).get() as any).count,
    };

    res.json(stats);
  } catch (error) {
    console.error('Error fetching stats:', error);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// OCR Processing Function (async)
async function processDocument(uploadId: string, filePath: string, registerType: string): Promise<void> {
  const Tesseract = await import('tesseract.js');
  const pdfParse = await import('pdf-parse');
  const sharp = await import('sharp');
  const { PDFDocument } = await import('pdf-lib');

  const now = new Date().toISOString();
  let pageCount = 0;
  let recordsExtracted = 0;
  let recordsFlagged = 0;

  try {
    const fileBuffer = fs.readFileSync(filePath);
    const isPdf = filePath.toLowerCase().endsWith('.pdf');

    if (isPdf) {
      // Parse PDF to get text and page count
      const pdfData = await pdfParse.default(fileBuffer);
      pageCount = pdfData.numpages;

      // Load PDF for image extraction
      const pdfDoc = await PDFDocument.load(fileBuffer);
      const pages = pdfDoc.getPages();

      // Process each page
      for (let i = 0; i < pages.length; i++) {
        await processPage(uploadId, registerType, i + 1, pdfData.text, Tesseract);
        recordsFlagged++;
      }
    } else {
      // Process as single image
      pageCount = 1;
      const result = await Tesseract.default.recognize(filePath, 'eng', {
        logger: (m: any) => console.log(m),
      });

      await processPage(uploadId, registerType, 1, result.data.text, Tesseract, result.data.confidence);
      recordsFlagged++;
    }

    // Update document status
    db.prepare(`
      UPDATE document_uploads
      SET status = 'completed', page_count = ?, records_extracted = ?, records_flagged = ?,
        processing_completed_at = ?, updated_at = ?
      WHERE id = ?
    `).run(pageCount, recordsExtracted, recordsFlagged, now, now, uploadId);

  } catch (error: any) {
    console.error('OCR processing error:', error);
    throw error;
  }
}

async function processPage(
  uploadId: string,
  registerType: string,
  pageNumber: number,
  ocrText: string,
  Tesseract: any,
  confidence: number = 0
): Promise<void> {
  const id = uuidv4();
  const now = new Date().toISOString();

  // Parse the OCR text to extract potential records
  const extractedData = parseOcrText(ocrText, registerType);

  // Determine flag reason based on confidence and data completeness
  let flagReason = 'manual_review';
  if (confidence > 0 && confidence < 60) {
    flagReason = 'low_confidence';
  } else if (!extractedData.firstName || !extractedData.lastName) {
    flagReason = 'incomplete';
  } else if (!extractedData.date) {
    flagReason = 'validation_error';
  }

  // Identify which fields need review
  const flaggedFields = [];
  if (!extractedData.firstName) flaggedFields.push('firstName');
  if (!extractedData.lastName) flaggedFields.push('lastName');
  if (!extractedData.date) flaggedFields.push('date');
  if (confidence < 60) flaggedFields.push('allFields');

  db.prepare(`
    INSERT INTO ocr_review_queue (
      id, document_upload_id, page_number, register_type,
      raw_ocr_text, confidence_score, extracted_data, flagged_fields,
      flag_reason, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
  `).run(
    id,
    uploadId,
    pageNumber,
    registerType,
    ocrText,
    confidence,
    JSON.stringify(extractedData),
    JSON.stringify(flaggedFields),
    flagReason,
    now,
    now
  );
}

function parseOcrText(text: string, registerType: string): any {
  // Basic parsing - extract common patterns
  const lines = text.split('\n').filter(l => l.trim());
  const extracted: any = {};

  // Try to find date patterns (MM/DD/YYYY, Month DD, YYYY, etc.)
  const datePattern = /(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})|([A-Z][a-z]+\s+\d{1,2},?\s+\d{4})/gi;
  const dates = text.match(datePattern);
  if (dates && dates.length > 0) {
    extracted.date = dates[0];
  }

  // Try to find names (basic heuristic)
  const namePattern = /([A-Z][a-z]+(?:\s+[A-Z]\.?)?\s+[A-Z][a-z]+)/g;
  const names = text.match(namePattern);
  if (names && names.length > 0) {
    const firstFullName = names[0].split(/\s+/);
    extracted.firstName = firstFullName[0];
    extracted.lastName = firstFullName[firstFullName.length - 1];
    if (firstFullName.length > 2) {
      extracted.middleName = firstFullName.slice(1, -1).join(' ');
    }
  }

  // Register-type specific patterns
  if (registerType === 'baptism') {
    const sponsorPattern = /(?:godparent|sponsor|padrino|madrina)s?[:\s]+([A-Za-z\s,]+)/i;
    const sponsorMatch = text.match(sponsorPattern);
    if (sponsorMatch) {
      extracted.sponsors = sponsorMatch[1].trim();
    }
  } else if (registerType === 'marriage') {
    const witnessPattern = /(?:witness|testigo)(?:es|s)?[:\s]+([A-Za-z\s,]+)/i;
    const witnessMatch = text.match(witnessPattern);
    if (witnessMatch) {
      extracted.witnesses = witnessMatch[1].trim();
    }
  } else if (registerType === 'confirmation') {
    const confirmNamePattern = /(?:confirmation\s+name|nombre\s+de\s+confirmaci[oó]n)[:\s]+([A-Za-z]+)/i;
    const confirmMatch = text.match(confirmNamePattern);
    if (confirmMatch) {
      extracted.confirmationName = confirmMatch[1].trim();
    }
  }

  // Try to find minister name
  const ministerPattern = /(?:(?:by|por)\s+(?:Rev\.?|Father|Fr\.?|Deacon|Bishop))?\s*([A-Z][a-z]+(?:\s+[A-Z]\.?)?\s+[A-Z][a-z]+)/i;
  const ministerMatch = text.match(ministerPattern);
  if (ministerMatch && ministerMatch[1] !== extracted.firstName + ' ' + extracted.lastName) {
    extracted.minister = ministerMatch[1];
  }

  extracted.rawText = text;
  return extracted;
}

// Helper functions
function mapUploadFromDb(row: any) {
  return {
    id: row.id,
    parishId: row.parish_id,
    uploadedByUserId: row.uploaded_by_user_id,
    uploaderName: row.uploader_first_name && row.uploader_last_name
      ? `${row.uploader_first_name} ${row.uploader_last_name}`
      : undefined,
    registerType: row.register_type,
    filename: row.filename,
    originalFilename: row.original_filename,
    filePath: row.file_path,
    fileSize: row.file_size,
    pageCount: row.page_count,
    firstPageDate: row.first_page_date,
    lastPageDate: row.last_page_date,
    firstEntryNumber: row.first_entry_number,
    lastEntryNumber: row.last_entry_number,
    bookVolume: row.book_volume,
    bookYears: row.book_years,
    description: row.description,
    status: row.status,
    processingStartedAt: row.processing_started_at,
    processingCompletedAt: row.processing_completed_at,
    recordsExtracted: row.records_extracted,
    recordsFlagged: row.records_flagged,
    errorMessage: row.error_message,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapReviewItemFromDb(row: any) {
  return {
    id: row.id,
    documentUploadId: row.document_upload_id,
    pageNumber: row.page_number,
    entryNumberOnPage: row.entry_number_on_page,
    registerType: row.register_type,
    rawOcrText: row.raw_ocr_text,
    confidenceScore: row.confidence_score,
    extractedData: row.extracted_data ? JSON.parse(row.extracted_data) : null,
    flaggedFields: row.flagged_fields ? JSON.parse(row.flagged_fields) : [],
    flagReason: row.flag_reason,
    imageRegion: row.image_region,
    status: row.status,
    reviewedByUserId: row.reviewed_by_user_id,
    reviewedAt: row.reviewed_at,
    correctedData: row.corrected_data ? JSON.parse(row.corrected_data) : null,
    personId: row.person_id,
    sacramentalEventId: row.sacramental_event_id,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    // From join
    originalFilename: row.original_filename,
    uploadRegisterType: row.upload_register_type,
    bookVolume: row.book_volume,
    bookYears: row.book_years,
    filePath: row.file_path,
  };
}

export default router;
