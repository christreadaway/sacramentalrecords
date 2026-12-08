// PDF documents (certificates, notification letters, printed registers) and the register
// data they share with the on-screen register view.
//
// Every function takes the signed-in user's parishId and reads only that parish's records.
// A person, entry, or notice from another parish is "not found" (404), never revealed.
//
// Dates are YYYY-MM-DD calendar dates. They are formatted from their digits only: never
// through new Date(), which would print the previous day in the Americas.
import PDFDocument from 'pdfkit';
import db from '../db/index.js';
import { badRequest, notFound, todayIso } from '../lib/http.js';
import { entryOrderSql, getOwnEventRow, getOwnPersonRow } from '../lib/registers.js';
import {
  ageAt,
  formatDateLong,
  formatDateShort,
  fullName,
  notationLinesFromNotes,
  parseDetails,
  registerName,
  sacramentLabel,
  type RegisterEntry,
  type RegisterType,
  type SacramentDetails,
  type SubsequentSacrament,
} from '../types/index.js';

function withCity(church?: string | null, city?: string | null): string {
  if (!church) return city || '';
  return city && !church.includes(city) ? `${church}, ${city}` : church;
}

// ---------------------------------------------------------------------------
// Notations: what the margin of a baptismal entry must show
// ---------------------------------------------------------------------------
export interface Notation {
  date: string;
  text: string;
}

interface RelatedEvent {
  id: string;
  personId: string;
  sacramentType: string;
  date: string;
  church: string | null;
  churchCity: string | null;
  entryNumber: string;
  details: SacramentDetails;
  /** true when the person is named as the spouse on someone else's marriage entry */
  asSpouse: boolean;
  /** For marriages: the other party's name */
  otherPartyName: string | null;
}

/**
 * Register entries in this parish that concern each person: their own entries, plus
 * marriage entries that name them as spouse. One query for any number of people.
 */
export function loadRelatedEvents(parishId: string, personIds: string[]): Map<string, RelatedEvent[]> {
  const result = new Map<string, RelatedEvent[]>();
  if (personIds.length === 0) return result;
  const ids = JSON.stringify([...new Set(personIds)]);
  const rows = db
    .prepare(
      `SELECT se.id, se.person_id, se.sacrament_type, se.date, se.church, se.church_city, se.entry_number, se.details,
              p.first_name, p.middle_name, p.last_name
       FROM sacramental_events se JOIN persons p ON p.id = se.person_id
       WHERE se.parish_id = ?
         AND (se.person_id IN (SELECT value FROM json_each(?))
              OR (se.sacrament_type = 'marriage' AND json_valid(se.details)
                  AND json_extract(se.details, '$.spousePersonId') IN (SELECT value FROM json_each(?))))
       ORDER BY se.date, ${entryOrderSql('se.entry_number')}`
    )
    .all(parishId, ids, ids) as any[];

  // Names of linked spouses, for marriages listed under the other party
  const spouseIds = rows
    .map((r) => (r.sacrament_type === 'marriage' ? parseDetails(r.details).spousePersonId : null))
    .filter((v): v is string => typeof v === 'string' && !!v);
  const spouseNames = new Map<string, string>();
  if (spouseIds.length > 0) {
    const spouses = db
      .prepare(
        `SELECT id, first_name, middle_name, last_name FROM persons
         WHERE parish_id = ? AND id IN (SELECT value FROM json_each(?))`
      )
      .all(parishId, JSON.stringify([...new Set(spouseIds)])) as any[];
    for (const s of spouses) spouseNames.set(s.id, fullName(s.first_name, s.middle_name, s.last_name));
  }

  const wanted = new Set(personIds);
  const add = (personId: string, ev: RelatedEvent) => {
    if (!wanted.has(personId)) return;
    if (!result.has(personId)) result.set(personId, []);
    result.get(personId)!.push(ev);
  };

  for (const r of rows) {
    const details = parseDetails(r.details);
    const base = {
      id: r.id,
      sacramentType: r.sacrament_type,
      date: r.date,
      church: r.church,
      churchCity: r.church_city,
      entryNumber: r.entry_number,
      details,
    };
    const spouseId = r.sacrament_type === 'marriage' && typeof details.spousePersonId === 'string' ? details.spousePersonId : null;
    add(r.person_id, {
      ...base,
      personId: r.person_id,
      asSpouse: false,
      otherPartyName:
        r.sacrament_type === 'marriage'
          ? (details.spouseName as string) || (spouseId ? spouseNames.get(spouseId) ?? null : null)
          : null,
    });
    if (spouseId && spouseId !== r.person_id) {
      add(spouseId, {
        ...base,
        personId: spouseId,
        asSpouse: true,
        otherPartyName: fullName(r.first_name, r.middle_name, r.last_name),
      });
    }
  }
  return result;
}

/** Margin notations from this parish's own entries for a person. */
function notationsFromEvents(events: RelatedEvent[]): Notation[] {
  const out: Notation[] = [];
  for (const ev of events) {
    const where = withCity(ev.church, ev.churchCity);
    const entry = ev.entryNumber ? ` (entry ${ev.entryNumber})` : '';
    switch (ev.sacramentType) {
      case 'confirmation': {
        const name = ev.details.confirmationName ? `, taking the name ${ev.details.confirmationName}` : '';
        out.push({ date: ev.date, text: `Confirmed on ${formatDateLong(ev.date)} at ${where}${name}${entry}.` });
        break;
      }
      case 'marriage': {
        const other = ev.otherPartyName ? ` ${ev.otherPartyName}` : '';
        out.push({ date: ev.date, text: `Married${other} on ${formatDateLong(ev.date)} at ${where}${entry}.` });
        if (ev.details.annulmentDate) {
          const ref = ev.details.tribunalReference ? ` (tribunal reference ${ev.details.tribunalReference})` : '';
          out.push({
            date: String(ev.details.annulmentDate),
            text: `Declaration of Nullity of the marriage of ${formatDateLong(ev.date)} granted on ${formatDateLong(String(ev.details.annulmentDate))}${ref}.`,
          });
        }
        break;
      }
      case 'death':
        out.push({ date: ev.date, text: `Died on ${formatDateLong(ev.date)}${entry}.` });
        break;
      case 'profession_of_faith':
        out.push({
          date: ev.date,
          text: `Received into full communion (profession of faith) on ${formatDateLong(ev.date)} at ${where}${entry}.`,
        });
        break;
      default:
        break; // baptism itself and First Communion are not margin notations
    }
  }
  return out;
}

/** All notations for a person: own register entries plus notices recorded in the notes. */
export function buildNotations(events: RelatedEvent[], notes: string | null | undefined): Notation[] {
  const fromNotes = notationLinesFromNotes(notes).map((n) => ({ date: n.date, text: n.text }));
  return [...notationsFromEvents(events), ...fromNotes].sort((a, b) => a.date.localeCompare(b.date));
}

// ---------------------------------------------------------------------------
// Register data (on-screen register view and printed register)
// ---------------------------------------------------------------------------
export function registerSacramentTypes(registerType: string): string[] {
  // Receptions into full communion are entered in the baptismal register
  return registerType === 'baptism' ? ['baptism', 'profession_of_faith'] : [registerType];
}

/** Every entry of one register (optionally one year) in numeric entry order. */
export function loadRegisterEntries(parishId: string, registerType: RegisterType, year?: number | null): RegisterEntry[] {
  const params: unknown[] = [parishId, JSON.stringify(registerSacramentTypes(registerType))];
  let yearSql = '';
  if (year) {
    yearSql = `AND substr(se.date, 1, 4) = ?`;
    params.push(String(year).padStart(4, '0'));
  }
  const rows = db
    .prepare(
      `SELECT se.id AS event_id, se.person_id, se.sacrament_type, se.date, se.church, se.church_city,
              se.minister, se.minister_type, se.entry_number, se.details, se.remarks,
              p.first_name, p.middle_name, p.last_name, p.date_of_birth, p.place_of_birth,
              p.father_name, p.mother_maiden_name, p.current_address, p.city, p.state,
              p.baptism_date, p.baptism_church, p.baptism_church_city, p.baptism_sponsors,
              p.confirmation_name, p.notes
       FROM sacramental_events se JOIN persons p ON p.id = se.person_id
       WHERE se.parish_id = ? AND se.sacrament_type IN (SELECT value FROM json_each(?)) ${yearSql}
       ORDER BY ${entryOrderSql('se.entry_number')}`
    )
    .all(...params) as any[];

  const related = loadRelatedEvents(
    parishId,
    rows.map((r) => r.person_id)
  );

  return rows.map((row) => {
    const details = parseDetails(row.details);
    const personEvents = related.get(row.person_id) || [];

    const subsequentSacraments: SubsequentSacrament[] = [];
    for (const ev of personEvents) {
      if (ev.id === row.event_id && !ev.asSpouse) {
        // The entry itself; its own annulment still belongs in the list
      } else {
        subsequentSacraments.push({ type: ev.sacramentType, date: ev.date, church: ev.church });
      }
      if (ev.sacramentType === 'marriage' && ev.details.annulmentDate) {
        subsequentSacraments.push({ type: 'annulment', date: String(ev.details.annulmentDate), church: null });
      }
    }
    subsequentSacraments.sort((a, b) => a.date.localeCompare(b.date));

    const residence =
      (details.residence as string) ||
      row.current_address ||
      [row.city, row.state].filter(Boolean).join(', ') ||
      null;

    const entry: RegisterEntry = {
      entryNumber: row.entry_number,
      eventId: row.event_id,
      personId: row.person_id,
      sacramentType: row.sacrament_type,
      date: row.date,
      personName: registerName(row.first_name, row.middle_name, row.last_name),
      dateOfBirth: row.date_of_birth,
      placeOfBirth: row.place_of_birth,
      fatherName: row.father_name,
      motherMaidenName: row.mother_maiden_name,
      minister: row.minister,
      ministerType: row.minister_type,
      church: row.church,
      remarks: row.remarks,
      details,
      subsequentSacraments,
    };

    switch (registerType) {
      case 'baptism':
        entry.sponsors = (details.sponsors as string) || row.baptism_sponsors || null;
        entry.notations = buildNotations(personEvents, row.notes).map((n) => n.text);
        break;
      case 'first_communion':
        entry.age = ageAt(row.date_of_birth, row.date);
        entry.baptismDate = row.baptism_date;
        entry.baptismChurch = withCity(row.baptism_church, row.baptism_church_city) || null;
        entry.residence = residence;
        break;
      case 'confirmation':
        entry.confirmationName = (details.confirmationName as string) || row.confirmation_name || null;
        entry.age = ageAt(row.date_of_birth, row.date);
        entry.baptismDate = row.baptism_date;
        entry.baptismChurch = withCity(row.baptism_church, row.baptism_church_city) || null;
        entry.sponsor = (details.sponsor as string) || null;
        entry.residence = residence;
        break;
      case 'marriage': {
        const self = personEvents.find((e) => e.id === row.event_id && !e.asSpouse);
        entry.spouseName = self?.otherPartyName || (details.spouseName as string) || null;
        entry.spousePersonId = (details.spousePersonId as string) || null;
        entry.marriageType = (details.marriageType as string) || null;
        entry.witnesses = (details.witnesses as string) || null;
        entry.dispensationDetails = (details.dispensationDetails as string) || null;
        entry.annulmentDate = (details.annulmentDate as string) || null;
        break;
      }
      case 'death':
        entry.deathDate = row.date;
        entry.burialDate = (details.burialDate as string) || null;
        entry.burialPlace = (details.burialPlace as string) || null;
        break;
    }
    return entry;
  });
}

// ---------------------------------------------------------------------------
// PDF plumbing
// ---------------------------------------------------------------------------
type Doc = PDFKit.PDFDocument;

function renderPdf(options: PDFKit.PDFDocumentOptions, title: string, draw: (doc: Doc) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ ...options, bufferPages: true, info: { Title: title, Producer: 'Sacramental Records' } });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      draw(doc);
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

function ownParish(parishId: string): any {
  const parish = db.prepare('SELECT * FROM parishes WHERE id = ?').get(parishId) as any;
  if (!parish) throw notFound('Parish');
  return parish;
}

function parishAddressLine(parish: any): string {
  const cityLine = [parish.city, [parish.state, parish.zip_code].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return [parish.address, cityLine].filter(Boolean).join(', ');
}

function parishHeader(doc: Doc, parish: any) {
  doc.font('Helvetica-Bold').fontSize(16).text(parish.name, { align: 'center' });
  doc.font('Helvetica').fontSize(10);
  if (parish.diocese) doc.text(parish.diocese, { align: 'center' });
  const address = parishAddressLine(parish);
  if (address) doc.text(address, { align: 'center' });
  const contact = [parish.phone, parish.email].filter(Boolean).join('   ');
  if (contact) doc.text(contact, { align: 'center' });
}

/** "Label: value" on one line; skipped when the value is empty. */
function field(doc: Doc, label: string, value: string | null | undefined) {
  if (!value) return;
  doc.font('Helvetica-Bold').text(`${label}: `, { continued: true }).font('Helvetica').text(value);
}

/** Page numbers on every page (call before doc.end()). */
function pageNumbers(doc: Doc, prefix = '') {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0; // writing in the margin must not start a new page
    doc
      .font('Helvetica')
      .fontSize(8)
      .text(`${prefix}Page ${i + 1} of ${range.count}`, doc.page.margins.left, doc.page.height - 24, {
        width: doc.page.width - doc.page.margins.left - doc.page.margins.right,
        align: 'center',
        lineBreak: false,
      });
    doc.page.margins.bottom = bottom;
  }
}

function safeFilePart(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'document';
}

// ---------------------------------------------------------------------------
// Certificates
// ---------------------------------------------------------------------------
export type CertificateType = 'baptism' | 'first_communion' | 'confirmation' | 'marriage';
export const CERTIFICATE_TYPES: readonly CertificateType[] = ['baptism', 'first_communion', 'confirmation', 'marriage'];

const CERTIFICATE_TITLES: Record<CertificateType, string> = {
  baptism: 'Certificate of Baptism',
  first_communion: 'Certificate of First Holy Communion',
  confirmation: 'Certificate of Confirmation',
  marriage: 'Certificate of Marriage',
};

export interface PdfResult {
  buffer: Buffer;
  filename: string;
}

export interface CertificateResult extends PdfResult {
  eventId: string;
  entryNumber: string;
}

function findCertificateEvent(parishId: string, type: CertificateType, personId: string, eventId?: string | null): any {
  if (eventId) {
    const event = getOwnEventRow(parishId, eventId);
    const details = parseDetails(event.details);
    const concernsPerson = event.person_id === personId || (type === 'marriage' && details.spousePersonId === personId);
    if (!concernsPerson || event.sacrament_type !== type) throw notFound(`${sacramentLabel(type)} entry`);
    return event;
  }
  const event =
    type === 'marriage'
      ? db
          .prepare(
            `SELECT * FROM sacramental_events
             WHERE parish_id = ? AND sacrament_type = 'marriage'
               AND (person_id = ? OR (json_valid(details) AND json_extract(details, '$.spousePersonId') = ?))
             ORDER BY date DESC LIMIT 1`
          )
          .get(parishId, personId, personId)
      : db
          .prepare(
            `SELECT * FROM sacramental_events
             WHERE parish_id = ? AND person_id = ? AND sacrament_type = ?
             ORDER BY date DESC LIMIT 1`
          )
          .get(parishId, personId, type);
  if (!event) {
    throw notFound(`${sacramentLabel(type)} entry for this person in your parish's register`);
  }
  return event;
}

export async function generateCertificate(
  parishId: string,
  type: CertificateType,
  personId: string,
  eventId?: string | null
): Promise<CertificateResult> {
  if (!CERTIFICATE_TYPES.includes(type)) throw badRequest(`Certificate type must be one of: ${CERTIFICATE_TYPES.join(', ')}`);
  const parish = ownParish(parishId);
  const person = getOwnPersonRow(parishId, personId);
  const event = findCertificateEvent(parishId, type, personId, eventId);
  const details = parseDetails(event.details);
  const name = fullName(person.first_name, person.middle_name, person.last_name);
  const notations =
    type === 'baptism' ? buildNotations(loadRelatedEvents(parishId, [person.id]).get(person.id) || [], person.notes) : [];

  // Marriage: the two parties, whichever of them the certificate was asked for
  let partyOne = name;
  let partyTwo = (details.spouseName as string) || '';
  if (type === 'marriage') {
    const entryPerson = event.person_id === person.id ? person : getOwnPersonRow(parishId, event.person_id);
    partyOne = fullName(entryPerson.first_name, entryPerson.middle_name, entryPerson.last_name);
    if (details.spousePersonId) {
      const spouse = db
        .prepare('SELECT first_name, middle_name, last_name FROM persons WHERE id = ? AND parish_id = ?')
        .get(details.spousePersonId, parishId) as any;
      if (spouse) partyTwo = partyTwo || fullName(spouse.first_name, spouse.middle_name, spouse.last_name);
    }
  }

  const title = CERTIFICATE_TITLES[type];
  const buffer = await renderPdf({ size: 'LETTER', margins: { top: 60, bottom: 60, left: 72, right: 72 } }, title, (doc) => {
    parishHeader(doc, parish);
    doc.moveDown(1.5);
    doc.font('Helvetica-Bold').fontSize(20).text(title.toUpperCase(), { align: 'center' });
    doc.moveDown(1.5);
    doc.font('Helvetica').fontSize(12).text('This is to certify that', { align: 'center' });
    doc.moveDown(0.5);

    const where = withCity(event.church, event.church_city);
    switch (type) {
      case 'baptism': {
        doc.font('Helvetica-Bold').fontSize(16).text(name, { align: 'center' });
        doc.moveDown(0.8);
        doc.fontSize(11);
        const parents = [person.father_name, person.mother_maiden_name].filter(Boolean).join(' and ');
        field(doc, 'Child of', parents);
        field(doc, 'Born', [formatDateLong(person.date_of_birth), person.place_of_birth].filter(Boolean).join(' in '));
        if (event.sacrament_type === 'baptism') {
          field(doc, 'Was baptized on', formatDateLong(event.date));
        }
        field(doc, 'At', where);
        field(doc, 'By', event.minister);
        field(doc, 'Godparents', (details.sponsors as string) || person.baptism_sponsors);
        break;
      }
      case 'first_communion':
        doc.font('Helvetica-Bold').fontSize(16).text(name, { align: 'center' });
        doc.moveDown(0.8);
        doc.fontSize(11);
        field(doc, 'Born', formatDateLong(person.date_of_birth));
        field(
          doc,
          'Baptized',
          [formatDateLong(person.baptism_date), withCity(person.baptism_church, person.baptism_church_city)]
            .filter(Boolean)
            .join(' at ')
        );
        field(doc, 'Received First Holy Communion on', formatDateLong(event.date));
        field(doc, 'At', where);
        field(doc, 'By', event.minister);
        break;
      case 'confirmation': {
        doc.font('Helvetica-Bold').fontSize(16).text(name, { align: 'center' });
        doc.moveDown(0.8);
        doc.fontSize(11);
        field(doc, 'Confirmation name', (details.confirmationName as string) || person.confirmation_name);
        field(doc, 'Born', formatDateLong(person.date_of_birth));
        field(
          doc,
          'Baptized',
          [formatDateLong(person.baptism_date), withCity(person.baptism_church, person.baptism_church_city)]
            .filter(Boolean)
            .join(' at ')
        );
        field(doc, 'Was confirmed on', formatDateLong(event.date));
        field(doc, 'At', where);
        field(doc, 'By', (details.bishopName as string) || event.minister);
        field(doc, 'Sponsor', details.sponsor as string);
        break;
      }
      case 'marriage':
        doc.font('Helvetica-Bold').fontSize(16).text(partyOne, { align: 'center' });
        doc.font('Helvetica').fontSize(12).text('and', { align: 'center' });
        doc.font('Helvetica-Bold').fontSize(16).text(partyTwo || 'Spouse not recorded', { align: 'center' });
        doc.moveDown(0.8);
        doc.fontSize(11);
        field(doc, 'Were united in Holy Matrimony on', formatDateLong(event.date));
        field(doc, 'At', where);
        field(doc, 'Before', event.minister);
        field(doc, 'Witnesses', details.witnesses as string);
        if (details.marriageType === 'convalidation') doc.font('Helvetica').text('(Convalidation of a civil marriage)');
        if (details.marriageType === 'with_dispensation') {
          field(doc, 'Dispensation', (details.dispensationDetails as string) || 'Granted');
        }
        if (details.annulmentDate) {
          doc.moveDown(0.5);
          field(doc, 'Notation', `Declaration of Nullity granted on ${formatDateLong(String(details.annulmentDate))}.`);
        }
        break;
    }

    doc.moveDown(0.8);
    doc
      .font('Helvetica')
      .fontSize(11)
      .text(
        `as it appears in the ${type === 'marriage' ? 'Marriage' : type === 'baptism' ? 'Baptismal' : sacramentLabel(type)} Register of this parish, entry ${event.entry_number}.`
      );

    if (type === 'baptism') {
      doc.moveDown(1);
      doc.font('Helvetica-Bold').fontSize(12).text('Notations');
      doc.font('Helvetica').fontSize(10);
      if (event.sacrament_type === 'profession_of_faith') {
        doc.text('This entry records reception into full communion with the Catholic Church.');
      }
      if (notations.length === 0) {
        doc.text(`No notations are recorded as of ${formatDateLong(todayIso())}.`);
      } else {
        for (const n of notations) {
          const y = doc.y;
          doc.text('•', 80, y);
          doc.text(n.text, 92, y, { width: 448 });
        }
        doc.x = 72;
      }
    }

    doc.moveDown(2);
    doc.fontSize(11).text(`Date issued: ${formatDateLong(todayIso())}`);
    doc.moveDown(2.5);
    const lineY = doc.y;
    doc.moveTo(300, lineY).lineTo(540, lineY).stroke();
    doc.fontSize(10).text('Pastor / Parish Administrator', 300, lineY + 4, { width: 240, align: 'center' });
    doc.moveDown(2);
    doc.fontSize(8).text('(Parish Seal)', 72, doc.y, { width: 468, align: 'center' });
  });

  return {
    buffer,
    filename: `${type.replace(/_/g, '-')}-certificate-${safeFilePart(event.entry_number)}.pdf`,
    eventId: event.id,
    entryNumber: event.entry_number,
  };
}

// ---------------------------------------------------------------------------
// Notification letter (paper notice to the parish of baptism)
// ---------------------------------------------------------------------------
const LETTER_SUBJECT: Record<string, string> = {
  confirmation: 'Notice of Confirmation',
  marriage: 'Notice of Marriage',
  death: 'Notice of Death',
  annulment: 'Notice of Declaration of Nullity',
  first_communion: 'Notice of First Holy Communion',
  profession_of_faith: 'Notice of Profession of Faith',
};

function letterIntro(type: string): string {
  switch (type) {
    case 'confirmation':
      return 'This is to notify you that the person named below, whose baptism is recorded in your register, received the Sacrament of Confirmation at our parish. In accordance with canon 535 §2, please enter this notation in the baptismal register.';
    case 'marriage':
      return 'This is to notify you that the person named below, whose baptism is recorded in your register, contracted marriage at our parish. In accordance with canons 535 §2 and 1122, please enter this notation in the baptismal register.';
    case 'annulment':
      return 'This is to notify you that the marriage of the person named below, whose baptism is recorded in your register, has been declared null by a Declaration of Nullity. In accordance with canon 535 §2, please enter this notation in the baptismal register.';
    case 'death':
      return 'This is to notify you that the person named below, whose baptism is recorded in your register, has died. Please note the death in the baptismal register.';
    default:
      return `This is to notify you that the person named below, whose baptism is recorded in your register, received ${sacramentLabel(type)} at our parish. Please enter this notation in the baptismal register.`;
  }
}

export async function generateNotificationLetter(parishId: string, notificationId: string): Promise<PdfResult & { type: string }> {
  const n = db
    .prepare(`SELECT * FROM notifications WHERE id = ? AND sending_parish_id = ?`)
    .get(notificationId, parishId) as any;
  if (!n) throw notFound('Notification');

  const parish = ownParish(parishId);
  const d = parseDetails(n.event_details) as Record<string, any>;
  // The person's own record fills anything the notice did not capture
  const person = n.person_id
    ? (db.prepare('SELECT * FROM persons WHERE id = ? AND parish_id = ?').get(n.person_id, parishId) as any)
    : null;
  const pick = (key: string, column: string): string | null => (d[key] as string) || (person ? person[column] : null) || null;

  const receiving = n.receiving_parish_id
    ? (db.prepare('SELECT * FROM parishes WHERE id = ?').get(n.receiving_parish_id) as any)
    : null;
  const receivingName =
    n.receiving_parish_name || (receiving ? `${receiving.name}${receiving.city ? ', ' + receiving.city : ''}` : '') ||
    'The Parish of Baptism';

  const personName =
    (d.personName as string) ||
    fullName(pick('firstName', 'first_name'), pick('middleName', 'middle_name'), pick('lastName', 'last_name'));
  const type = String(n.sacrament_type);
  const subject = LETTER_SUBJECT[type] || `Notice of ${sacramentLabel(type)}`;

  const buffer = await renderPdf({ size: 'LETTER', margins: { top: 60, bottom: 60, left: 72, right: 72 } }, subject, (doc) => {
    parishHeader(doc, parish);
    doc.moveDown(1.5);
    doc.font('Helvetica').fontSize(11).text(formatDateLong(todayIso()), { align: 'right' });
    doc.moveDown();

    doc.text('To the Pastor');
    doc.text(receiving?.name || receivingName);
    if (receiving) {
      const address = parishAddressLine(receiving);
      if (address) doc.text(address);
    }
    doc.moveDown(1.2);

    doc.font('Helvetica-Bold').text(`RE: ${subject} for Baptismal Register Notation`);
    doc.moveDown();
    doc.font('Helvetica').text('Dear Father,');
    doc.moveDown(0.5);
    doc.text(letterIntro(type));
    doc.moveDown();

    doc.font('Helvetica-Bold').text('Person');
    doc.font('Helvetica');
    field(doc, 'Name', personName);
    field(doc, 'Date of birth', formatDateLong(pick('dateOfBirth', 'date_of_birth')));
    field(doc, 'Father', pick('fatherName', 'father_name'));
    field(doc, "Mother's maiden name", pick('motherMaidenName', 'mother_maiden_name'));
    doc.moveDown(0.6);

    doc.font('Helvetica-Bold').text('Baptism (as we have it on file)');
    doc.font('Helvetica');
    field(doc, 'Date of baptism', formatDateLong(pick('baptismDate', 'baptism_date')) || 'Not on file');
    field(doc, 'Church', withCity(pick('baptismChurch', 'baptism_church'), pick('baptismChurchCity', 'baptism_church_city')));
    field(doc, 'Your entry number', pick('baptismEntryNumber', 'baptism_entry_number'));
    doc.moveDown(0.6);

    if (type === 'annulment') {
      doc.font('Helvetica-Bold').text('Declaration of Nullity');
      doc.font('Helvetica');
      field(doc, 'Marriage to', d.spouseName as string);
      field(doc, 'Date of marriage', formatDateLong(d.marriageDate as string));
      field(doc, 'Place of marriage', d.church as string);
      field(doc, 'Marriage entry number', d.entryNumber as string);
      field(doc, 'Declaration of Nullity granted on', formatDateLong(n.event_date));
      field(doc, 'Tribunal reference', d.tribunalReference as string);
    } else {
      doc.font('Helvetica-Bold').text(type === 'death' ? 'Death' : 'Sacrament received');
      doc.font('Helvetica');
      if (type !== 'death') field(doc, 'Sacrament', sacramentLabel(type));
      field(doc, type === 'death' ? 'Date of death' : 'Date', formatDateLong(n.event_date));
      if (type === 'marriage') field(doc, 'Spouse', (d.spouseName as string) || 'Not recorded');
      if (type === 'confirmation') field(doc, 'Confirmation name', d.confirmationName as string);
      field(doc, 'Church', (d.church as string) || parish.name);
      field(doc, type === 'death' ? 'Funeral rites by' : 'Minister', d.minister as string);
      if (type === 'death') field(doc, 'Place of burial', d.burialPlace as string);
      field(doc, 'Our entry number', d.entryNumber as string);
    }
    doc.moveDown(1.2);

    doc.text('Thank you for your help in keeping the registers complete. Please contact our office with any questions.');
    doc.moveDown(1.5);
    doc.text('In Christ,');
    doc.moveDown(2.5);
    const lineY = doc.y;
    doc.moveTo(72, lineY).lineTo(300, lineY).stroke();
    doc.text('Pastor / Parish Administrator', 72, lineY + 4);
    doc.text(parish.name);
  });

  const entryPart = d.entryNumber ? `-${safeFilePart(String(d.entryNumber))}` : '';
  return { buffer, filename: `notification-letter-${type.replace(/_/g, '-')}${entryPart}.pdf`, type };
}

// ---------------------------------------------------------------------------
// Printed register
// ---------------------------------------------------------------------------
const REGISTER_TITLES: Record<string, string> = {
  baptism: 'Baptismal Register',
  first_communion: 'First Communion Register',
  confirmation: 'Confirmation Register',
  marriage: 'Marriage Register',
  death: 'Register of Deaths',
};

interface Column {
  header: string;
  width: number;
  value: (e: RegisterEntry) => string;
}

function joinLines(...parts: (string | null | undefined)[]): string {
  return parts.filter((p) => p && String(p).trim()).join('\n');
}

function registerColumns(type: RegisterType): Column[] {
  const s = (v: unknown) => (v === null || v === undefined ? '' : String(v));
  const entryCol: Column = { header: 'Entry', width: 66, value: (e) => e.entryNumber };
  switch (type) {
    case 'baptism':
      return [
        entryCol,
        {
          header: 'Name',
          width: 88,
          value: (e) =>
            joinLines(e.personName, e.sacramentType === 'profession_of_faith' ? '(Received into full communion)' : null),
        },
        { header: 'Date of Birth', width: 56, value: (e) => formatDateShort(e.dateOfBirth) },
        { header: 'Place of Birth', width: 60, value: (e) => s(e.placeOfBirth) },
        { header: 'Father', width: 68, value: (e) => s(e.fatherName) },
        { header: "Mother's Maiden Name", width: 68, value: (e) => s(e.motherMaidenName) },
        { header: 'Date', width: 56, value: (e) => formatDateShort(e.date) },
        { header: 'Minister', width: 68, value: (e) => s(e.minister) },
        { header: 'Godparents', width: 72, value: (e) => s(e.sponsors) },
        {
          header: 'Notations / Remarks',
          width: 118,
          value: (e) => joinLines(...((e.notations as string[]) || []), e.remarks),
        },
      ];
    case 'first_communion':
      return [
        entryCol,
        { header: 'Name', width: 106, value: (e) => e.personName },
        { header: 'Date of Birth', width: 58, value: (e) => formatDateShort(e.dateOfBirth) },
        { header: 'Age', width: 28, value: (e) => s(e.age) },
        { header: 'Baptism Date', width: 58, value: (e) => formatDateShort(e.baptismDate as string) },
        { header: 'Church of Baptism', width: 108, value: (e) => s(e.baptismChurch) },
        { header: 'Date', width: 58, value: (e) => formatDateShort(e.date) },
        { header: 'Residence', width: 120, value: (e) => s(e.residence) },
        { header: 'Minister / Remarks', width: 118, value: (e) => joinLines(e.minister, e.remarks) },
      ];
    case 'confirmation':
      return [
        entryCol,
        { header: 'Name', width: 98, value: (e) => e.personName },
        { header: 'Confirmation Name', width: 68, value: (e) => s(e.confirmationName) },
        { header: 'Date of Birth', width: 56, value: (e) => formatDateShort(e.dateOfBirth) },
        { header: 'Age', width: 28, value: (e) => s(e.age) },
        { header: 'Baptism Date', width: 56, value: (e) => formatDateShort(e.baptismDate as string) },
        { header: 'Church of Baptism', width: 94, value: (e) => s(e.baptismChurch) },
        { header: 'Date', width: 56, value: (e) => formatDateShort(e.date) },
        { header: 'Minister', width: 88, value: (e) => s(e.minister) },
        { header: 'Sponsor / Remarks', width: 110, value: (e) => joinLines(s(e.sponsor), e.remarks) },
      ];
    case 'marriage':
      return [
        entryCol,
        { header: 'Party', width: 118, value: (e) => e.personName },
        { header: 'Spouse', width: 118, value: (e) => s(e.spouseName) },
        { header: 'Date', width: 58, value: (e) => formatDateShort(e.date) },
        { header: 'Minister', width: 88, value: (e) => s(e.minister) },
        { header: 'Witnesses', width: 132, value: (e) => s(e.witnesses) },
        {
          header: 'Remarks',
          width: 140,
          value: (e) =>
            joinLines(
              e.marriageType === 'convalidation' ? 'Convalidation' : null,
              e.dispensationDetails ? `Dispensation: ${e.dispensationDetails}` : null,
              e.annulmentDate ? `Declaration of Nullity ${formatDateShort(e.annulmentDate as string)}` : null,
              e.remarks
            ),
        },
      ];
    case 'death':
      return [
        entryCol,
        { header: 'Name', width: 126, value: (e) => e.personName },
        { header: 'Date of Birth', width: 58, value: (e) => formatDateShort(e.dateOfBirth) },
        { header: 'Date of Death', width: 58, value: (e) => formatDateShort(e.deathDate as string) },
        { header: 'Burial Date', width: 58, value: (e) => formatDateShort(e.burialDate as string) },
        { header: 'Place of Burial', width: 140, value: (e) => s(e.burialPlace) },
        { header: 'Minister', width: 84, value: (e) => s(e.minister) },
        { header: 'Remarks', width: 130, value: (e) => s(e.remarks) },
      ];
  }
}

/** Trailing number of an entry number ("2026-BAP-1042" -> 1042), or null. */
export function entrySequence(entryNumber: string): number | null {
  const m = /(\d+)\s*$/.exec(entryNumber || '');
  return m ? Number(m[1]) : null;
}

export async function generateRegisterPdf(
  parishId: string,
  registerType: RegisterType,
  year: number,
  startEntry?: number | null,
  endEntry?: number | null
): Promise<PdfResult & { count: number }> {
  const parish = ownParish(parishId);
  let entries = loadRegisterEntries(parishId, registerType, year);
  if (startEntry != null || endEntry != null) {
    entries = entries.filter((e) => {
      const n = entrySequence(e.entryNumber);
      if (n === null) return false;
      return (startEntry == null || n >= startEntry) && (endEntry == null || n <= endEntry);
    });
  }

  const columns = registerColumns(registerType);
  const title = REGISTER_TITLES[registerType];
  const margin = 36;
  const cellPad = 3;
  const bodyFont = 7.5;
  const headerFont = 8;

  const buffer = await renderPdf(
    { size: 'LETTER', layout: 'landscape', margins: { top: margin, bottom: margin + 10, left: margin, right: margin } },
    `${title} ${year}`,
    (doc) => {
      const left = margin;
      const tableWidth = columns.reduce((sum, c) => sum + c.width, 0);
      const right = left + tableWidth;
      const bottomLimit = () => doc.page.height - doc.page.margins.bottom;

      const drawTitle = () => {
        doc.font('Helvetica-Bold').fontSize(14).text(parish.name, left, margin, { width: tableWidth, align: 'center' });
        doc.fontSize(11).text(`${title}  ${year}`, { width: tableWidth, align: 'center' });
        doc.moveDown(0.6);
      };

      const drawHeaderRow = (y: number): number => {
        doc.font('Helvetica-Bold').fontSize(headerFont);
        const height =
          Math.max(...columns.map((c) => doc.heightOfString(c.header, { width: c.width - cellPad * 2 }))) + cellPad * 2;
        let x = left;
        for (const c of columns) {
          doc.text(c.header, x + cellPad, y + cellPad, { width: c.width - cellPad * 2 });
          x += c.width;
        }
        doc.moveTo(left, y + height).lineTo(right, y + height).lineWidth(1).stroke();
        return y + height;
      };

      drawTitle();
      let y = drawHeaderRow(doc.y);

      if (entries.length === 0) {
        doc.font('Helvetica').fontSize(10).text(`No entries in this register for ${year}.`, left, y + 12, {
          width: tableWidth,
          align: 'center',
        });
      }

      for (const entry of entries) {
        doc.font('Helvetica').fontSize(bodyFont);
        const cells = columns.map((c) => c.value(entry) || '');
        const maxCellHeight = bottomLimit() - margin - 40; // what fits on an empty page under the header
        const heights = cells.map((text, i) => doc.heightOfString(text, { width: columns[i].width - cellPad * 2 }));
        const rowHeight = Math.min(maxCellHeight, Math.max(...heights)) + cellPad * 2;

        if (y + rowHeight > bottomLimit()) {
          doc.addPage();
          y = drawHeaderRow(margin);
          doc.font('Helvetica').fontSize(bodyFont);
        }

        let x = left;
        cells.forEach((text, i) => {
          const width = columns[i].width - cellPad * 2;
          // Only a cell longer than a whole page is cut short (with an ellipsis)
          const clip = heights[i] > maxCellHeight ? { height: maxCellHeight, ellipsis: true } : {};
          doc.text(text, x + cellPad, y + cellPad, { width, ...clip });
          x += columns[i].width;
        });
        y += rowHeight;
        doc.moveTo(left, y).lineTo(right, y).lineWidth(0.4).strokeColor('#999999').stroke().strokeColor('#000000');
      }

      pageNumbers(doc, `${title} ${year}    `);
    }
  );

  return { buffer, filename: `${registerType.replace(/_/g, '-')}-register-${year}.pdf`, count: entries.length };
}
