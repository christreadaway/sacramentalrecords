// Plain-language labels for the record pages. Parish secretaries read these, so
// they say what something means rather than what it is called in the database.
import { formatDate } from '../../utils/dates';
import type { PersonRecord } from '../../types/records';

export const REGISTER_TITLES: Record<string, string> = {
  baptism: 'Baptismal Register',
  first_communion: 'First Communion Register',
  confirmation: 'Confirmation Register',
  marriage: 'Marriage Register',
  death: 'Death Register',
};

/** Short names for buttons and headings ("Record this confirmation?"). */
export const ENTRY_NOUNS: Record<string, string> = {
  baptism: 'baptism',
  first_communion: 'First Communion',
  confirmation: 'confirmation',
  marriage: 'marriage',
  death: 'death',
  profession_of_faith: 'profession of faith',
};

export const MINISTER_TYPE_LABELS: Record<string, string> = {
  priest: 'Priest',
  deacon: 'Deacon',
  bishop: 'Bishop',
};

export const MARRIAGE_TYPE_LABELS: Record<string, string> = {
  standard: 'Both spouses Catholic',
  with_dispensation: 'With a dispensation (for example, one spouse is not Catholic)',
  convalidation: 'Convalidation (an existing civil marriage received in the Church)',
};

/** Status of a notice to another parish, said plainly. */
export const NOTICE_STATUS_LABELS: Record<string, string> = {
  pending: 'Not sent yet',
  sent: 'Sent, waiting for their parish',
  received: 'Received by their parish',
  recorded: 'Written in their baptismal register',
};

/** The same statuses, seen from the parish that receives the notice. */
export const INCOMING_NOTICE_STATUS_LABELS: Record<string, string> = {
  pending: 'Not sent yet',
  sent: 'New, not yet opened',
  received: 'To write in our register',
  recorded: 'Written in our register',
};

export function noticeStatusLabel(status: string | null | undefined, direction: 'outgoing' | 'incoming' = 'outgoing'): string {
  if (!status) return '';
  const labels = direction === 'incoming' ? INCOMING_NOTICE_STATUS_LABELS : NOTICE_STATUS_LABELS;
  return labels[status] || status;
}

export const NOTICE_STATUS_BADGE: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-900',
  sent: 'bg-blue-100 text-blue-900',
  received: 'bg-purple-100 text-purple-900',
  recorded: 'bg-green-100 text-green-900',
};

/** Label for the main date of an entry. */
export function dateLabelFor(type: string): string {
  switch (type) {
    case 'baptism':
      return 'Date of baptism';
    case 'first_communion':
      return 'Date of First Communion';
    case 'confirmation':
      return 'Date of confirmation';
    case 'marriage':
      return 'Date of marriage';
    case 'death':
      return 'Date of death';
    case 'profession_of_faith':
      return 'Date of profession of faith';
    default:
      return 'Date';
  }
}

export function fullName(p: { firstName?: string | null; middleName?: string | null; lastName?: string | null }): string {
  return [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ');
}

export type BaptismStatusKind = 'here' | 'elsewhere_linked' | 'elsewhere_unlinked' | 'other_church' | 'unknown';

/**
 * Where this person's baptismal record is kept. Mirrors the server rule:
 * our parish keeps it when isBaptizedHere is set or the baptismal parish is our own.
 */
export function baptismStatus(person: PersonRecord, ourParishId: string | undefined): BaptismStatusKind {
  if (person.isBaptizedHere || (!!ourParishId && person.baptismParishId === ourParishId)) return 'here';
  if (person.otherDenomination) return 'other_church';
  if (person.baptismParishId) return 'elsewhere_linked';
  if (person.baptismChurch) return 'elsewhere_unlinked';
  return 'unknown';
}

/** One-line summary for lists. */
export function baptismSummary(person: PersonRecord, ourParishId: string | undefined): { label: string; tone: string } {
  switch (baptismStatus(person, ourParishId)) {
    case 'here':
      return { label: 'Baptized at our parish', tone: 'bg-green-100 text-green-900' };
    case 'elsewhere_linked':
    case 'elsewhere_unlinked':
      return { label: 'Baptized at another parish', tone: 'bg-blue-100 text-blue-900' };
    case 'other_church':
      return {
        label: person.professionOfFaithDate
          ? `Received into full communion ${formatDate(person.professionOfFaithDate)}`
          : 'Baptized in another Christian church',
        tone: 'bg-purple-100 text-purple-900',
      };
    default:
      return { label: 'Baptism not recorded', tone: 'bg-gray-100 text-gray-800' };
  }
}
