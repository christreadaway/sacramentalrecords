// Shared request helpers: typed HTTP errors, input validation, and pagination.
// Route handlers throw HttpError; the error middleware in index.ts turns it into
// a JSON response that always carries a requestId the user can quote in a bug report.
import type { NextFunction, Request, RequestHandler, Response } from 'express';

export class HttpError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.details = details;
  }
}

export const badRequest = (message: string, details?: unknown) => new HttpError(400, message, details);
export const notFound = (what = 'Record') => new HttpError(404, `${what} not found`);
export const forbidden = (message = 'You do not have permission to do that') => new HttpError(403, message);
export const conflict = (message: string) => new HttpError(409, message);

/** Wrap an async handler so a rejected promise reaches the error middleware. */
export function asyncHandler(fn: (req: any, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

/** Trim a string input; empty strings become null. Non-strings are rejected. */
export function optionalString(value: unknown, field: string, maxLength = 500): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'number') value = String(value);
  if (typeof value !== 'string') throw badRequest(`${field} must be text`);
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLength) throw badRequest(`${field} is too long (max ${maxLength} characters)`);
  return trimmed;
}

export function requiredString(value: unknown, field: string, maxLength = 500): string {
  const result = optionalString(value, field, maxLength);
  if (!result) throw badRequest(`${field} is required`);
  return result;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True when the value is a real calendar date in YYYY-MM-DD form. */
export function isIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/** Today's date as YYYY-MM-DD in the server's local time zone. */
export function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export interface DateOptions {
  allowFuture?: boolean;
  minYear?: number;
}

export function optionalDate(value: unknown, field: string, opts: DateOptions = {}): string | null {
  const str = optionalString(value, field, 10);
  if (!str) return null;
  if (!isIsoDate(str)) throw badRequest(`${field} must be a valid date (YYYY-MM-DD)`);
  const minYear = opts.minYear ?? 1500;
  if (Number(str.slice(0, 4)) < minYear) throw badRequest(`${field} is before ${minYear}`);
  if (!opts.allowFuture && str > todayIso()) throw badRequest(`${field} cannot be in the future`);
  return str;
}

export function requiredDate(value: unknown, field: string, opts: DateOptions = {}): string {
  const result = optionalDate(value, field, opts);
  if (!result) throw badRequest(`${field} is required`);
  return result;
}

export function oneOf<T extends string>(value: unknown, allowed: readonly T[], field: string): T {
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    throw badRequest(`${field} must be one of: ${allowed.join(', ')}`);
  }
  return value as T;
}

export function optionalOneOf<T extends string>(value: unknown, allowed: readonly T[], field: string): T | null {
  if (value === undefined || value === null || value === '') return null;
  return oneOf(value, allowed, field);
}

export function optionalEmail(value: unknown, field = 'Email'): string | null {
  const str = optionalString(value, field, 254);
  if (!str) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str)) throw badRequest(`${field} is not a valid email address`);
  return str.toLowerCase();
}

/** Parse page/limit query params with sane bounds. */
export function pagination(query: Record<string, unknown>, defaultLimit = 50, maxLimit = 500) {
  const page = Math.max(1, Math.floor(Number(query.page) || 1));
  const limit = Math.min(maxLimit, Math.max(1, Math.floor(Number(query.limit) || defaultLimit)));
  return { page, limit, offset: (page - 1) * limit };
}

/** Escape LIKE wildcards in user search input; use with ESCAPE '\\'. */
export function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (c) => '\\' + c)}%`;
}

export function parseJson<T = any>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
