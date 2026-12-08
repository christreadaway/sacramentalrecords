// Types for scanned register books (document uploads and the review list) and for the
// CSV/Excel import, matching the server responses in routes/document-ingestion.ts and
// routes/import.ts.

export type RegisterType = 'baptism' | 'first_communion' | 'confirmation' | 'marriage' | 'death';

export const REGISTER_OPTIONS: { value: RegisterType; label: string }[] = [
  { value: 'baptism', label: 'Baptism register' },
  { value: 'first_communion', label: 'First Communion register' },
  { value: 'confirmation', label: 'Confirmation register' },
  { value: 'marriage', label: 'Marriage register' },
  { value: 'death', label: 'Death / Funeral register' },
];

/** Languages the page reader understands. Old registers are often in Latin or Spanish. */
export const READING_LANGUAGE_OPTIONS: { value: string; label: string }[] = [
  { value: 'eng', label: 'English' },
  { value: 'spa', label: 'Spanish' },
  { value: 'lat', label: 'Latin' },
  { value: 'eng+spa', label: 'English and Spanish' },
  { value: 'eng+lat', label: 'English and Latin' },
  { value: 'spa+lat', label: 'Spanish and Latin' },
  { value: 'eng+spa+lat', label: 'English, Spanish and Latin' },
  { value: 'fra', label: 'French' },
  { value: 'ita', label: 'Italian' },
  { value: 'por', label: 'Portuguese' },
  { value: 'deu', label: 'German' },
  { value: 'pol', label: 'Polish' },
];

export type UploadStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface DocumentUploadItem {
  id: string;
  registerType: RegisterType;
  originalFilename: string;
  fileType: 'pdf' | 'png' | 'jpeg' | 'tiff' | null;
  mimeType: string | null;
  fileSize: number;
  pageCount: number | null;
  pagesProcessed: number;
  firstPageDate: string | null;
  lastPageDate: string | null;
  firstEntryNumber: string | null;
  lastEntryNumber: string | null;
  bookVolume: string | null;
  bookYears: string | null;
  description: string | null;
  ocrLanguage: string;
  status: UploadStatus;
  processingStartedAt: string | null;
  processingCompletedAt: string | null;
  itemsPending: number;
  itemsSkipped: number;
  recordsCreated: number;
  errorMessage: string | null;
  uploaderName: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Suggestions read from the page text (only fields that were found). */
export interface ExtractedEntry {
  firstName?: string;
  middleName?: string;
  lastName?: string;
  dateOfBirth?: string;
  placeOfBirth?: string;
  fatherName?: string;
  motherMaidenName?: string;
  date?: string;
  dateText?: string;
  minister?: string;
  entryNumber?: string;
  sponsors?: string;
  confirmationName?: string;
  spouseName?: string;
  witnesses?: string;
  burialDate?: string;
  burialPlace?: string;
}

export type ReviewStatus = 'pending' | 'skipped' | 'created_record' | 'resolved';

export interface ReviewItem {
  id: string;
  documentUploadId: string;
  pageNumber: number;
  entryNumberOnPage: string | null;
  registerType: RegisterType;
  rawOcrText: string | null;
  textSource: 'text' | 'ocr';
  confidenceScore: number | null;
  extractedData: ExtractedEntry;
  flaggedFields: string[];
  flagReason: 'low_confidence' | 'illegible' | 'incomplete' | 'validation_error' | 'manual_review';
  status: ReviewStatus;
  reviewedAt: string | null;
  correctedData: Partial<ReviewForm> | null;
  personId: string | null;
  personName: string | null;
  sacramentalEventId: string | null;
  entryNumber: string | null;
  eventDate: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  originalFilename: string;
  uploadFileType: 'pdf' | 'png' | 'jpeg' | 'tiff' | null;
  uploadPageCount: number | null;
  uploadStatus: UploadStatus;
  bookVolume: string | null;
  bookYears: string | null;
}

export interface ReviewStats {
  pending: number;
  createdRecords: number;
  skipped: number;
  byRegisterType: { registerType: RegisterType; count: number }[];
  processingUploads: number;
  pendingUploads: number;
  failedUploads: number;
  completedUploads: number;
}

export interface Paged<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

/** Everything the review form edits. Dates are kept as typed; converted on save. */
export interface ReviewForm {
  firstName: string;
  middleName: string;
  lastName: string;
  maidenName: string;
  dateOfBirth: string;
  placeOfBirth: string;
  fatherName: string;
  motherMaidenName: string;
  baptizedHere: boolean;
  baptismChurch: string;
  baptismChurchCity: string;
  date: string;
  church: string;
  churchCity: string;
  minister: string;
  ministerNotLegible: boolean;
  ministerType: 'priest' | 'deacon' | 'bishop';
  entryNumber: string;
  sponsors: string;
  confirmationName: string;
  spouseName: string;
  witnesses: string;
  burialDate: string;
  burialPlace: string;
  remarks: string;
  sendNotice: boolean;
}

export interface CreateRecordResult {
  personId: string;
  eventId: string;
  entryNumber: string;
  personCreated: boolean;
  personName: string;
  warnings: string[];
  notificationIds: string[];
  item: ReviewItem;
}

export interface DuplicateCandidate {
  id: string;
  name: string;
  dateOfBirth: string | null;
  baptismDate: string | null;
}

// ---------------------------------------------------------------- CSV / Excel import

export interface ImportPreviewRow {
  rowNumber: number;
  firstName: string | null;
  middleName: string | null;
  lastName: string | null;
  dateOfBirth: string | null;
  sacramentDate: string | null;
  entryNumber: string | null;
  /** Minister from the file, when it has a Minister column */
  minister: string | null;
  errors: string[];
  warnings: string[];
  existingPersonId: string | null;
  isNewPerson: boolean;
  willImport: boolean;
  duplicate: boolean;
}

export interface ImportPreview {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  newPersons: number;
  existingPersons: number;
  ignoredColumns: string[];
  data: ImportPreviewRow[];
}

export interface ImportResult {
  totalRows: number;
  personsCreated: number;
  personsMatched: number;
  eventsCreated: number;
  notificationsCreated: number;
  skipped: { row: number; error: string }[];
  warnings: string[];
}

// ---------------------------------------------------------------- dates as people type them

const MONTH_PREFIXES: Record<string, number> = {
  jan: 1, ene: 1, ian: 1, feb: 2, mar: 3, apr: 4, abr: 4, may: 5, mai: 5, jun: 6, iun: 6,
  jul: 7, iul: 7, aug: 8, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dec: 12, dic: 12,
};

function validIso(y: number, m: number, d: number): string | null {
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function monthFromWord(word: string): number | null {
  const key = word.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]/g, '').slice(0, 3);
  return MONTH_PREFIXES[key] ?? null;
}

/**
 * Convert a typed date to YYYY-MM-DD. Accepts 1952-05-14, 5/14/1952, 5/14/52 (19YY when 20YY
 * would be in the future), "May 14 1952", "May 14, 1952", "14 May 1952" (also Spanish and Latin
 * month names). Returns null for anything it cannot read safely. Mirrors server/services/date-parse.ts.
 */
export function parseTypedDate(input: string, today: string = new Date().toISOString().slice(0, 10)): string | null {
  const text = input.trim().replace(/\s+/g, ' ');
  if (!text) return null;
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
  if (m) return validIso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(text);
  if (m) {
    let year = +m[3];
    if (m[3].length === 2) {
      const as20 = validIso(2000 + year, +m[1], +m[2]);
      year = as20 && as20 <= today ? 2000 + year : 1900 + year;
    }
    return validIso(year, +m[1], +m[2]);
  }
  m = /^([A-Za-zÀ-ſ]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/.exec(text);
  if (m) {
    const month = monthFromWord(m[1]);
    return month ? validIso(+m[3], month, +m[2]) : null;
  }
  m = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+(?:de\s+)?([A-Za-zÀ-ſ]+)\.?,?[\s-]+(?:de\s+)?(\d{4})$/.exec(text);
  if (m) {
    const month = monthFromWord(m[2]);
    return month ? validIso(+m[3], month, +m[1]) : null;
  }
  return null;
}
