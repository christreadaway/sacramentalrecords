// Reading dates the way people write them in register books and spreadsheets.
//
// Accepted (US order for numeric dates, as the import template documents):
//   2015-03-15, 2015/3/15      year first
//   3/15/2015, 3-15-2015       month/day/year
//   3/15/15                    two-digit year: 20YY, or 19YY when 20YY would be in the future
//   March 15, 2015 / 15 March 2015 / Mar. 15 1952   English, Spanish and Latin month names
// Anything else returns null so the caller can report it. The raw text is never stored as a date.
import { isIsoDate, todayIso } from '../lib/http.js';

// First three letters of month names in English, Spanish and Latin
const MONTH_PREFIXES: Record<string, number> = {
  jan: 1, ene: 1, ian: 1,
  feb: 2,
  mar: 3,
  apr: 4, abr: 4,
  may: 5, mai: 5,
  jun: 6, iun: 6,
  jul: 7, iul: 7,
  aug: 8, ago: 8,
  sep: 9, set: 9,
  oct: 10,
  nov: 11,
  dec: 12, dic: 12,
};

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function build(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  const iso = `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`;
  return isIsoDate(iso) ? iso : null;
}

/** Expand a two-digit year: 20YY unless that date would be in the future, then 19YY. */
function expandTwoDigitYear(yy: number, month: number, day: number): number {
  const candidate = build(2000 + yy, month, day);
  if (candidate && candidate <= todayIso()) return 2000 + yy;
  return 1900 + yy;
}

function monthFromWord(word: string): number | null {
  const key = word
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z]/g, '')
    .slice(0, 3);
  return MONTH_PREFIXES[key] ?? null;
}

/** Convert an Excel serial day number to YYYY-MM-DD (handles the 1900 leap-year bug and 1904 workbooks). */
export function excelSerialToIso(serial: number, date1904 = false): string | null {
  if (!Number.isFinite(serial)) return null;
  const whole = Math.floor(serial);
  if (whole < 1 || whole > 2958465) return null;
  // Day 0 is 1899-12-30 for the 1900 system once the phantom 1900-02-29 is accounted for
  let days = whole;
  if (!date1904 && whole < 61) days += 1; // serials before the phantom leap day
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const d = new Date(epoch + days * 86400000);
  return build(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** Parse a written date. Returns YYYY-MM-DD or null when the text is not a date we can read safely. */
export function parseFlexibleDate(input: unknown): string | null {
  if (input === null || input === undefined) return null;
  const text = String(input).trim().replace(/\s+/g, ' ');
  if (!text) return null;

  // Year first: 2015-03-15, 2015/3/15, 2015.03.15
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
  if (m) return build(Number(m[1]), Number(m[2]), Number(m[3]));

  // Month/day/year: 3/15/2015, 03-15-2015, 3.15.15
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(text);
  if (m) {
    const month = Number(m[1]);
    const day = Number(m[2]);
    let year = Number(m[3]);
    if (m[3].length === 2) year = expandTwoDigitYear(year, month, day);
    return build(year, month, day);
  }

  // Month name first: "March 15, 2015", "Mar. 15 1952", "May 5th, 1952"
  m = /^([A-Za-zÀ-ſ]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/.exec(text);
  if (m) {
    const month = monthFromWord(m[1]);
    return month ? build(Number(m[3]), month, Number(m[2])) : null;
  }

  // Day first with a month name: "15 March 2015", "15 de marzo de 1952", "15-Mar-1952", "15 Martii 1952"
  m = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+(?:de\s+)?([A-Za-zÀ-ſ]+)\.?,?[\s-]+(?:de\s+)?(\d{4})$/.exec(text);
  if (m) {
    const month = monthFromWord(m[2]);
    return month ? build(Number(m[3]), month, Number(m[1])) : null;
  }

  return null;
}
