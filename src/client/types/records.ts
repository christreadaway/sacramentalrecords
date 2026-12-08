// Types for the person, register, and sacrament pages (API contract v2).
// Shared base types live in ./index.ts; these extend them with the newer fields.
import type { Person, SacramentalEvent, SacramentDetails, RegisterEntry, Notification } from './index';

/** Register types that have their own book. Profession of faith is kept in the baptism register. */
export const REGISTER_TYPES = ['baptism', 'first_communion', 'confirmation', 'marriage', 'death'] as const;
export type RegisterType = (typeof REGISTER_TYPES)[number];

/** Every type that can be recorded as a register entry. */
export const ENTRY_TYPES = ['baptism', 'first_communion', 'confirmation', 'marriage', 'death', 'profession_of_faith'] as const;
export type EntryType = (typeof ENTRY_TYPES)[number];

/** The server can only print certificates for these. */
export const CERTIFICATE_TYPES = ['baptism', 'first_communion', 'confirmation', 'marriage'] as const;

/** Entries that send a notice to the parish that keeps the baptismal record. */
export const NOTIFIABLE_TYPES = ['confirmation', 'marriage', 'death'] as const;

export function isEntryType(value: string | null | undefined): value is EntryType {
  return !!value && (ENTRY_TYPES as readonly string[]).includes(value);
}

export function isRegisterType(value: string | null | undefined): value is RegisterType {
  return !!value && (REGISTER_TYPES as readonly string[]).includes(value);
}

export function hasCertificate(type: string): boolean {
  return (CERTIFICATE_TYPES as readonly string[]).includes(type);
}

export function isNotifiable(type: string): boolean {
  return (NOTIFIABLE_TYPES as readonly string[]).includes(type);
}

/** Details stored on an entry, including keys added after v1. */
export interface EntryDetails extends SacramentDetails {
  spousePersonId?: string;
  funeralDate?: string;
  [key: string]: unknown;
}

export interface EntryRecord extends Omit<SacramentalEvent, 'details' | 'sacramentType'> {
  sacramentType: EntryType;
  details: EntryDetails;
  personName?: string;
}

/** A person record (birth and parent fields are nullable since schema v2). */
export type PersonRecord = Person;

/** A notice to another parish about this person. */
export type OutgoingNotice = Notification;

/** GET /api/persons/:id */
export interface PersonDetailResponse {
  person: PersonRecord;
  events: EntryRecord[];
  /** Marriage entries of other persons that name this person as the spouse. */
  relatedEvents?: EntryRecord[];
  notifications: OutgoingNotice[];
}

/** GET /api/persons/duplicates */
export interface DuplicateMatch {
  id: string;
  name: string;
  dateOfBirth?: string | null;
  baptismDate?: string | null;
}

/** GET /api/parishes */
export interface ParishListing {
  id: string;
  name: string;
  diocese?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zipCode?: string | null;
  phone?: string | null;
  email?: string | null;
  isOnPlatform?: boolean;
}

/** POST /api/sacraments */
export interface CreateEntryResponse extends EntryRecord {
  warnings?: string[];
  notificationIds?: string[];
}

/** POST /api/sacraments/batch */
export interface BatchCreateResponse {
  created: { id: string; entryNumber: string; sacramentType: EntryType }[];
  warnings?: string[];
  notificationIds?: string[];
}

/** POST /api/sacraments/:id/annulment */
export interface AnnulmentResponse extends EntryRecord {
  notificationIds?: string[];
}

/** GET /api/sacraments/register/:type */
export interface RegisterRow extends Omit<RegisterEntry, 'details' | 'dateOfBirth' | 'minister' | 'ministerType'> {
  sacramentType?: EntryType;
  details?: EntryDetails;
  dateOfBirth?: string | null;
  minister?: string;
  ministerType?: RegisterEntry['ministerType'];
  spousePersonId?: string | null;
  annulmentDate?: string | null;
  deathDate?: string | null;
  burialDate?: string | null;
  burialPlace?: string | null;
  /** Baptism register: notations as sentences (confirmation, marriage, nullity, death...) */
  notations?: string[];
}

export type { BackupStatus } from './index';
