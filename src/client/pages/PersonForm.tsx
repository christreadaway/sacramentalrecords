import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../utils/api';
import { formatDate, formatDateLong, todayIso } from '../utils/dates';
import { useAuth } from '../contexts/AuthContext';
import { ErrorAlert, Field, LoadingState, WarningAlert } from '../components/ui';
import ParishPicker from '../components/records/ParishPicker';
import type { DuplicateMatch, EntryRecord, PersonDetailResponse, PersonRecord } from '../types/records';

type BaptismOption = 'catholic' | 'other' | 'none';
type CatholicWhere = 'here' | 'elsewhere';

const PERSONAL_KEYS = [
  'firstName',
  'middleName',
  'lastName',
  'maidenName',
  'confirmationName',
  'dateOfBirth',
  'placeOfBirth',
  'fatherName',
  'motherMaidenName',
  'currentAddress',
  'city',
  'state',
  'zipCode',
  'phone',
  'email',
  'notes',
] as const;

const CATHOLIC_KEYS = [
  'baptismDate',
  'baptismChurch',
  'baptismChurchCity',
  'baptismParishId',
  'baptismMinister',
  'baptismMinisterType',
  'baptismSponsors',
] as const;

const OTHER_KEYS = ['otherDenomination', 'otherDenominationChurch', 'otherDenominationDate', 'professionOfFaithDate'] as const;

type FormKey = (typeof PERSONAL_KEYS)[number] | (typeof CATHOLIC_KEYS)[number] | (typeof OTHER_KEYS)[number];
type FormValues = Record<FormKey, string>;

const EMPTY: FormValues = Object.fromEntries(
  [...PERSONAL_KEYS, ...CATHOLIC_KEYS, ...OTHER_KEYS].map((k) => [k, ''])
) as FormValues;

function valuesFrom(p: PersonRecord): FormValues {
  const out = { ...EMPTY };
  for (const key of Object.keys(EMPTY) as FormKey[]) {
    const v = (p as unknown as Record<string, unknown>)[key];
    out[key] = v === null || v === undefined ? '' : String(v);
  }
  return out;
}

function initialOption(p: PersonRecord): BaptismOption {
  if (p.otherDenomination) return 'other';
  if (p.baptismDate || p.baptismChurch || p.baptismParishId || p.isBaptizedHere) return 'catholic';
  return 'none';
}

const RECOMMENDED = 'Recommended for the baptismal register.';

export default function PersonForm() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, parish } = useAuth();
  const isEditing = !!id;
  const ourParishId = user?.parishId || parish?.id;

  const [loading, setLoading] = useState(isEditing);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const duplicatesRef = useRef<HTMLDivElement>(null);

  const [form, setForm] = useState<FormValues>(EMPTY);
  const [original, setOriginal] = useState<PersonRecord | null>(null);
  const [option, setOption] = useState<BaptismOption>('none');
  const [where, setWhere] = useState<CatholicWhere>('elsewhere');
  const [baptismEntry, setBaptismEntry] = useState<EntryRecord | null>(null);

  const [duplicates, setDuplicates] = useState<DuplicateMatch[] | null>(null);
  const [acceptedDuplicateKey, setAcceptedDuplicateKey] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!id) return;
    setLoading(true);
    setLoadError(null);
    api
      .getPerson(id)
      .then((response: PersonDetailResponse) => {
        const p = response.person;
        setOriginal(p);
        setForm(valuesFrom(p));
        setOption(initialOption(p));
        setWhere(p.isBaptizedHere || (!!ourParishId && p.baptismParishId === ourParishId) ? 'here' : 'elsewhere');
        setBaptismEntry((response.events || []).find((e) => e.sacramentType === 'baptism') || null);
      })
      .catch((err) => setLoadError(err))
      .finally(() => setLoading(false));
  }, [id, ourParishId]);

  useEffect(() => {
    if (isEditing) load();
  }, [isEditing, load]);

  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [error]);

  useEffect(() => {
    if (duplicates && duplicates.length > 0) duplicatesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [duplicates]);

  const set = (key: FormKey, value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  // ------------------------------------------------------------------ what gets sent
  const baptismLocked = isEditing && !!baptismEntry;

  /** The keys shown for the chosen baptism option, plus isBaptizedHere when it applies. */
  const visibleBaptism = (): { keys: FormKey[]; values: Partial<FormValues>; isBaptizedHere?: boolean } => {
    if (option === 'other') return { keys: [...OTHER_KEYS], values: {} };
    if (option === 'catholic' && where === 'here') {
      return {
        keys: ['baptismDate', 'baptismMinister', 'baptismMinisterType', 'baptismSponsors', 'baptismParishId', 'baptismChurch', 'baptismChurchCity'],
        values: {
          baptismParishId: ourParishId || '',
          baptismChurch: parish?.name || form.baptismChurch,
          baptismChurchCity: parish?.city || form.baptismChurchCity,
        },
        isBaptizedHere: true,
      };
    }
    if (option === 'catholic') return { keys: [...CATHOLIC_KEYS], values: {}, isBaptizedHere: false };
    return { keys: [], values: {} };
  };

  /** Saved baptism values that are about to be cleared because a different option was chosen. */
  const keysToClear = (): FormKey[] => {
    if (!original || baptismLocked) return [];
    const shown = new Set(visibleBaptism().keys);
    return ([...CATHOLIC_KEYS, ...OTHER_KEYS] as FormKey[]).filter((k) => !shown.has(k) && valuesFrom(original)[k] !== '');
  };

  const buildCreatePayload = (): Record<string, unknown> => {
    const payload: Record<string, unknown> = {};
    const vis = visibleBaptism();
    const merged = { ...form, ...vis.values };
    for (const key of [...PERSONAL_KEYS, ...vis.keys]) {
      const v = merged[key].trim();
      if (v) payload[key] = v;
    }
    if (vis.isBaptizedHere !== undefined) payload.isBaptizedHere = vis.isBaptizedHere;
    return payload;
  };

  const buildUpdatePayload = (): Record<string, unknown> => {
    if (!original) return {};
    const before = valuesFrom(original);
    const payload: Record<string, unknown> = {};
    const shownKeys: FormKey[] = [...PERSONAL_KEYS];
    let values: FormValues = { ...form };
    let isBaptizedHere: boolean | undefined;
    if (!baptismLocked) {
      const vis = visibleBaptism();
      shownKeys.push(...vis.keys);
      values = { ...values, ...(vis.values as FormValues) };
      isBaptizedHere = vis.isBaptizedHere;
      for (const key of keysToClear()) payload[key] = '';
      if (option !== 'catholic' && original.isBaptizedHere) isBaptizedHere = false;
    }
    for (const key of shownKeys) {
      const v = (values[key] ?? '').trim();
      if (v !== before[key]) payload[key] = v;
    }
    if (isBaptizedHere !== undefined && isBaptizedHere !== !!original.isBaptizedHere) payload.isBaptizedHere = isBaptizedHere;
    return payload;
  };

  // ------------------------------------------------------------------ saving
  const duplicateKey = () => `${form.firstName.trim().toLowerCase()}|${form.lastName.trim().toLowerCase()}|${form.dateOfBirth}`;

  const create = async () => {
    const result: PersonRecord = await api.createPerson(buildCreatePayload());
    navigate(`/persons/${result.id}`, {
      state: { message: `${form.firstName.trim()} ${form.lastName.trim()} was added.` },
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.firstName.trim() || !form.lastName.trim()) {
      setError('First name and last name are required.');
      return;
    }
    setSaving(true);
    try {
      if (isEditing && id) {
        const payload = buildUpdatePayload();
        if (Object.keys(payload).length > 0) await api.updatePerson(id, payload);
        navigate(`/persons/${id}`, { state: { message: Object.keys(payload).length > 0 ? 'Changes saved.' : 'No changes were made.' } });
        return;
      }

      // Before adding someone new, look for a record that may already be theirs
      if (acceptedDuplicateKey !== duplicateKey()) {
        let matches: DuplicateMatch[] = [];
        try {
          matches = await api.findPossibleDuplicates({
            firstName: form.firstName.trim(),
            lastName: form.lastName.trim(),
            dateOfBirth: form.dateOfBirth || undefined,
          });
        } catch {
          // The check is a convenience; never block adding a person because it failed
          matches = [];
        }
        if (Array.isArray(matches) && matches.length > 0) {
          setDuplicates(matches);
          setSaving(false);
          return;
        }
      }
      await create();
    } catch (err) {
      setError(err);
      setSaving(false);
    }
  };

  const createAnyway = async () => {
    setAcceptedDuplicateKey(duplicateKey());
    setDuplicates(null);
    setError(null);
    setSaving(true);
    try {
      await create();
    } catch (err) {
      setError(err);
      setSaving(false);
    }
  };

  // ------------------------------------------------------------------ render
  if (loading) return <LoadingState label="Loading this person's record..." />;

  if (loadError) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Link to={id ? `/persons/${id}` : '/persons'} className="text-sm font-medium text-church-navy underline">
          &larr; Back
        </Link>
        <ErrorAlert error={loadError} onRetry={load} />
      </div>
    );
  }

  const today = todayIso();
  const clearing = keysToClear();
  const backTo = isEditing ? `/persons/${id}` : '/persons';

  const text = (key: FormKey, label: string, opts: { required?: boolean; hint?: string; type?: string; autoComplete?: string; className?: string } = {}) => (
    <div className={opts.className}>
      <Field id={key} label={label} required={opts.required} hint={opts.hint}>
        <input
          id={key}
          name={key}
          type={opts.type || 'text'}
          value={form[key]}
          onChange={(e) => set(key, e.target.value)}
          required={opts.required}
          max={opts.type === 'date' ? today : undefined}
          autoComplete={opts.autoComplete || 'off'}
          className="input"
        />
      </Field>
    </div>
  );

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6">
        <Link to={backTo} className="text-sm font-medium text-church-navy underline">
          &larr; {isEditing ? 'Back to this person' : 'All persons'}
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-gray-900">
          {isEditing ? `Edit details for ${original?.firstName ?? ''} ${original?.lastName ?? ''}` : 'Add a person'}
        </h1>
        <p className="mt-1 text-gray-700">
          Only the first and last name are required. Fill in what you know; you can add the rest later.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6" noValidate={false}>
        {/* Personal information */}
        <fieldset className="card">
          <legend className="sr-only">Personal information</legend>
          <h2 className="mb-4 text-lg font-semibold text-gray-900" aria-hidden="true">
            Personal information
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {text('firstName', 'First name', { required: true })}
            {text('middleName', 'Middle name')}
            {text('lastName', 'Last name', { required: true })}
            {text('maidenName', 'Maiden name')}
            {text('confirmationName', 'Confirmation name', { hint: 'Filled in automatically when a confirmation is recorded here.' })}
            {text('dateOfBirth', 'Date of birth', { type: 'date', hint: RECOMMENDED })}
            {text('placeOfBirth', 'Place of birth', { hint: `City and state. ${RECOMMENDED}`, className: 'md:col-span-3' })}
            {text('fatherName', "Father's full name", { hint: RECOMMENDED, className: 'md:col-span-3' })}
            {text('motherMaidenName', "Mother's full maiden name", { hint: RECOMMENDED, className: 'md:col-span-3' })}
          </div>
        </fieldset>

        {/* Contact */}
        <fieldset className="card">
          <legend className="sr-only">Contact information</legend>
          <h2 className="mb-4 text-lg font-semibold text-gray-900" aria-hidden="true">
            Contact information
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {text('currentAddress', 'Street address', { className: 'md:col-span-2', autoComplete: 'street-address' })}
            {text('city', 'City')}
            <div className="grid grid-cols-2 gap-4">
              {text('state', 'State')}
              {text('zipCode', 'ZIP code')}
            </div>
            {text('phone', 'Phone', { type: 'tel' })}
            {text('email', 'Email', { type: 'email' })}
          </div>
        </fieldset>

        {/* Baptism */}
        <section className="card" aria-labelledby="baptism-heading">
          <h2 id="baptism-heading" className="mb-4 text-lg font-semibold text-gray-900">
            Baptism
          </h2>

          {baptismLocked && baptismEntry ? (
            <div className="space-y-3">
              <p className="text-gray-700">
                This baptism is recorded in our Baptismal Register as entry <span className="font-medium">{baptismEntry.entryNumber}</span>,{' '}
                {formatDateLong(baptismEntry.date)}.
              </p>
              <p className="text-sm text-gray-700">
                To change the baptism details, correct the register entry. The person's record is updated from it, and the change is kept in
                the record's history.
              </p>
              <Link to={`/sacraments/${baptismEntry.id}/edit`} className="btn btn-secondary inline-block">
                Correct the baptism entry
              </Link>
            </div>
          ) : (
            <>
              <fieldset>
                <legend className="label">Was this person baptized?</legend>
                <div className="mt-1 flex flex-col gap-2">
                  {(
                    [
                      ['catholic', 'Yes, in the Catholic Church'],
                      ['other', 'Yes, in another Christian church (for example Lutheran or Methodist)'],
                      ['none', 'Not baptized, or not known yet'],
                    ] as [BaptismOption, string][]
                  ).map(([value, label]) => (
                    <label key={value} className="flex items-start gap-2 rounded-md border border-gray-200 p-3 hover:bg-gray-50">
                      <input
                        type="radio"
                        name="baptismOption"
                        value={value}
                        checked={option === value}
                        onChange={() => setOption(value)}
                        className="mt-1"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              {clearing.length > 0 && (
                <WarningAlert className="mt-4">
                  The baptism details saved earlier for the other choice will be removed when you save. The previous values stay in the
                  record's history.
                </WarningAlert>
              )}

              {option === 'catholic' && (
                <div className="mt-6 space-y-4">
                  <fieldset>
                    <legend className="label">Where was the baptism?</legend>
                    <div className="mt-1 flex flex-col gap-2 sm:flex-row sm:gap-6">
                      <label className="flex items-center gap-2">
                        <input type="radio" name="baptismWhere" checked={where === 'here'} onChange={() => setWhere('here')} />
                        At our parish{parish?.name ? ` (${parish.name})` : ''}
                      </label>
                      <label className="flex items-center gap-2">
                        <input type="radio" name="baptismWhere" checked={where === 'elsewhere'} onChange={() => setWhere('elsewhere')} />
                        At another parish
                      </label>
                    </div>
                  </fieldset>

                  {where === 'here' && (
                    <p className="rounded-md bg-blue-50 p-3 text-sm text-blue-900">
                      After saving, record the baptism in the Baptismal Register (Record a sacrament, then Baptism) so it has an entry
                      number. If you are copying it from an old register book, you can type the book's entry number there.
                    </p>
                  )}

                  {where === 'elsewhere' && (
                    <ParishPicker
                      value={{ baptismParishId: form.baptismParishId, baptismChurch: form.baptismChurch, baptismChurchCity: form.baptismChurchCity }}
                      onChange={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
                      ourParishId={ourParishId}
                    />
                  )}

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {text('baptismDate', 'Date of baptism', { type: 'date' })}
                    {text('baptismSponsors', 'Godparents', { hint: 'For example, Ana Example and Pedro Example' })}
                    {text('baptismMinister', 'Minister who baptized')}
                    <Field id="baptismMinisterType" label="The minister was a">
                      <select
                        id="baptismMinisterType"
                        value={form.baptismMinisterType}
                        onChange={(e) => set('baptismMinisterType', e.target.value)}
                        className="input"
                      >
                        <option value="">Not known</option>
                        <option value="priest">Priest</option>
                        <option value="deacon">Deacon</option>
                        <option value="bishop">Bishop</option>
                      </select>
                    </Field>
                  </div>
                </div>
              )}

              {option === 'other' && (
                <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
                  {text('otherDenomination', 'Church or denomination', { hint: 'For example, Lutheran, Methodist, Presbyterian' })}
                  {text('otherDenominationChurch', 'Name of the church where baptized')}
                  {text('otherDenominationDate', 'Date of that baptism', { type: 'date' })}
                  {text('professionOfFaithDate', 'Date of profession of faith', {
                    type: 'date',
                    hint: 'When they were received into full communion, if that has happened.',
                  })}
                </div>
              )}
            </>
          )}
        </section>

        {/* Notes */}
        <section className="card" aria-labelledby="notes-heading">
          <h2 id="notes-heading" className="mb-4 text-lg font-semibold text-gray-900">
            Notes
          </h2>
          <Field id="notes" label="Notes about this person" hint="Anything else the parish should know. Not printed on certificates.">
            <textarea id="notes" rows={4} value={form.notes} onChange={(e) => set('notes', e.target.value)} className="input" />
          </Field>
        </section>

        {duplicates && duplicates.length > 0 && (
          <div ref={duplicatesRef}>
            <WarningAlert>
              <p className="font-medium">
                {duplicates.length === 1 ? 'There is already a person' : `There are already ${duplicates.length} people`} named{' '}
                {form.firstName.trim()} {form.lastName.trim()} in your records. Is this one of them?
              </p>
              <ul className="mt-3 space-y-2">
                {duplicates.map((d) => (
                  <li key={d.id}>
                    <Link to={`/persons/${d.id}`} className="font-medium text-church-navy underline">
                      {d.name}
                    </Link>
                    <span className="text-gray-700">
                      {' '}
                      {d.dateOfBirth ? `born ${formatDate(d.dateOfBirth)}` : 'date of birth not recorded'}
                      {d.baptismDate && `, baptized ${formatDate(d.baptismDate)}`}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-3">If it is the same person, open their record instead of adding a new one.</p>
              <div className="mt-3 flex flex-wrap gap-3">
                <button type="button" className="btn btn-primary" onClick={createAnyway} disabled={saving}>
                  This is a different person, create anyway
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setDuplicates(null)}>
                  Go back to the form
                </button>
              </div>
            </WarningAlert>
          </div>
        )}

        <div ref={errorRef}>
          <ErrorAlert error={error} />
        </div>

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Link to={backTo} className="btn btn-secondary text-center">
            Cancel
          </Link>
          <button type="submit" disabled={saving || (!!duplicates && duplicates.length > 0)} className="btn btn-primary">
            {saving ? 'Saving...' : isEditing ? 'Save changes' : 'Add this person'}
          </button>
        </div>
      </form>
    </div>
  );
}
