// Date helpers for date-only values (YYYY-MM-DD).
//
// Never pass a date-only string to `new Date(...)` and then format it: JavaScript reads
// '2015-03-15' as midnight UTC, which displays as March 14 anywhere in the Americas.
// These helpers treat the value as a calendar date with no time zone.

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function parts(value: string | null | undefined): [number, number, number] | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** 3/15/2015 (short, for tables). Returns '' for empty and the raw text for unparseable input. */
export function formatDate(value: string | null | undefined): string {
  const p = parts(value);
  if (!p) return value ? String(value) : '';
  return `${p[1]}/${p[2]}/${p[0]}`;
}

/** March 15, 2015 (long, for detail pages and certificates). */
export function formatDateLong(value: string | null | undefined): string {
  const p = parts(value);
  if (!p) return value ? String(value) : '';
  return `${MONTHS[p[1] - 1]} ${p[2]}, ${p[0]}`;
}

/** For timestamps (created_at etc.), which do carry a time and zone. */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '';
  // SQLite datetime('now') has no zone marker; it is UTC
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? value.replace(' ', 'T') + 'Z' : value;
  const d = new Date(normalized);
  if (isNaN(d.getTime())) return value;
  return d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** Today's local date as YYYY-MM-DD (for <input type="date" max=...>). */
export function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Whole years between two YYYY-MM-DD dates (age at an event). */
export function yearsBetween(from: string | null | undefined, to: string | null | undefined): number | null {
  const a = parts(from);
  const b = parts(to);
  if (!a || !b) return null;
  let years = b[0] - a[0];
  if (b[1] < a[1] || (b[1] === a[1] && b[2] < a[2])) years -= 1;
  return years;
}

export function yearOf(value: string | null | undefined): number | null {
  const p = parts(value);
  return p ? p[0] : null;
}
