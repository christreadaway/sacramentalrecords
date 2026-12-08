// Suggestions for the review screen, read from a page's text.
//
// Register books are mostly handwritten, so this is deliberately cautious: it only picks
// up values next to a recognizable label (English, Spanish or Latin), such as
// "Father: ..." or "Padrinos: ...". The person reviewing always sees the page picture
// and the full text and corrects or completes everything before a record is created.
import { parseFlexibleDate } from './date-parse.js';

export interface ExtractedEntry {
  firstName?: string;
  middleName?: string;
  lastName?: string;
  dateOfBirth?: string; // YYYY-MM-DD when readable
  placeOfBirth?: string;
  fatherName?: string;
  motherMaidenName?: string;
  date?: string; // sacrament date, YYYY-MM-DD when readable
  dateText?: string; // the sacrament date as written, when it could not be converted
  minister?: string;
  entryNumber?: string;
  sponsors?: string;
  confirmationName?: string;
  spouseName?: string;
  witnesses?: string;
  burialDate?: string;
  burialPlace?: string;
}

type Field = keyof ExtractedEntry | 'fullName';

// Label patterns. Each must be followed by ":" "." "-" or at least two spaces before the value.
const LABELS: { field: Field; types?: string[]; pattern: RegExp }[] = [
  { field: 'entryNumber', pattern: /\b(?:entry\s*(?:no\.?|number|#)?|no\.|n[uú]mero|partida(?:\s*n[uú]m\.?)?|num\.)\s*[:#.]?\s*([0-9][0-9A-Za-z/-]{0,15})\b/i },
  { field: 'fullName', pattern: /^\s*(?:full\s+name|name|nombre|nomen|child|infant|bautizad[oa]|confirmand[oa]?|deceased|difunt[oa]|groom|novio|sponsus)\s*[:.-]\s*(.+)$/im },
  { field: 'dateOfBirth', pattern: /(?:date\s+of\s+birth|birth\s*date|born(?:\s+on)?|fecha\s+de\s+nacimiento|nacid[oa](?:\s+el)?|natus|nata)\s*[:.-]?\s+(.+)$/im },
  { field: 'placeOfBirth', pattern: /(?:place\s+of\s+birth|birthplace|lugar\s+de\s+nacimiento|locus\s+nativitatis)\s*[:.-]\s*(.+)$/im },
  { field: 'fatherName', pattern: /^\s*(?:father(?:'s\s+name)?|padre|pater)\s*[:.-]\s*(.+)$/im },
  { field: 'motherMaidenName', pattern: /^\s*(?:mother(?:'s\s+(?:maiden\s+)?name)?|madre|mater)\s*[:.-]\s*(.+)$/im },
  { field: 'sponsors', types: ['baptism', 'confirmation'], pattern: /^\s*(?:sponsors?|god\s*parents?|padrinos?|madrina|patrin[iu]s?|matrina)\s*[:.-]\s*(.+)$/im },
  { field: 'confirmationName', types: ['confirmation'], pattern: /(?:confirmation\s+name|nombre\s+de\s+confirmaci[oó]n|nomen\s+confirmationis)\s*[:.-]\s*(.+)$/im },
  { field: 'spouseName', types: ['marriage'], pattern: /^\s*(?:spouse|bride|wife|husband|novia|esposa|esposo|sponsa)\s*[:.-]\s*(.+)$/im },
  { field: 'witnesses', types: ['marriage'], pattern: /^\s*(?:witness(?:es)?|testigos?|testes)\s*[:.-]\s*(.+)$/im },
  { field: 'burialPlace', types: ['death'], pattern: /(?:place\s+of\s+burial|burial\s+place|buried\s+(?:at|in)|cementerio|cemetery|sepult(?:ura|us)\s+in)\s*[:.-]?\s*(.+)$/im },
  { field: 'burialDate', types: ['death'], pattern: /(?:date\s+of\s+burial|burial\s+date|buried\s+on|fecha\s+de\s+sepultura)\s*[:.-]?\s*(.+)$/im },
  { field: 'minister', pattern: /^\s*(?:minister|officiant|celebrant|priest|ministro|sacerdote|p[aá]rroco|baptizavit|baptized\s+by|confirmed\s+by|married\s+by|officiated\s+by)\s*[:.-]\s*(.+)$/im },
];

const SACRAMENT_DATE_LABELS: Record<string, RegExp> = {
  baptism: /(?:date\s+of\s+baptism|baptism\s+date|baptized\s+on|fecha\s+de\s+bautismo|bautizad[oa]\s+el|baptizat[ua]s?\s+die)\s*[:.-]?\s+(.+)$/im,
  first_communion: /(?:date\s+of\s+(?:first\s+)?communion|first\s+communion\s+date|fecha\s+de\s+(?:primera\s+)?comuni[oó]n)\s*[:.-]?\s+(.+)$/im,
  confirmation: /(?:date\s+of\s+confirmation|confirmation\s+date|confirmed\s+on|fecha\s+de\s+confirmaci[oó]n)\s*[:.-]?\s+(.+)$/im,
  marriage: /(?:date\s+of\s+marriage|marriage\s+date|married\s+on|fecha\s+de\s+matrimonio)\s*[:.-]?\s+(.+)$/im,
  death: /(?:date\s+of\s+death|death\s+date|died\s+on|fecha\s+de\s+(?:defunci[oó]n|muerte)|obiit)\s*[:.-]?\s+(.+)$/im,
};

const GENERIC_DATE = /^\s*(?:date|fecha|die)\s*[:.-]\s*(.+)$/im;

function clean(value: string): string {
  return value
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s:.,;-]+|[\s:,;-]+$/g, '')
    .slice(0, 200);
}

function splitName(full: string): Pick<ExtractedEntry, 'firstName' | 'middleName' | 'lastName'> {
  const tokens = full.split(/\s+/).filter((t) => /\p{L}/u.test(t));
  if (tokens.length === 0) return {};
  if (tokens.length === 1) return { firstName: tokens[0] };
  return {
    firstName: tokens[0],
    lastName: tokens[tokens.length - 1],
    middleName: tokens.length > 2 ? tokens.slice(1, -1).join(' ') : undefined,
  };
}

/** Best-effort suggestions for one register entry. Fields that were not found are left out. */
export function extractEntryFromText(text: string, registerType: string): ExtractedEntry {
  const result: ExtractedEntry = {};
  if (!text) return result;

  for (const { field, types, pattern } of LABELS) {
    if (types && !types.includes(registerType)) continue;
    const match = pattern.exec(text);
    if (!match) continue;
    const value = clean(match[1]);
    if (!value) continue;
    if (field === 'fullName') {
      Object.assign(result, splitName(value));
    } else if (field === 'dateOfBirth' || field === 'burialDate') {
      const iso = parseFlexibleDate(value);
      if (iso) result[field] = iso;
    } else {
      (result as Record<string, string>)[field] = value;
    }
  }

  const dateMatch = (SACRAMENT_DATE_LABELS[registerType] || GENERIC_DATE).exec(text) || GENERIC_DATE.exec(text);
  if (dateMatch) {
    const written = clean(dateMatch[1]);
    const iso = parseFlexibleDate(written);
    if (iso) result.date = iso;
    else if (written) result.dateText = written;
  }
  return result;
}
