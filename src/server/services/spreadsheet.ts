// Reading CSV and Excel files for the batch import.
//
// Uses SheetJS 0.20.3 (from the official SheetJS CDN; the npm "xlsx" 0.18 package has
// unfixed security advisories). Every cell is read as written: CSV values are never
// auto-converted, so a date like 5/15/45 reaches our own date rules untouched.
import * as XLSX from 'xlsx';
import * as cptable from 'xlsx/dist/cpexcel.full.mjs';
import { badRequest } from '../lib/http.js';
import { excelSerialToIso, parseFlexibleDate } from './date-parse.js';

// Older .xls files store text in Windows code pages (accented names in Spanish registers)
XLSX.set_cptable(cptable);

export const MAX_IMPORT_ROWS = 5000;

export type ImportField =
  | 'firstName'
  | 'middleName'
  | 'lastName'
  | 'maidenName'
  | 'dateOfBirth'
  | 'placeOfBirth'
  | 'fatherName'
  | 'motherMaidenName'
  | 'baptismDate'
  | 'baptismChurch'
  | 'baptismChurchCity'
  | 'baptizedHere'
  | 'residence'
  | 'sacramentDate'
  | 'sponsors'
  | 'confirmationName'
  | 'spouseName'
  | 'witnesses'
  | 'burialDate'
  | 'burialPlace'
  | 'entryNumber'
  | 'minister'
  | 'remarks';

/** Column headings we recognize, compared lower-case with spaces and punctuation removed. */
const HEADER_ALIASES: Record<ImportField, string[]> = {
  firstName: ['firstname', 'first', 'givenname', 'nombre'],
  middleName: ['middlename', 'middle', 'segundonombre'],
  lastName: ['lastname', 'last', 'surname', 'familyname', 'apellido', 'apellidos'],
  maidenName: ['maidenname'],
  dateOfBirth: ['dateofbirth', 'dob', 'birthdate', 'born', 'fechadenacimiento'],
  placeOfBirth: ['placeofbirth', 'birthplace', 'lugardenacimiento'],
  fatherName: ['fathername', 'father', 'fathersname', 'padre'],
  motherMaidenName: ['mothermaidenname', 'mothersmaidenname', 'mother', 'mothername', 'mothersname', 'madre'],
  baptismDate: ['baptismdate', 'dateofbaptism', 'fechadebautismo'],
  baptismChurch: ['baptismchurch', 'churchofbaptism', 'baptismparish', 'parishofbaptism'],
  baptismChurchCity: ['baptismchurchcity', 'baptismcity', 'cityofbaptism'],
  baptizedHere: ['baptizedhere', 'baptizedatthisparish'],
  residence: ['residence', 'address', 'currentaddress'],
  sacramentDate: [
    'sacramentdate', 'date', 'eventdate', 'dateofsacrament',
    'firstcommuniondate', 'dateoffirstcommunion', 'communiondate',
    'confirmationdate', 'dateofconfirmation',
    'marriagedate', 'dateofmarriage', 'weddingdate',
    'deathdate', 'dateofdeath',
  ],
  sponsors: ['sponsors', 'sponsor', 'godparents', 'godparent', 'padrinos', 'padrino'],
  confirmationName: ['confirmationname', 'saintname'],
  spouseName: ['spousename', 'spouse', 'nameofspouse'],
  witnesses: ['witnesses', 'witness', 'testigos'],
  burialDate: ['burialdate', 'dateofburial'],
  burialPlace: ['burialplace', 'placeofburial', 'cemetery'],
  entryNumber: ['entrynumber', 'entryno', 'entry', 'registernumber', 'number', 'no'],
  minister: ['minister', 'officiant', 'celebrant', 'priest'],
  remarks: ['remarks', 'notes'],
};

export function normalizeHeader(header: string): string {
  return header
    .replace(/^﻿/, '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

const ALIAS_LOOKUP = new Map<string, ImportField>();
for (const [field, aliases] of Object.entries(HEADER_ALIASES) as [ImportField, string[]][]) {
  for (const alias of aliases) ALIAS_LOOKUP.set(alias, field);
}

interface CellValue {
  text: string;
  /** Present for numeric cells (Excel), used for date serials */
  number?: number;
  /** True when Excel formats the numeric cell as a date */
  isDate?: boolean;
  /** Workbook uses the 1904 date system (some Mac files) */
  date1904?: boolean;
}

export interface SheetRow {
  rowNumber: number; // as shown in Excel (header is row 1)
  cells: Partial<Record<ImportField, CellValue>>;
}

export interface ParsedSheet {
  rows: SheetRow[];
  recognizedColumns: ImportField[];
  ignoredColumns: string[];
}

function decodeText(buffer: Buffer): string {
  const utf8 = buffer.toString('utf8');
  // Not valid UTF-8 (for example a CSV saved by older Excel in Windows-1252): read as Latin-1
  return utf8.includes('�') ? buffer.toString('latin1') : utf8;
}

/** Read the first sheet of a CSV/XLS/XLSX file into rows keyed by our field names. */
export function readSpreadsheet(buffer: Buffer): ParsedSheet {
  if (!buffer || buffer.length === 0) throw badRequest('The file is empty.');
  const isZip = buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])); // .xlsx
  const isOle = buffer.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0])); // .xls

  let workbook: XLSX.WorkBook;
  try {
    if (isZip || isOle) {
      workbook = XLSX.read(buffer, { type: 'buffer', cellNF: true, cellDates: false, sheetRows: MAX_IMPORT_ROWS + 2 });
    } else {
      if (buffer.subarray(0, 4096).includes(0)) {
        throw badRequest('This file is not a CSV or Excel spreadsheet.');
      }
      workbook = XLSX.read(decodeText(buffer).replace(/^﻿/, ''), {
        type: 'string',
        raw: true, // keep every CSV value as the text that was typed
        sheetRows: MAX_IMPORT_ROWS + 2,
      });
    }
  } catch (err: any) {
    if (err?.status) throw err;
    throw badRequest('This file could not be read as a spreadsheet. Save it as CSV or Excel (.xlsx) and try again.');
  }

  const sheetName = workbook.SheetNames[0];
  const sheet = sheetName ? workbook.Sheets[sheetName] : undefined;
  if (!sheet || !sheet['!ref']) throw badRequest('The spreadsheet has no rows.');
  const date1904 = !!workbook.Workbook?.WBProps?.date1904;
  const range = XLSX.utils.decode_range(sheet['!ref']);

  const cellAt = (r: number, c: number): CellValue | null => {
    const cell = sheet[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
    if (!cell || cell.v === undefined || cell.v === null) return null;
    if (cell.t === 'n' && typeof cell.v === 'number') {
      const fmt = typeof cell.z === 'string' ? cell.z : '';
      return { text: String(cell.v), number: cell.v, isDate: !!fmt && XLSX.SSF.is_date(fmt), date1904 };
    }
    if (cell.t === 'd' && cell.v instanceof Date) {
      const d = cell.v;
      const iso = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
      return { text: iso };
    }
    if (cell.t === 'b') return { text: cell.v ? 'yes' : 'no' };
    const text = String(cell.v).trim();
    return text ? { text } : null;
  };

  // Headings are in the first row
  const columns = new Map<number, ImportField>();
  const ignoredColumns: string[] = [];
  const headerRow = range.s.r;
  for (let c = range.s.c; c <= range.e.c; c++) {
    const header = cellAt(headerRow, c)?.text;
    if (!header) continue;
    const field = ALIAS_LOOKUP.get(normalizeHeader(header));
    if (field && ![...columns.values()].includes(field)) columns.set(c, field);
    else ignoredColumns.push(header.slice(0, 60));
  }
  if (!columns.size) {
    throw badRequest('No recognizable column headings were found in the first row. Download the template to see the expected headings.');
  }

  const rows: SheetRow[] = [];
  for (let r = headerRow + 1; r <= range.e.r; r++) {
    const cells: SheetRow['cells'] = {};
    let any = false;
    for (const [c, field] of columns) {
      const value = cellAt(r, c);
      if (value) {
        cells[field] = value;
        any = true;
      }
    }
    if (any) rows.push({ rowNumber: r + 1, cells });
  }
  if (rows.length > MAX_IMPORT_ROWS) {
    throw badRequest(`This file has more than ${MAX_IMPORT_ROWS} rows. Split it into smaller files and import them one at a time.`);
  }
  return { rows, recognizedColumns: [...columns.values()], ignoredColumns };
}

export function cellText(row: SheetRow, field: ImportField): string | null {
  const text = row.cells[field]?.text?.trim();
  return text ? text : null;
}

/**
 * Read a date cell. Returns {value} (YYYY-MM-DD or null when empty) or {error}.
 * Accepts YYYY-MM-DD, M/D/YYYY, M/D/YY, month names, and Excel date serial numbers.
 */
export function readDateCell(row: SheetRow, field: ImportField, label: string): { value: string | null; error?: string } {
  const cell = row.cells[field];
  if (!cell || !cell.text.trim()) return { value: null };
  const text = cell.text.trim();
  const help = 'Use YYYY-MM-DD (1952-05-14) or MM/DD/YYYY (05/14/1952).';

  if (cell.number !== undefined) {
    const n = cell.number;
    if (!cell.isDate && Number.isInteger(n) && n >= 1000 && n <= 2100) {
      return { value: null, error: `${label} "${text}" has only a year. ${help}` };
    }
    const iso = excelSerialToIso(n, !!cell.date1904);
    return iso ? { value: iso } : { value: null, error: `${label} "${text}" is not a date we can read. ${help}` };
  }
  // A 5-digit number typed as text is an Excel serial day number (1927 to 2173)
  if (/^\d{5}(\.\d+)?$/.test(text)) {
    const iso = excelSerialToIso(Number(text));
    if (iso) return { value: iso };
  }
  const iso = parseFlexibleDate(text);
  if (iso) return { value: iso };
  return { value: null, error: `${label} "${text.slice(0, 40)}" is not a date we can read. ${help}` };
}

/** Yes/no column values such as "yes", "Y", "x", "true", "1", "sí". */
export function isYes(value: string | null): boolean {
  if (!value) return false;
  return ['yes', 'y', 'x', 'true', '1', 'si', 'sí'].includes(value.trim().toLowerCase());
}

/** CSV text with a header row and rows of values (values containing , " or newlines are quoted). */
export function toCsv(rows: string[][]): string {
  const escape = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return rows.map((r) => r.map(escape).join(',')).join('\r\n') + '\r\n';
}
