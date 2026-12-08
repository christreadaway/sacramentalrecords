// Cross-parish notifications to the parish that keeps a person's baptismal record.
//
// Canon Law (c. 535 §2, c. 1122) requires the baptismal register to be annotated with
// confirmation, marriage, and a declaration of nullity. Many dioceses also ask for a
// notice of death. First Communion is not a required notation, so no notice is created.
import { randomUUID as uuidv4 } from 'crypto';
import db from '../db/index.js';

export const NOTIFIABLE_SACRAMENTS = ['confirmation', 'marriage', 'death'] as const;

/** Sacrament types plus 'annulment' (declaration of nullity) */
export type NotificationKind = (typeof NOTIFIABLE_SACRAMENTS)[number] | 'annulment';

function isNotifiable(type: string): boolean {
  return (NOTIFIABLE_SACRAMENTS as readonly string[]).includes(type) || type === 'annulment';
}

function personFullName(person: any): string {
  return [person.first_name, person.middle_name, person.last_name].filter(Boolean).join(' ');
}

/** Whether this parish keeps the person's baptismal record itself. */
export function isBaptizedInParish(person: any, parishId: string): boolean {
  return !!person.is_baptized_here || (!!person.baptism_parish_id && person.baptism_parish_id === parishId);
}

export function hasKnownBaptismalParish(person: any): boolean {
  return !!(person.baptism_parish_id || person.baptism_church);
}

/**
 * A short warning for the user when a notice is required but cannot be created
 * because the baptismal parish is unknown. Returns null when nothing needs saying.
 */
export function notificationWarning(person: any, type: string, parishId: string): string | null {
  if (!isNotifiable(type) || isBaptizedInParish(person, parishId)) return null;
  if (hasKnownBaptismalParish(person)) return null;
  if (person.other_denomination) return null; // baptized outside the Catholic Church
  return (
    `No notification was created because ${personFullName(person)}'s parish of baptism is not on file. ` +
    `Add it to the person's record, then create the notice so the baptismal register can be annotated.`
  );
}

export interface NotificationInput {
  sendingParishId: string;
  person: any; // persons row
  eventId: string | null;
  type: NotificationKind;
  eventDate: string;
  church?: string | null;
  minister?: string | null;
  entryNumber?: string | null;
  extra?: Record<string, unknown>; // e.g. spouseName, tribunalReference
}

/**
 * Create a notice to the person's baptismal parish when one is required.
 * Returns the new notification id, or null when no notice applies.
 * Call inside the same transaction as the register entry.
 */
export function createBaptismalNotification(input: NotificationInput): string | null {
  const { person, sendingParishId, type } = input;
  if (!isNotifiable(type)) return null;
  if (isBaptizedInParish(person, sendingParishId)) return null;
  if (!hasKnownBaptismalParish(person)) return null;

  const sendingParish = db.prepare(`SELECT id, name FROM parishes WHERE id = ?`).get(sendingParishId) as any;
  const baptismalParish = person.baptism_parish_id
    ? (db.prepare(`SELECT id, name, city, is_on_platform FROM parishes WHERE id = ?`).get(person.baptism_parish_id) as any)
    : null;
  if (baptismalParish && baptismalParish.id === sendingParishId) return null;

  const receivingName = baptismalParish
    ? `${baptismalParish.name}${baptismalParish.city ? ', ' + baptismalParish.city : ''}`
    : `${person.baptism_church}${person.baptism_church_city ? ', ' + person.baptism_church_city : ''}`;

  // Everything the receiving parish needs to find and annotate the baptismal entry,
  // so it never needs access to the sending parish's records.
  const eventDetails = {
    personName: personFullName(person),
    firstName: person.first_name,
    middleName: person.middle_name,
    lastName: person.last_name,
    dateOfBirth: person.date_of_birth,
    fatherName: person.father_name,
    motherMaidenName: person.mother_maiden_name,
    baptismDate: person.baptism_date,
    baptismChurch: person.baptism_church,
    baptismChurchCity: person.baptism_church_city,
    baptismEntryNumber: person.baptism_entry_number,
    sacramentType: type,
    date: input.eventDate,
    church: input.church ?? null,
    minister: input.minister ?? null,
    entryNumber: input.entryNumber ?? null,
    ...(input.extra || {}),
  };

  const id = uuidv4();
  db.prepare(
    `INSERT INTO notifications (
       id, sending_parish_id, sending_parish_name, receiving_parish_id, receiving_parish_name,
       person_id, sacramental_event_id, sacrament_type, event_date, event_details,
       status, method, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, datetime('now'), datetime('now'))`
  ).run(
    id,
    sendingParishId,
    sendingParish?.name ?? null,
    baptismalParish ? baptismalParish.id : null,
    receivingName,
    person.id,
    input.eventId,
    type,
    input.eventDate,
    JSON.stringify(eventDetails),
    baptismalParish && baptismalParish.is_on_platform ? 'digital' : 'paper'
  );
  return id;
}
