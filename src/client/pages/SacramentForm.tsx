import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api from '../utils/api';
import { formatDate, formatDateLong, todayIso } from '../utils/dates';
import { useAuth } from '../contexts/AuthContext';
import { ErrorAlert, Field, LoadingState, WarningAlert, sacramentLabel } from '../components/ui';
import PersonSearch from '../components/records/PersonSearch';
import EntrySavedPanel, { type SavedEntrySummary } from '../components/records/EntrySavedPanel';
import { ENTRY_NOUNS, MARRIAGE_TYPE_LABELS, REGISTER_TITLES, baptismStatus, dateLabelFor, fullName } from '../components/records/labels';
import {
  ENTRY_TYPES,
  isEntryType,
  isNotifiable,
  type BatchCreateResponse,
  type CreateEntryResponse,
  type EntryDetails,
  type EntryRecord,
  type EntryType,
  type PersonDetailResponse,
  type PersonRecord,
} from '../types/records';
import type { MinisterType, QuickSearchResult } from '../types';

interface SacramentFormProps {
  batch?: boolean;
}

interface FormState {
  date: string;
  church: string;
  churchCity: string;
  minister: string;
  ministerType: MinisterType;
  entryNumber: string;
  remarks: string;
  // details
  sponsors: string;
  sponsor: string;
  confirmationName: string;
  residence: string;
  spousePersonId: string;
  spouseName: string;
  marriageType: string;
  witnesses: string;
  dispensationDetails: string;
  includedMass: boolean;
  funeralDate: string;
  burialDate: string;
  burialPlace: string;
}

const BATCH_TYPES = ['profession_of_faith', 'baptism', 'confirmation', 'first_communion'] as const;
type BatchType = (typeof BATCH_TYPES)[number];

const BATCH_LABELS: Record<BatchType, { label: string; hint: string }> = {
  profession_of_faith: {
    label: 'Profession of Faith',
    hint: 'For someone already validly baptized in another Christian church, received into full communion.',
  },
  baptism: { label: 'Baptism', hint: 'For someone who has never been baptized.' },
  confirmation: { label: 'Confirmation', hint: '' },
  first_communion: { label: 'First Communion', hint: '' },
};

const TEXT_DETAIL_KEYS = [
  'sponsors',
  'sponsor',
  'confirmationName',
  'residence',
  'spousePersonId',
  'spouseName',
  'marriageType',
  'witnesses',
  'dispensationDetails',
  'funeralDate',
  'burialDate',
  'burialPlace',
] as const;

/** Which detail keys each entry type uses. */
const DETAIL_KEYS_FOR: Record<EntryType, readonly (typeof TEXT_DETAIL_KEYS)[number][]> = {
  baptism: ['sponsors'],
  first_communion: ['residence'],
  confirmation: ['confirmationName', 'sponsor'],
  marriage: ['spousePersonId', 'spouseName', 'marriageType', 'witnesses', 'dispensationDetails'],
  death: ['funeralDate', 'burialDate', 'burialPlace'],
  profession_of_faith: [],
};

function emptyForm(church = '', churchCity = ''): FormState {
  return {
    date: '',
    church,
    churchCity,
    minister: '',
    ministerType: 'priest',
    entryNumber: '',
    remarks: '',
    sponsors: '',
    sponsor: '',
    confirmationName: '',
    residence: '',
    spousePersonId: '',
    spouseName: '',
    marriageType: 'standard',
    witnesses: '',
    dispensationDetails: '',
    includedMass: true,
    funeralDate: '',
    burialDate: '',
    burialPlace: '',
  };
}

function formFromEntry(entry: EntryRecord): FormState {
  const d = (entry.details || {}) as Record<string, unknown>;
  const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
  return {
    date: entry.date || '',
    church: entry.church || '',
    churchCity: entry.churchCity || '',
    minister: entry.minister || '',
    ministerType: (entry.ministerType || 'priest') as MinisterType,
    entryNumber: entry.entryNumber || '',
    remarks: entry.remarks || '',
    sponsors: str(d.sponsors),
    sponsor: str(d.sponsor),
    confirmationName: str(d.confirmationName),
    residence: str(d.residence),
    spousePersonId: str(d.spousePersonId),
    spouseName: str(d.spouseName),
    marriageType: str(d.marriageType) || 'standard',
    witnesses: str(d.witnesses),
    dispensationDetails: str(d.dispensationDetails),
    includedMass: d.includedMass === undefined ? true : !!d.includedMass,
    funeralDate: str(d.funeralDate),
    burialDate: str(d.burialDate),
    burialPlace: str(d.burialPlace),
  };
}

/** Details for a new entry: only the keys this type uses, and only non-empty ones. */
function newDetails(type: EntryType, form: FormState): EntryDetails {
  const details: Record<string, unknown> = {};
  for (const key of DETAIL_KEYS_FOR[type]) {
    if (key === 'dispensationDetails' && form.marriageType !== 'with_dispensation') continue;
    const v = form[key].trim();
    if (v) details[key] = v;
  }
  if (type === 'marriage') details.includedMass = form.includedMass;
  return details as EntryDetails;
}

/** Details for a corrected entry: keep keys this form does not show, update the ones it does. */
function correctedDetails(type: EntryType, original: EntryDetails, form: FormState): EntryDetails {
  const details: Record<string, unknown> = { ...(original || {}) };
  for (const key of DETAIL_KEYS_FOR[type]) {
    const v = form[key].trim();
    if (key === 'dispensationDetails' && form.marriageType !== 'with_dispensation') {
      delete details[key];
      continue;
    }
    if (v) details[key] = v;
    else delete details[key];
  }
  if (type === 'marriage') details.includedMass = form.includedMass;
  return details as EntryDetails;
}

function registerOf(type: string): string {
  return type === 'profession_of_faith' ? 'baptism' : type;
}

export default function SacramentForm({ batch = false }: SacramentFormProps) {
  const { personId, eventId } = useParams<{ personId?: string; eventId?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, parish } = useAuth();
  const ourParishId = user?.parishId || parish?.id;
  const mode: 'edit' | 'batch' | 'single' = eventId ? 'edit' : batch ? 'batch' : 'single';

  const typeParam = searchParams.get('type');
  const [sacramentType, setSacramentType] = useState<EntryType>(isEntryType(typeParam) ? typeParam : 'baptism');
  const [form, setForm] = useState<FormState>(() => emptyForm(parish?.name || '', parish?.city || ''));
  const [batchTypes, setBatchTypes] = useState<Record<BatchType, boolean>>({
    profession_of_faith: false,
    baptism: false,
    confirmation: true,
    first_communion: true,
  });

  const [person, setPerson] = useState<PersonRecord | null>(null);
  const [personEvents, setPersonEvents] = useState<EntryRecord[]>([]);
  const [editing, setEditing] = useState<EntryRecord | null>(null);
  const [loading, setLoading] = useState(!!personId || !!eventId);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [personLoading, setPersonLoading] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const [saved, setSaved] = useState<{ entries: SavedEntrySummary[]; warnings: string[]; notificationIds: string[] } | null>(null);
  // Birth and parent details the Baptismal Register needs (canon 877), filled in here when missing
  const [birthFix, setBirthFix] = useState({ dateOfBirth: '', placeOfBirth: '', fatherName: '', motherMaidenName: '' });

  const loadPerson = useCallback(async (id: string) => {
    const response: PersonDetailResponse = await api.getPerson(id);
    setPerson(response.person);
    setPersonEvents(response.events || []);
    return response;
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      if (eventId) {
        const entry: EntryRecord = await api.getSacrament(eventId);
        setEditing(entry);
        setSacramentType(entry.sacramentType);
        setForm(formFromEntry(entry));
        try {
          await loadPerson(entry.personId);
        } catch {
          // The entry can still be corrected without the person summary
          setPerson(null);
        }
      } else if (personId) {
        await loadPerson(personId);
      }
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  }, [eventId, personId, loadPerson]);

  useEffect(() => {
    if (eventId || personId) load();
  }, [eventId, personId, load]);

  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [error]);

  // A baptism already noted on the person's record (but not yet in the register) fills the form
  useEffect(() => {
    if (mode !== 'single' || sacramentType !== 'baptism' || !person) return;
    if (baptismStatus(person, ourParishId) !== 'here') return;
    setForm((prev) => ({
      ...prev,
      date: prev.date || person.baptismDate || '',
      minister: prev.minister || person.baptismMinister || '',
      ministerType: (prev.minister ? prev.ministerType : (person.baptismMinisterType as MinisterType)) || prev.ministerType,
      sponsors: prev.sponsors || person.baptismSponsors || '',
    }));
  }, [mode, sacramentType, person, ourParishId]);

  // Once-only sacraments the person already has: they cannot be recorded again
  const recorded = new Map<string, EntryRecord>();
  for (const e of personEvents) if (e.sacramentType !== 'marriage' && !recorded.has(e.sacramentType)) recorded.set(e.sacramentType, e);
  const recordedKey = Array.from(recorded.keys()).sort().join(',');

  useEffect(() => {
    if (mode !== 'batch' || !recordedKey) return;
    const done = recordedKey.split(',');
    setBatchTypes((prev) => {
      const next = { ...prev };
      for (const t of BATCH_TYPES) if (done.includes(t)) next[t] = false;
      return next;
    });
  }, [mode, recordedKey]);

  const selectPerson = async (result: QuickSearchResult) => {
    setPersonLoading(true);
    setError(null);
    try {
      await loadPerson(result.id);
    } catch (err) {
      setError(err);
    } finally {
      setPersonLoading(false);
    }
  };

  const personName = person ? fullName(person) : editing?.personName || '';

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  // ------------------------------------------------------------------ validation and saving
  const chosenBatch = BATCH_TYPES.filter((t) => batchTypes[t]);
  const typesInForm: EntryType[] = mode === 'batch' ? chosenBatch : [sacramentType];
  const alreadyRecorded = mode === 'edit' ? [] : typesInForm.filter((t) => recorded.has(t)).map((t) => recorded.get(t)!);

  /** Which birth details are missing for a new, automatically numbered baptism entry. */
  const birthNeeds = (() => {
    const none = { any: false, dateOfBirth: false, placeOfBirth: false, parents: false };
    if (!person || mode === 'edit' || !typesInForm.includes('baptism')) return none;
    if (mode === 'single' && form.entryNumber.trim()) return none; // copied from an old book: exempt
    const needs = {
      dateOfBirth: !person.dateOfBirth,
      placeOfBirth: !person.placeOfBirth,
      parents: !person.fatherName && !person.motherMaidenName,
    };
    return { ...needs, any: needs.dateOfBirth || needs.placeOfBirth || needs.parents };
  })();

  const validate = (): string | null => {
    if (!person && mode !== 'edit') return 'Choose the person first.';
    if (!form.date) return mode === 'batch' ? 'Enter the date of the celebration.' : `Enter the ${dateLabelFor(sacramentType).toLowerCase()}.`;
    if (form.date > todayIso()) return 'The date cannot be in the future.';
    if (!form.church.trim()) return 'Enter the church.';
    if (!form.minister.trim()) return 'Enter the name of the minister.';
    if (alreadyRecorded.length > 0) {
      const e = alreadyRecorded[0];
      return `${personName} already has a ${sacramentLabel(e.sacramentType)} entry (${e.entryNumber}). It is received once; correct that entry instead.`;
    }
    if (birthNeeds.any) {
      const missing: string[] = [];
      if (birthNeeds.dateOfBirth && !birthFix.dateOfBirth) missing.push('date of birth');
      if (birthNeeds.placeOfBirth && !birthFix.placeOfBirth.trim()) missing.push('place of birth');
      if (birthNeeds.parents && !birthFix.fatherName.trim() && !birthFix.motherMaidenName.trim()) missing.push("at least one parent's name");
      const list = missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}` : missing[0];
      if (missing.length > 0) return `The Baptismal Register needs the ${list}. Fill ${missing.length === 1 ? 'it' : 'them'} in under "For the Baptismal Register".`;
      if (birthFix.dateOfBirth && birthFix.dateOfBirth > form.date) return 'The date of birth is after the date of baptism.';
    }
    if (mode === 'batch') {
      if (chosenBatch.length === 0) return 'Tick at least one sacrament to record.';
      if (batchTypes.baptism && batchTypes.profession_of_faith)
        return 'Choose Baptism or Profession of Faith, not both. Someone already baptized makes a profession of faith instead.';
      return null;
    }
    if (sacramentType === 'marriage' && !form.spouseName.trim() && !form.spousePersonId) return "Enter the spouse's name or link the spouse's record.";
    if (sacramentType === 'death') {
      if (form.funeralDate && form.funeralDate < form.date) return 'The funeral date is before the date of death.';
      if (form.burialDate && form.burialDate < form.date) return 'The burial date is before the date of death.';
    }
    return null;
  };

  /** Save the missing birth details to the person's record before the baptism entry is made. */
  const saveBirthDetails = async () => {
    if (!person || !birthNeeds.any) return;
    const payload: Record<string, string> = {};
    if (birthNeeds.dateOfBirth && birthFix.dateOfBirth) payload.dateOfBirth = birthFix.dateOfBirth;
    if (birthNeeds.placeOfBirth && birthFix.placeOfBirth.trim()) payload.placeOfBirth = birthFix.placeOfBirth.trim();
    if (birthNeeds.parents) {
      if (birthFix.fatherName.trim()) payload.fatherName = birthFix.fatherName.trim();
      if (birthFix.motherMaidenName.trim()) payload.motherMaidenName = birthFix.motherMaidenName.trim();
    }
    if (Object.keys(payload).length === 0) return;
    const updated: PersonRecord = await api.updatePerson(person.id, payload);
    if (updated && updated.id) setPerson(updated);
  };

  const common = () => ({
    date: form.date,
    church: form.church.trim(),
    churchCity: form.churchCity.trim() || undefined,
    minister: form.minister.trim(),
    ministerType: form.ministerType,
  });

  const saveSingle = async () => {
    if (!person) return;
    const noun = ENTRY_NOUNS[sacramentType];
    const numberText = form.entryNumber.trim() ? ` as entry ${form.entryNumber.trim()}` : '';
    if (!window.confirm(`Record this ${noun}${numberText}? It will receive a permanent register entry number.`)) return;
    setSaving(true);
    await saveBirthDetails();
    const result: CreateEntryResponse = await api.createSacrament({
      personId: person.id,
      sacramentType,
      ...common(),
      entryNumber: form.entryNumber.trim() || undefined,
      details: newDetails(sacramentType, form),
      remarks: form.remarks.trim() || undefined,
    });
    setSaved({
      entries: [{ id: result.id, sacramentType, entryNumber: result.entryNumber }],
      warnings: result.warnings || [],
      notificationIds: result.notificationIds || [],
    });
  };

  const saveBatch = async () => {
    if (!person) return;
    const names = chosenBatch.map((t) => BATCH_LABELS[t].label).join(', ');
    if (!window.confirm(`Record ${chosenBatch.length === 1 ? 'this sacrament' : `these ${chosenBatch.length} sacraments`} (${names}) for ${fullName(person)}? Each will receive a permanent register entry number.`))
      return;
    setSaving(true);
    await saveBirthDetails();
    const events = chosenBatch.map((type) => ({ ...common(), sacramentType: type, details: newDetails(type, form) }));
    const result: BatchCreateResponse = await api.createBatchSacraments(person.id, events);
    setSaved({
      entries: (result.created || []).map((c) => ({ id: c.id, sacramentType: c.sacramentType, entryNumber: c.entryNumber })),
      warnings: result.warnings || [],
      notificationIds: result.notificationIds || [],
    });
  };

  const saveCorrection = async () => {
    if (!editing) return;
    const payload: Record<string, unknown> = {};
    const before = formFromEntry(editing);
    for (const key of ['date', 'church', 'churchCity', 'minister', 'ministerType', 'entryNumber', 'remarks'] as const) {
      const now = typeof form[key] === 'string' ? (form[key] as string).trim() : form[key];
      if (now !== before[key]) payload[key] = now;
    }
    const details = correctedDetails(editing.sacramentType, editing.details, form);
    if (JSON.stringify(details) !== JSON.stringify(editing.details || {})) payload.details = details;
    if (Object.keys(payload).length === 0) {
      navigate(`/persons/${editing.personId}`, { state: { message: 'No changes were made to the entry.' } });
      return;
    }
    setSaving(true);
    const updated: CreateEntryResponse = await api.updateSacrament(editing.id, payload);
    const notices = updated?.notificationIds?.length || 0;
    navigate(`/persons/${editing.personId}`, {
      state: {
        message:
          `Entry ${updated?.entryNumber || editing.entryNumber} was corrected. The earlier version is kept in the record's history.` +
          (notices > 0
            ? ` ${notices === 1 ? 'A notice was' : `${notices} notices were`} created for the parish of baptism; send ${notices === 1 ? 'it' : 'them'} from Notifications.`
            : ''),
        warnings: updated?.warnings || [],
      },
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    try {
      if (mode === 'edit') await saveCorrection();
      else if (mode === 'batch') await saveBatch();
      else await saveSingle();
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  };

  const recordAnother = () => {
    setSaved(null);
    setError(null);
    setForm(emptyForm(parish?.name || '', parish?.city || ''));
    if (person) loadPerson(person.id).catch(() => undefined);
    window.scrollTo({ top: 0 });
  };

  // ------------------------------------------------------------------ render
  const cancelTo = editing
    ? `/persons/${editing.personId}`
    : person && personId
      ? `/persons/${person.id}`
      : isEntryType(typeParam)
        ? `/registers/${registerOf(typeParam)}`
        : '/persons';

  const title =
    mode === 'edit'
      ? `Correct a ${sacramentLabel(sacramentType)} entry`
      : mode === 'batch'
        ? 'Easter Vigil, several sacraments at once'
        : 'Record a sacrament';

  if (loading) return <LoadingState label="Loading..." />;

  if (loadError) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
        <ErrorAlert error={loadError} onRetry={load} />
        <Link to={cancelTo} className="text-sm font-medium text-church-navy underline">
          Go back
        </Link>
      </div>
    );
  }

  if (saved && person) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
        <EntrySavedPanel
          personId={person.id}
          personName={personName}
          entries={saved.entries}
          warnings={saved.warnings}
          notificationIds={saved.notificationIds}
          noticeRecipient={person.baptismChurch}
          onRecordAnother={recordAnother}
        />
      </div>
    );
  }

  const today = todayIso();
  const status = person ? baptismStatus(person, ourParishId) : null;
  const shows = (t: EntryType) => typesInForm.includes(t);
  const isDeath = mode !== 'batch' && sacramentType === 'death';

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6">
        <Link to={cancelTo} className="text-sm font-medium text-church-navy underline">
          &larr; Back
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-gray-900">{title}</h1>
        {mode === 'batch' && (
          <p className="mt-1 text-gray-700">
            For adults received at the Easter Vigil (or another celebration) who receive several sacraments on the same day. Each one gets
            its own register entry.
          </p>
        )}
        {mode === 'edit' && editing && (
          <p className="mt-1 text-gray-700">
            Entry <span className="font-medium">{editing.entryNumber}</span> in the {REGISTER_TITLES[registerOf(editing.sacramentType)]}. Fix
            what was entered wrongly and save. The earlier version is kept in the record's history, so nothing is lost.
            {editing.sacramentType === 'baptism' && " Correcting a baptism also updates the person's baptism details."}
          </p>
        )}
      </div>

      {/* Person */}
      {!person && mode !== 'edit' ? (
        <section className="card mb-6" aria-labelledby="person-heading">
          <h2 id="person-heading" className="mb-4 text-lg font-semibold text-gray-900">
            Who received the sacrament?
          </h2>
          <PersonSearch
            id="person-search"
            label="Find the person"
            hint="Search our parish records by name. If the person is not in the records yet, add them first."
            onSelect={selectPerson}
            showAddLink
            autoFocus
          />
          {personLoading && <LoadingState label="Opening the record..." />}
          {!personLoading && <ErrorAlert error={error} className="mt-3" />}
        </section>
      ) : (
        <section className="card mb-6 bg-blue-50" aria-label="Person">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold text-gray-900">{personName}</h2>
              {person && (
                <p className="text-sm text-gray-700">
                  {person.dateOfBirth ? `Born ${formatDate(person.dateOfBirth)}` : 'Date of birth not recorded'}
                  {person.baptismChurch && !person.otherDenomination && ` · Baptized at ${person.baptismChurch}`}
                  {person.otherDenomination && ` · Baptized ${person.otherDenomination}`}
                </p>
              )}
            </div>
            {!personId && mode !== 'edit' && (
              <button
                type="button"
                onClick={() => {
                  setPerson(null);
                  setPersonEvents([]);
                }}
                className="text-sm font-medium text-church-navy underline"
              >
                Choose a different person
              </button>
            )}
          </div>
        </section>
      )}

      {(person || mode === 'edit') && (
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* What is being recorded */}
          {mode === 'single' && (
            <fieldset className="card">
              <legend className="sr-only">Sacrament</legend>
              <h2 className="mb-4 text-lg font-semibold text-gray-900" aria-hidden="true">
                Which sacrament?
              </h2>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                {ENTRY_TYPES.map((type) => {
                  const done = recorded.get(type);
                  return (
                    <label
                      key={type}
                      className={`flex items-start gap-2 rounded-lg border-2 p-3 focus-within:ring-2 focus-within:ring-church-navy ${
                        sacramentType === type
                          ? 'border-church-navy bg-blue-50'
                          : done
                            ? 'cursor-not-allowed border-gray-200 bg-gray-50 text-gray-500'
                            : 'cursor-pointer border-gray-200 hover:border-gray-400'
                      }`}
                    >
                      <input
                        type="radio"
                        name="sacramentType"
                        value={type}
                        checked={sacramentType === type}
                        disabled={!!done && sacramentType !== type}
                        onChange={() => setSacramentType(type)}
                        className="mt-1"
                      />
                      <span>
                        <span className="block font-medium">{type === 'profession_of_faith' ? 'Profession of Faith' : sacramentLabel(type)}</span>
                        {done && <span className="block text-xs">Already recorded ({done.entryNumber})</span>}
                      </span>
                    </label>
                  );
                })}
              </div>
              {sacramentType === 'profession_of_faith' && (
                <p className="mt-3 text-sm text-gray-700">
                  For someone validly baptized in another Christian church who is received into full communion. It is entered in the
                  Baptismal Register.
                </p>
              )}
            </fieldset>
          )}

          {mode === 'batch' && (
            <fieldset className="card">
              <legend className="sr-only">Sacraments to record</legend>
              <h2 className="mb-4 text-lg font-semibold text-gray-900" aria-hidden="true">
                Which sacraments did they receive?
              </h2>
              <div className="space-y-2">
                {BATCH_TYPES.map((type) => {
                  const done = recorded.get(type);
                  return (
                    <label
                      key={type}
                      className={`flex items-start gap-3 rounded-md border border-gray-200 p-3 ${done ? 'bg-gray-50 text-gray-500' : 'hover:bg-gray-50'}`}
                    >
                      <input
                        type="checkbox"
                        checked={batchTypes[type]}
                        disabled={!!done && !batchTypes[type]}
                        onChange={(e) => setBatchTypes((prev) => ({ ...prev, [type]: e.target.checked }))}
                        className="mt-1"
                      />
                      <span>
                        <span className="font-medium">{BATCH_LABELS[type].label}</span>
                        {done ? (
                          <span className="block text-sm">
                            Already recorded ({done.entryNumber}, {formatDate(done.date)})
                          </span>
                        ) : (
                          BATCH_LABELS[type].hint && <span className="block text-sm text-gray-600">{BATCH_LABELS[type].hint}</span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}

          {/* Helpful warnings about this person */}
          {person &&
            alreadyRecorded.map((ex) => (
              <WarningAlert key={ex.id}>
                {personName} already has a {sacramentLabel(ex.sacramentType)} entry ({ex.entryNumber}, {formatDateLong(ex.date)}). To fix a
                mistake in it,{' '}
                <Link to={`/sacraments/${ex.id}/edit`} className="font-medium underline">
                  correct that entry
                </Link>{' '}
                instead of recording a new one.
              </WarningAlert>
            ))}
          {person && person.otherDenomination && shows('baptism') && mode !== 'edit' && (
            <WarningAlert>
              {personName} was baptized in another Christian church ({person.otherDenomination}). A valid baptism is not repeated, so record a
              Profession of Faith instead.
            </WarningAlert>
          )}
          {person && mode !== 'edit' && typesInForm.some((t) => isNotifiable(t)) && (
            <>
              {(status === 'elsewhere_linked' || status === 'elsewhere_unlinked') && (
                <p className="rounded-md bg-blue-50 p-3 text-sm text-blue-900">
                  {personName} was baptized at {person.baptismChurch || 'another parish'}. A notice for that parish is created automatically so
                  they can note this in their baptismal register.
                </p>
              )}
              {status === 'unknown' && (
                <WarningAlert>
                  {personName}'s parish of baptism is not on file, so no notice to it can be created.{' '}
                  <Link to={`/persons/${person.id}/edit`} className="font-medium underline">
                    Add the parish of baptism
                  </Link>{' '}
                  first if you know it.
                </WarningAlert>
              )}
            </>
          )}

          {/* Date, place, minister */}
          <fieldset className="card">
            <legend className="sr-only">Date, place, and minister</legend>
            <h2 className="mb-4 text-lg font-semibold text-gray-900" aria-hidden="true">
              {isDeath ? 'Death and funeral' : 'Date, place, and minister'}
            </h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field
                id="date"
                label={mode === 'batch' ? 'Date of the celebration' : dateLabelFor(sacramentType)}
                required
                hint={isDeath ? 'The day the person died. Funeral and burial dates go below.' : undefined}
              >
                <input id="date" type="date" value={form.date} max={today} onChange={(e) => set('date', e.target.value)} required className="input" />
              </Field>
              <div className="hidden md:block" aria-hidden="true" />
              <Field id="church" label={isDeath ? 'Church of the funeral' : 'Church'} required>
                <input id="church" type="text" value={form.church} onChange={(e) => set('church', e.target.value)} required className="input" />
              </Field>
              <Field id="churchCity" label="City">
                <input id="churchCity" type="text" value={form.churchCity} onChange={(e) => set('churchCity', e.target.value)} className="input" />
              </Field>
              <Field id="minister" label={isDeath ? 'Priest or deacon who celebrated the funeral' : 'Minister'} required hint="For example, Fr. John Doe">
                <input id="minister" type="text" value={form.minister} onChange={(e) => set('minister', e.target.value)} required className="input" />
              </Field>
              <Field
                id="ministerType"
                label="The minister is a"
                required
                hint={
                  mode === 'batch' || sacramentType === 'confirmation'
                    ? 'A priest confirms adults he baptizes or receives (for example at the Easter Vigil).'
                    : undefined
                }
              >
                <select
                  id="ministerType"
                  value={form.ministerType}
                  onChange={(e) => set('ministerType', e.target.value as MinisterType)}
                  required
                  className="input"
                >
                  <option value="priest">Priest</option>
                  <option value="deacon">Deacon</option>
                  <option value="bishop">Bishop</option>
                </select>
              </Field>
              {mode !== 'batch' && (
                <div className="md:col-span-2">
                  <Field
                    id="entryNumber"
                    label={mode === 'edit' ? 'Register entry number' : 'Book entry number (optional)'}
                    required={mode === 'edit'}
                    hint={
                      mode === 'edit'
                        ? 'Change it only to match the paper register book. Each number can be used once in this parish.'
                        : "Only when copying an entry from an old paper register book. Type the number written in the book. Leave it blank and the next number is given automatically."
                    }
                  >
                    <input
                      id="entryNumber"
                      type="text"
                      value={form.entryNumber}
                      onChange={(e) => set('entryNumber', e.target.value)}
                      required={mode === 'edit'}
                      className="input md:w-1/2"
                    />
                  </Field>
                </div>
              )}
            </div>
          </fieldset>

          {/* Canon 877: the baptismal register gives birth date and place and the parents' names */}
          {birthNeeds.any && person && (
            <fieldset className="card border-2 border-yellow-200">
              <legend className="sr-only">For the Baptismal Register</legend>
              <h2 className="mb-1 text-lg font-semibold text-gray-900" aria-hidden="true">
                For the Baptismal Register
              </h2>
              <p className="mb-4 text-sm text-gray-700">
                Church law asks the baptismal entry to give the date and place of birth and the parents' names. These are missing from{' '}
                {personName}'s record. Fill them in here and they are saved to the record too.
                {mode === 'single' && ' (If you are copying an old entry from a paper book, type its book entry number above instead.)'}
              </p>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {birthNeeds.dateOfBirth && (
                  <Field id="fixDateOfBirth" label="Date of birth" required>
                    <input
                      id="fixDateOfBirth"
                      type="date"
                      max={form.date || today}
                      value={birthFix.dateOfBirth}
                      onChange={(e) => setBirthFix((prev) => ({ ...prev, dateOfBirth: e.target.value }))}
                      className="input"
                    />
                  </Field>
                )}
                {birthNeeds.placeOfBirth && (
                  <Field id="fixPlaceOfBirth" label="Place of birth" required hint="City and state">
                    <input
                      id="fixPlaceOfBirth"
                      type="text"
                      value={birthFix.placeOfBirth}
                      onChange={(e) => setBirthFix((prev) => ({ ...prev, placeOfBirth: e.target.value }))}
                      className="input"
                    />
                  </Field>
                )}
                {birthNeeds.parents && (
                  <>
                    <Field id="fixFatherName" label="Father's full name" hint="At least one parent's name is needed.">
                      <input
                        id="fixFatherName"
                        type="text"
                        value={birthFix.fatherName}
                        onChange={(e) => setBirthFix((prev) => ({ ...prev, fatherName: e.target.value }))}
                        className="input"
                      />
                    </Field>
                    <Field id="fixMotherMaidenName" label="Mother's full maiden name">
                      <input
                        id="fixMotherMaidenName"
                        type="text"
                        value={birthFix.motherMaidenName}
                        onChange={(e) => setBirthFix((prev) => ({ ...prev, motherMaidenName: e.target.value }))}
                        className="input"
                      />
                    </Field>
                  </>
                )}
              </div>
            </fieldset>
          )}

          {/* Details for each type */}
          {shows('baptism') && (
            <fieldset className="card">
              <legend className="sr-only">Baptism details</legend>
              <h2 className="mb-4 text-lg font-semibold text-gray-900" aria-hidden="true">
                Baptism details
              </h2>
              <Field id="sponsors" label="Godparents" hint="For example, Ana Example and Pedro Example">
                <input id="sponsors" type="text" value={form.sponsors} onChange={(e) => set('sponsors', e.target.value)} className="input" />
              </Field>
            </fieldset>
          )}

          {shows('confirmation') && (
            <fieldset className="card">
              <legend className="sr-only">Confirmation details</legend>
              <h2 className="mb-4 text-lg font-semibold text-gray-900" aria-hidden="true">
                Confirmation details
              </h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field id="confirmationName" label="Confirmation name" hint="The saint's name chosen. It is also added to the person's record.">
                  <input
                    id="confirmationName"
                    type="text"
                    value={form.confirmationName}
                    onChange={(e) => set('confirmationName', e.target.value)}
                    className="input"
                  />
                </Field>
                <Field id="sponsor" label="Sponsor" hint={mode === 'batch' && batchTypes.baptism ? 'Often the same person as the godparent.' : undefined}>
                  <input id="sponsor" type="text" value={form.sponsor} onChange={(e) => set('sponsor', e.target.value)} className="input" />
                </Field>
              </div>
            </fieldset>
          )}

          {shows('first_communion') && (
            <fieldset className="card">
              <legend className="sr-only">First Communion details</legend>
              <h2 className="mb-4 text-lg font-semibold text-gray-900" aria-hidden="true">
                First Communion details
              </h2>
              <Field id="residence" label="Where they lived at the time (optional)">
                <input id="residence" type="text" value={form.residence} onChange={(e) => set('residence', e.target.value)} className="input" />
              </Field>
            </fieldset>
          )}

          {shows('marriage') && (
            <fieldset className="card">
              <legend className="sr-only">Marriage details</legend>
              <h2 className="mb-4 text-lg font-semibold text-gray-900" aria-hidden="true">
                Marriage details
              </h2>
              <div className="space-y-4">
                {form.spousePersonId ? (
                  <div className="rounded-md border border-green-200 bg-green-50 p-3">
                    <p className="text-sm text-gray-700">Spouse (linked to their record)</p>
                    <p className="font-medium text-gray-900">
                      <Link to={`/persons/${form.spousePersonId}`} className="underline" target="_blank" rel="noreferrer">
                        {form.spouseName || 'Open the spouse record'}
                      </Link>
                      <span className="text-sm font-normal text-gray-600"> (opens in a new tab)</span>
                    </p>
                    <p className="mt-1 text-sm text-gray-700">
                      A notice is also created for the spouse's parish of baptism when it is another parish.
                    </p>
                    <button
                      type="button"
                      className="mt-2 text-sm font-medium text-church-navy underline"
                      onClick={() => setForm((prev) => ({ ...prev, spousePersonId: '', spouseName: '' }))}
                    >
                      Remove the link
                    </button>
                  </div>
                ) : (
                  <>
                    <Field
                      id="spouseName"
                      label="Spouse's full name"
                      required
                      hint="Or link the spouse's record below if they are in our parish records."
                    >
                      <input id="spouseName" type="text" value={form.spouseName} onChange={(e) => set('spouseName', e.target.value)} className="input" />
                    </Field>
                    <div className="rounded-md border border-gray-200 p-3">
                      <PersonSearch
                        id="spouse-search"
                        label="Link the spouse's record (optional)"
                        hint="Linking means the marriage shows on both records and both parishes of baptism get a notice."
                        excludeId={person?.id || editing?.personId}
                        onSelect={(r) => setForm((prev) => ({ ...prev, spousePersonId: r.id, spouseName: r.name }))}
                      />
                    </div>
                  </>
                )}
                <Field id="marriageType" label="Type of marriage">
                  <select id="marriageType" value={form.marriageType} onChange={(e) => set('marriageType', e.target.value)} className="input">
                    {Object.entries(MARRIAGE_TYPE_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </Field>
                {form.marriageType === 'with_dispensation' && (
                  <Field id="dispensationDetails" label="Dispensation details" hint="Which dispensation was granted, by whom, and when.">
                    <input
                      id="dispensationDetails"
                      type="text"
                      value={form.dispensationDetails}
                      onChange={(e) => set('dispensationDetails', e.target.value)}
                      className="input"
                    />
                  </Field>
                )}
                <Field id="witnesses" label="Witnesses" hint="Usually two. For example, Ana Example and Pedro Example">
                  <input id="witnesses" type="text" value={form.witnesses} onChange={(e) => set('witnesses', e.target.value)} className="input" />
                </Field>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={form.includedMass} onChange={(e) => set('includedMass', e.target.checked)} />
                  <span className="text-sm">The wedding was celebrated within Mass</span>
                </label>
              </div>
            </fieldset>
          )}

          {shows('death') && (
            <fieldset className="card">
              <legend className="sr-only">Funeral and burial</legend>
              <h2 className="mb-1 text-lg font-semibold text-gray-900" aria-hidden="true">
                Funeral and burial (optional)
              </h2>
              <p className="mb-4 text-sm text-gray-600">Fill in what you know.</p>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field id="funeralDate" label="Date of the funeral">
                  <input
                    id="funeralDate"
                    type="date"
                    value={form.funeralDate}
                    min={form.date || undefined}
                    max={today}
                    onChange={(e) => set('funeralDate', e.target.value)}
                    className="input"
                  />
                </Field>
                <Field id="burialDate" label="Date of burial">
                  <input
                    id="burialDate"
                    type="date"
                    value={form.burialDate}
                    min={form.date || undefined}
                    max={today}
                    onChange={(e) => set('burialDate', e.target.value)}
                    className="input"
                  />
                </Field>
                <div className="md:col-span-2">
                  <Field id="burialPlace" label="Place of burial" hint="Cemetery name and city">
                    <input id="burialPlace" type="text" value={form.burialPlace} onChange={(e) => set('burialPlace', e.target.value)} className="input" />
                  </Field>
                </div>
              </div>
            </fieldset>
          )}

          {mode !== 'batch' && (
            <section className="card" aria-labelledby="remarks-heading">
              <h2 id="remarks-heading" className="mb-4 text-lg font-semibold text-gray-900">
                Remarks
              </h2>
              <Field id="remarks" label="Remarks for the register (optional)" hint="Printed in the remarks column of the register.">
                <textarea id="remarks" rows={3} value={form.remarks} onChange={(e) => set('remarks', e.target.value)} className="input" />
              </Field>
            </section>
          )}

          <div ref={errorRef}>
            <ErrorAlert error={error} />
          </div>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Link to={cancelTo} className="btn btn-secondary text-center">
              Cancel
            </Link>
            <button type="submit" disabled={saving} className="btn btn-primary">
              {saving
                ? 'Saving...'
                : mode === 'edit'
                  ? 'Save correction'
                  : mode === 'batch'
                    ? chosenBatch.length > 1
                      ? `Record ${chosenBatch.length} sacraments`
                      : 'Record sacrament'
                    : `Record ${ENTRY_NOUNS[sacramentType]}`}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
