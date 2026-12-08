// Sacramental Records Management System: API types and the row-to-API mappers.
//
// Database rows use snake_case; the API speaks camelCase. Every route that returns a
// person, register entry, parish, or notification goes through the mappers below so the
// same record always has the same shape, whichever page asks for it.
//
// This module has no runtime dependencies (no database access), so any file can import it.

export type SacramentType =
  | 'baptism'
  | 'first_communion'
  | 'confirmation'
  | 'marriage'
  | 'death'
  | 'profession_of_faith';

export type RegisterType = 'baptism' | 'first_communion' | 'confirmation' | 'marriage' | 'death';

export type MinisterType = 'priest' | 'deacon' | 'bishop';

export type MarriageType = 'standard' | 'with_dispensation' | 'convalidation';

export const MARRIAGE_TYPES: readonly MarriageType[] = ['standard', 'with_dispensation', 'convalidation'];

export type NotificationStatus = 'pending' | 'sent' | 'received' | 'recorded';

export type NotificationMethod = 'digital' | 'paper';

/** Sacrament types plus 'annulment' (declaration of nullity). */
export type NotificationType = SacramentType | 'annulment';

export interface Person {
  id: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  maidenName: string | null;
  confirmationName: string | null;
  dateOfBirth: string | null;
  placeOfBirth: string | null;
  fatherName: string | null;
  motherMaidenName: string | null;
  currentAddress: string | null;
  city: string | null;
  state: string | null;
  zipCode: string | null;
  phone: string | null;
  email: string | null;

  // Baptism information (kept in sync with this parish's baptism entry when recorded here)
  baptismDate: string | null;
  baptismPlace: string | null;
  baptismChurch: string | null;
  baptismChurchCity: string | null;
  baptismParishId: string | null;
  baptismMinister: string | null;
  baptismMinisterType: MinisterType | null;
  baptismSponsors: string | null;
  baptismEntryNumber: string | null;

  // Baptized in another Christian community
  otherDenomination: string | null;
  otherDenominationChurch: string | null;
  otherDenominationDate: string | null;
  professionOfFaithDate: string | null;

  isBaptizedHere: boolean;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SacramentDetails {
  // Baptism
  sponsors?: string;

  // First Communion / Confirmation
  residence?: string;
  confirmationName?: string;
  sponsor?: string;
  bishopName?: string;

  // Marriage
  spousePersonId?: string;
  spouseName?: string;
  marriageType?: MarriageType;
  witnesses?: string;
  dispensationDetails?: string;
  includedMass?: boolean;

  // Declaration of nullity, written on the marriage entry
  annulmentDate?: string;
  tribunalReference?: string;

  // Death (the entry's date is the date of death)
  deathDate?: string;
  burialDate?: string;
  burialPlace?: string;
  funeralDate?: string;

  [key: string]: unknown;
}

export interface SacramentalEvent {
  id: string;
  personId: string;
  personName?: string;
  sacramentType: SacramentType;
  date: string;
  church: string;
  churchCity: string | null;
  parishId: string | null;
  minister: string;
  ministerType: MinisterType;
  entryNumber: string;
  details: SacramentDetails;
  remarks: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubsequentSacrament {
  type: string;
  date: string;
  church: string | null;
}

export interface RegisterEntry {
  entryNumber: string;
  eventId: string;
  personId: string;
  sacramentType: SacramentType;
  date: string;
  personName: string;
  dateOfBirth: string | null;
  placeOfBirth: string | null;
  fatherName: string | null;
  motherMaidenName: string | null;
  minister: string;
  ministerType: MinisterType;
  church: string;
  remarks: string | null;
  details: SacramentDetails;
  subsequentSacraments: SubsequentSacrament[];
  /** Baptism register: margin notations (confirmation, marriage, nullity, death, notices received). */
  notations?: string[];
  [key: string]: unknown;
}

export interface ParishPublic {
  id: string;
  name: string;
  diocese: string;
  address: string;
  city: string;
  state: string;
  zipCode: string;
  phone: string | null;
  email: string | null;
  isOnPlatform: boolean;
}

export interface Parish extends ParishPublic {
  domain: string | null;
  lastBackupAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  direction: 'outgoing' | 'incoming';
  status: NotificationStatus;
  method: NotificationMethod;
  sacramentType: NotificationType;
  eventDate: string;
  eventDetails: Record<string, any>;
  personName: string;
  personId: string | null;
  sacramentalEventId: string | null;
  receivingPersonId: string | null;
  sendingParishId: string | null;
  sendingParishName: string;
  sendingParishAddress: string | null;
  sendingParishCity: string | null;
  sendingParishState: string | null;
  sendingParishZipCode: string | null;
  sendingParishPhone: string | null;
  receivingParishId: string | null;
  receivingParishName: string;
  dateSent: string | null;
  dateReceived: string | null;
  dateRecorded: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export type UserRole = 'secretary' | 'admin' | 'pastor';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  parishId: string;
  parishName?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type RecordRequestStatus = 'pending' | 'fulfilled' | 'denied' | 'cancelled';

export interface RecordRequest {
  id: string;
  requestingUserId: string;
  requestingParishId: string;
  requestingParishName?: string;
  targetParishId?: string;
  targetParishName?: string;
  targetParishCity?: string;
  targetParishState?: string;
  personFirstName: string;
  personLastName: string;
  personDob?: string;
  sacramentType: SacramentType;
  requestNotes?: string;
  status: RecordRequestStatus;
  responseNotes?: string;
  responseData?: any;
  fulfilledByUserId?: string;
  createdAt: string;
  updatedAt: string;
}

// Used by the CSV/Excel import
export interface BatchImportRow {
  firstName: string;
  middleName?: string;
  lastName: string;
  dateOfBirth: string;
  placeOfBirth?: string;
  fatherName?: string;
  motherMaidenName?: string;
  baptismDate?: string;
  baptismChurch?: string;
  baptismChurchCity?: string;
  residence?: string;
  sacramentDate: string;
  sponsor?: string;
  confirmationName?: string;
}

// ---------------------------------------------------------------------------
// Small pure helpers
// ---------------------------------------------------------------------------

export function parseDetails(value: unknown): SacramentDetails {
  if (!value) return {};
  if (typeof value === 'object') return value as SacramentDetails;
  try {
    const parsed = JSON.parse(String(value));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/** "Maria Elena Sample" */
export function fullName(first?: string | null, middle?: string | null, last?: string | null): string {
  return [first, middle, last].filter((p) => p && String(p).trim()).join(' ');
}

/** "Sample, Maria Elena" (register order) */
export function registerName(first?: string | null, middle?: string | null, last?: string | null): string {
  const given = [first, middle].filter((p) => p && String(p).trim()).join(' ');
  return [last, given].filter(Boolean).join(', ');
}

/** Whole years between two YYYY-MM-DD dates, without any time zone math. */
export function ageAt(birthDate?: string | null, eventDate?: string | null): number | null {
  const a = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDate || '');
  const b = /^(\d{4})-(\d{2})-(\d{2})/.exec(eventDate || '');
  if (!a || !b) return null;
  let years = Number(b[1]) - Number(a[1]);
  if (Number(b[2]) < Number(a[2]) || (Number(b[2]) === Number(a[2]) && Number(b[3]) < Number(a[3]))) years -= 1;
  return years >= 0 ? years : null;
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function dateParts(value: string | null | undefined): [number, number, number] | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  return [Number(m[1]), month, Number(m[3])];
}

/**
 * "March 15, 2015". Formats a YYYY-MM-DD calendar date from its digits, never through
 * new Date() (which prints the previous day in the Americas). Unparseable text is
 * returned as-is; empty becomes ''.
 */
export function formatDateLong(value: string | null | undefined): string {
  const p = dateParts(value);
  if (!p) return value ? String(value) : '';
  return `${MONTHS[p[1] - 1]} ${p[2]}, ${p[0]}`;
}

/** "3/15/2015" (for register tables). */
export function formatDateShort(value: string | null | undefined): string {
  const p = dateParts(value);
  if (!p) return value ? String(value) : '';
  return `${p[1]}/${p[2]}/${p[0]}`;
}

const SACRAMENT_LABELS: Record<string, string> = {
  baptism: 'Baptism',
  first_communion: 'First Holy Communion',
  confirmation: 'Confirmation',
  marriage: 'Marriage',
  death: 'Death',
  profession_of_faith: 'Profession of Faith',
  annulment: 'Declaration of Nullity',
};

export function sacramentLabel(type: string): string {
  return SACRAMENT_LABELS[type] || type;
}

/**
 * Notations written on a person's record when a notice from another parish is recorded.
 * Lines in persons.notes that start with a bracketed date followed by "Notation:" (or the
 * older "Received notification:") are margin notations for the baptismal register.
 */
export const NOTATION_LINE = /^\[(\d{4}-\d{2}-\d{2})[^\]]*\]\s*(Notation:|Received notification:)\s*(.*)$/;

export function notationLinesFromNotes(notes: string | null | undefined): { date: string; text: string }[] {
  if (!notes) return [];
  const result: { date: string; text: string }[] = [];
  for (const line of notes.split('\n')) {
    const m = NOTATION_LINE.exec(line.trim());
    if (m && m[3].trim()) result.push({ date: m[1], text: m[3].trim() });
  }
  return result;
}

// ---------------------------------------------------------------------------
// Row mappers
// ---------------------------------------------------------------------------

export function mapPerson(row: any): Person {
  return {
    id: row.id,
    firstName: row.first_name,
    middleName: row.middle_name ?? null,
    lastName: row.last_name,
    maidenName: row.maiden_name ?? null,
    confirmationName: row.confirmation_name ?? null,
    dateOfBirth: row.date_of_birth ?? null,
    placeOfBirth: row.place_of_birth ?? null,
    fatherName: row.father_name ?? null,
    motherMaidenName: row.mother_maiden_name ?? null,
    currentAddress: row.current_address ?? null,
    city: row.city ?? null,
    state: row.state ?? null,
    zipCode: row.zip_code ?? null,
    phone: row.phone ?? null,
    email: row.email ?? null,
    baptismDate: row.baptism_date ?? null,
    baptismPlace: row.baptism_place ?? null,
    baptismChurch: row.baptism_church ?? null,
    baptismChurchCity: row.baptism_church_city ?? null,
    baptismParishId: row.baptism_parish_id ?? null,
    baptismMinister: row.baptism_minister ?? null,
    baptismMinisterType: row.baptism_minister_type ?? null,
    baptismSponsors: row.baptism_sponsors ?? null,
    baptismEntryNumber: row.baptism_entry_number ?? null,
    otherDenomination: row.other_denomination ?? null,
    otherDenominationChurch: row.other_denomination_church ?? null,
    otherDenominationDate: row.other_denomination_date ?? null,
    professionOfFaithDate: row.profession_of_faith_date ?? null,
    isBaptizedHere: !!row.is_baptized_here,
    notes: row.notes ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Columns to join onto a sacramental_events query (alias se) to fill personName:
 * `SELECT se.*, ${EVENT_PERSON_COLUMNS} FROM sacramental_events se JOIN persons p ON p.id = se.person_id`
 */
export const EVENT_PERSON_COLUMNS = `p.first_name AS p_first_name, p.middle_name AS p_middle_name, p.last_name AS p_last_name`;

export function mapEvent(row: any): SacramentalEvent {
  const event: SacramentalEvent = {
    id: row.id,
    personId: row.person_id,
    sacramentType: row.sacrament_type,
    date: row.date,
    church: row.church,
    churchCity: row.church_city ?? null,
    parishId: row.parish_id ?? null,
    minister: row.minister,
    ministerType: row.minister_type,
    entryNumber: row.entry_number,
    details: parseDetails(row.details),
    remarks: row.remarks ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (row.p_first_name !== undefined || row.p_last_name !== undefined) {
    event.personName = fullName(row.p_first_name, row.p_middle_name, row.p_last_name);
  }
  return event;
}

export function mapParishPublic(row: any): ParishPublic {
  return {
    id: row.id,
    name: row.name,
    diocese: row.diocese ?? '',
    address: row.address ?? '',
    city: row.city ?? '',
    state: row.state ?? '',
    zipCode: row.zip_code ?? '',
    phone: row.phone ?? null,
    email: row.email ?? null,
    isOnPlatform: !!row.is_on_platform,
  };
}

export function mapParishFull(row: any): Parish {
  return {
    ...mapParishPublic(row),
    domain: row.domain ?? null,
    lastBackupAt: row.last_backup_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Base query for notification items. Callers add WHERE / ORDER BY and must always
 * scope by the signed-in parish (sender, or receiver once the notice was sent).
 */
export const NOTIFICATION_ITEM_SQL = `
  SELECT n.*,
    p.first_name AS p_first_name, p.middle_name AS p_middle_name, p.last_name AS p_last_name,
    sp.name AS sp_name, sp.address AS sp_address, sp.city AS sp_city, sp.state AS sp_state,
    sp.zip_code AS sp_zip_code, sp.phone AS sp_phone,
    rp.name AS rp_name, rp.city AS rp_city
  FROM notifications n
  LEFT JOIN persons p ON p.id = n.person_id
  LEFT JOIN parishes sp ON sp.id = n.sending_parish_id
  LEFT JOIN parishes rp ON rp.id = n.receiving_parish_id
`;

/**
 * One notification as the signed-in parish sees it. The receiving parish never gets the
 * sender's person or register entry ids (it cannot open them); everything it needs to
 * find the baptismal entry is in eventDetails.
 */
export function mapNotificationItem(row: any, viewerParishId: string): NotificationItem {
  const details = parseDetails(row.event_details) as Record<string, any>;
  const outgoing = !!row.sending_parish_id && row.sending_parish_id === viewerParishId;

  const detailsName = (details.personName as string) || fullName(details.firstName, details.middleName, details.lastName);
  const joinedName = fullName(row.p_first_name, row.p_middle_name, row.p_last_name);
  const personName = (outgoing ? joinedName || detailsName : detailsName || joinedName) || 'Name not recorded';

  const receivingParishName =
    row.receiving_parish_name ||
    (row.rp_name ? `${row.rp_name}${row.rp_city ? ', ' + row.rp_city : ''}` : '') ||
    (details.baptismChurch ? `${details.baptismChurch}${details.baptismChurchCity ? ', ' + details.baptismChurchCity : ''}` : '') ||
    'Parish of baptism not on file';

  return {
    id: row.id,
    direction: outgoing ? 'outgoing' : 'incoming',
    status: row.status,
    method: row.method,
    sacramentType: row.sacrament_type,
    eventDate: row.event_date,
    eventDetails: details,
    personName,
    personId: outgoing ? row.person_id ?? null : null,
    sacramentalEventId: outgoing ? row.sacramental_event_id ?? null : null,
    receivingPersonId: outgoing ? null : row.receiving_person_id ?? null,
    sendingParishId: row.sending_parish_id ?? null,
    sendingParishName: row.sp_name || row.sending_parish_name || 'Sending parish not recorded',
    sendingParishAddress: row.sp_address ?? null,
    sendingParishCity: row.sp_city ?? null,
    sendingParishState: row.sp_state ?? null,
    sendingParishZipCode: row.sp_zip_code ?? null,
    sendingParishPhone: row.sp_phone ?? null,
    receivingParishId: row.receiving_parish_id ?? null,
    receivingParishName,
    dateSent: row.date_sent ?? null,
    dateReceived: row.date_received ?? null,
    dateRecorded: row.date_recorded ?? null,
    notes: row.notes ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ---------------------------------------------------------------------------
// Name search
// ---------------------------------------------------------------------------

const PERSON_SEARCH_COLUMNS = (a: string) => [
  `${a}.first_name`,
  `${a}.middle_name`,
  `${a}.last_name`,
  `${a}.maiden_name`,
  `${a}.confirmation_name`,
  `(${a}.first_name || ' ' || ${a}.last_name)`,
  `(${a}.first_name || ' ' || COALESCE(${a}.middle_name || ' ', '') || ${a}.last_name)`,
  `(${a}.last_name || ', ' || ${a}.first_name)`,
];

/**
 * WHERE fragment matching a search term against first, middle, last, maiden and
 * confirmation names, "First Last", "First Middle Last" and "Last, First"
 * (case-insensitive). Bind personSearchParams(term) for its placeholders.
 */
export function personSearchSql(alias = 'p'): string {
  return `(${PERSON_SEARCH_COLUMNS(alias)
    .map((c) => `${c} LIKE ? ESCAPE '\\'`)
    .join(' OR ')})`;
}

export function personSearchParams(term: string): string[] {
  const cleaned = term.trim().replace(/\s+/g, ' ');
  const pattern = `%${cleaned.replace(/[\\%_]/g, (c) => '\\' + c)}%`;
  return PERSON_SEARCH_COLUMNS('p').map(() => pattern);
}
