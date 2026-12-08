import { FormEvent, ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api, { request } from '../utils/api';
import { clientLog } from '../utils/logger';
import { formatDate, formatDateLong, todayIso } from '../utils/dates';
import { useAuth } from '../contexts/AuthContext';
import { EmptyState, ErrorAlert, Field, LoadingState, Pagination, SuccessAlert, WarningAlert, sacramentLabel } from '../components/ui';
import {
  parseTypedDate,
  REGISTER_OPTIONS,
  type CreateRecordResult,
  type DuplicateCandidate,
  type Paged,
  type RegisterType,
  type ReviewForm,
  type ReviewItem,
  type ReviewStats,
} from '../types/documents';

const PAGE_SIZE = 20;

type Tab = 'pending' | 'skipped' | 'done';
const TAB_STATUS: Record<Tab, string> = { pending: 'pending', skipped: 'skipped', done: 'created_record' };

const FLAG_LABELS: Record<string, { label: string; style: string }> = {
  illegible: { label: 'Hard to read', style: 'bg-red-100 text-red-800' },
  low_confidence: { label: 'Unclear text', style: 'bg-yellow-100 text-yellow-800' },
  incomplete: { label: 'Some details missing', style: 'bg-orange-100 text-orange-800' },
  validation_error: { label: 'Check details', style: 'bg-purple-100 text-purple-800' },
  manual_review: { label: 'Ready to check', style: 'bg-blue-100 text-blue-800' },
};

const DATE_LABELS: Record<RegisterType, string> = {
  baptism: 'Date of baptism',
  first_communion: 'Date of First Communion',
  confirmation: 'Date of confirmation',
  marriage: 'Date of marriage',
  death: 'Date of death',
};

const NOTICE_TYPES: RegisterType[] = ['confirmation', 'marriage', 'death'];

function emptyForm(): ReviewForm {
  return {
    firstName: '',
    middleName: '',
    lastName: '',
    maidenName: '',
    dateOfBirth: '',
    placeOfBirth: '',
    fatherName: '',
    motherMaidenName: '',
    baptizedHere: false,
    baptismChurch: '',
    baptismChurchCity: '',
    date: '',
    church: '',
    churchCity: '',
    minister: '',
    ministerNotLegible: false,
    ministerType: 'priest',
    entryNumber: '',
    sponsors: '',
    confirmationName: '',
    spouseName: '',
    witnesses: '',
    burialDate: '',
    burialPlace: '',
    remarks: '',
    sendNotice: true,
  };
}

/** Start from a saved draft if there is one, otherwise from what was read on the page. */
function initialForm(item: ReviewItem): ReviewForm {
  const base = emptyForm();
  if (item.correctedData && typeof item.correctedData === 'object' && 'firstName' in item.correctedData) {
    return { ...base, ...item.correctedData };
  }
  const s = item.extractedData || {};
  return {
    ...base,
    firstName: s.firstName || '',
    middleName: s.middleName || '',
    lastName: s.lastName || '',
    dateOfBirth: s.dateOfBirth || '',
    placeOfBirth: s.placeOfBirth || '',
    fatherName: s.fatherName || '',
    motherMaidenName: s.motherMaidenName || '',
    date: s.date || s.dateText || '',
    minister: s.minister || '',
    entryNumber: s.entryNumber || '',
    sponsors: s.sponsors || '',
    confirmationName: s.confirmationName || '',
    spouseName: s.spouseName || '',
    witnesses: s.witnesses || '',
    burialDate: s.burialDate || '',
    burialPlace: s.burialPlace || '',
  };
}

type DateCheck = { iso: string | null; problem: string | null };

function checkDate(value: string, allowEmpty = true): DateCheck {
  if (!value.trim()) return { iso: null, problem: allowEmpty ? null : 'Required' };
  const iso = parseTypedDate(value, todayIso());
  if (!iso) return { iso: null, problem: 'This date cannot be read. Type it like 05/14/1952 or May 14 1952.' };
  if (iso > todayIso()) return { iso: null, problem: 'This date is in the future.' };
  return { iso, problem: null };
}

// ============================================================================
// Page
// ============================================================================

export default function ReviewQueue() {
  const [params, setParams] = useSearchParams();
  const tab = (['pending', 'skipped', 'done'].includes(params.get('tab') || '') ? params.get('tab') : 'pending') as Tab;
  const registerType = params.get('registerType') || '';
  const uploadId = params.get('uploadId') || '';
  const page = Math.max(1, Number(params.get('page')) || 1);

  const [items, setItems] = useState<ReviewItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<unknown>(null);
  const [stats, setStats] = useState<ReviewStats | null>(null);
  const [selected, setSelected] = useState<ReviewItem | null>(null);

  const updateParams = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next);
  };

  const loadStats = useCallback(() => {
    api
      .getDocumentStats()
      .then((s: ReviewStats) => setStats(s))
      .catch((err) => clientLog.warn('review stats failed to load', { context: { message: String((err as Error)?.message) } }));
  }, []);

  const loadItems = useCallback(async (): Promise<ReviewItem[]> => {
    setLoading(true);
    setListError(null);
    try {
      const result = (await api.getReviewQueue({
        status: TAB_STATUS[tab],
        registerType: registerType || undefined,
        uploadId: uploadId || undefined,
        page,
        limit: PAGE_SIZE,
      })) as Paged<ReviewItem>;
      setItems(result.data);
      setTotal(result.total);
      return result.data;
    } catch (err) {
      setListError(err);
      setItems([]);
      return [];
    } finally {
      setLoading(false);
    }
  }, [tab, registerType, uploadId, page]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);
  useEffect(() => {
    loadStats();
  }, [loadStats]);
  // Switching tabs or filters clears the open entry
  useEffect(() => {
    setSelected(null);
  }, [tab, registerType, uploadId]);

  const refresh = useCallback(async () => {
    loadStats();
    return loadItems();
  }, [loadItems, loadStats]);

  const goNext = async () => {
    const fresh = await refresh();
    const next = fresh.find((i) => i.id !== selected?.id && i.status === 'pending');
    setSelected(next || null);
    if (!next) window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const filtered = !!registerType || !!uploadId;
  const count = (n: number | undefined) => (filtered || n === undefined ? '' : ` (${n})`);
  const bookName = uploadId ? items[0]?.originalFilename : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Review scanned entries</h1>
          <p className="mt-1 text-sm text-gray-600">
            Check each entry against the picture of the page, correct anything the computer misread, then add it to the register.
          </p>
        </div>
        <Link to="/documents" className="btn btn-secondary whitespace-nowrap text-center">
          Upload more books
        </Link>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div role="tablist" aria-label="Which entries to show" className="flex flex-wrap gap-2">
          {(
            [
              ['pending', `Waiting for review${count(stats?.pending)}`],
              ['skipped', `Skipped${count(stats?.skipped)}`],
              ['done', `Added to register${count(stats?.createdRecords)}`],
            ] as [Tab, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => updateParams({ tab: key === 'pending' ? null : key, page: null })}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                tab === key ? 'bg-church-navy text-white' : 'bg-white text-gray-700 shadow-sm hover:bg-gray-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="filter-register" className="text-sm text-gray-600">
            Register
          </label>
          <select
            id="filter-register"
            className="input w-auto py-1.5 text-sm"
            value={registerType}
            onChange={(e) => updateParams({ registerType: e.target.value || null, page: null })}
          >
            <option value="">All registers</option>
            {REGISTER_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {uploadId && (
        <div className="flex flex-wrap items-center gap-2 rounded-md bg-blue-50 px-3 py-2 text-sm text-blue-900">
          <span>Showing entries from one book{bookName ? `: ${bookName}` : ''}.</span>
          <button type="button" className="font-medium underline" onClick={() => updateParams({ uploadId: null, page: null })}>
            Show all books
          </button>
        </div>
      )}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        {/* List of entries (hidden on small screens while an entry is open) */}
        <section className={`card p-0 lg:w-80 lg:flex-none ${selected ? 'hidden lg:block' : ''}`} aria-label="Entries">
          {listError ? <ErrorAlert error={listError} onRetry={loadItems} className="m-3" /> : null}
          {loading && items.length === 0 ? (
            <LoadingState />
          ) : !listError && items.length === 0 ? (
            <EmptyState title={tab === 'pending' ? 'Nothing waiting for review' : tab === 'skipped' ? 'No skipped entries' : 'Nothing added yet'}>
              {tab === 'pending' ? (
                <>
                  Upload a scanned book on the <Link to="/documents" className="underline">Scanned register books</Link> page.
                </>
              ) : null}
            </EmptyState>
          ) : (
            <ul className="max-h-[70vh] divide-y divide-gray-200 overflow-y-auto">
              {items.map((item) => (
                <li key={item.id}>
                  <ItemButton item={item} active={selected?.id === item.id} onClick={() => setSelected(item)} />
                </li>
              ))}
            </ul>
          )}
          <Pagination page={page} total={total} limit={PAGE_SIZE} onPageChange={(p) => updateParams({ page: String(p) })} />
        </section>

        {/* The open entry */}
        <section className={`min-w-0 flex-1 ${selected ? '' : 'hidden lg:block'}`} aria-label="Entry details">
          {selected ? (
            <ReviewDetail
              key={selected.id}
              item={selected}
              onBack={() => setSelected(null)}
              onChanged={(updated) => {
                setSelected(updated);
                refresh();
              }}
              onOpen={(item) => {
                setSelected(item);
                refresh();
              }}
              onNext={goNext}
            />
          ) : (
            <div className="card text-center text-gray-600">
              <p className="font-medium text-gray-800">Choose an entry from the list</p>
              <p className="mt-1 text-sm">You will see the picture of the page next to the details to check.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function ItemButton({ item, active, onClick }: { item: ReviewItem; active: boolean; onClick: () => void }) {
  const flag = FLAG_LABELS[item.flagReason] || FLAG_LABELS.manual_review;
  const suggestedName = [item.extractedData?.firstName, item.extractedData?.lastName].filter(Boolean).join(' ');
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'true' : undefined}
      className={`w-full p-3 text-left hover:bg-gray-50 ${active ? 'border-l-4 border-church-navy bg-blue-50' : 'border-l-4 border-transparent'}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-gray-900">
          Page {item.pageNumber}
          {item.uploadPageCount ? ` of ${item.uploadPageCount}` : ''}
          {item.entryNumberOnPage && item.entryNumberOnPage !== '1' ? `, entry ${item.entryNumberOnPage}` : ''}
        </span>
        {item.status === 'pending' && <span className={`rounded px-2 py-0.5 text-xs font-medium ${flag.style}`}>{flag.label}</span>}
      </div>
      <div className="mt-0.5 text-xs text-gray-500">
        {sacramentLabel(item.registerType)}
        {item.bookVolume ? ` · ${item.bookVolume}` : ''}
      </div>
      <div className="mt-0.5 truncate text-xs text-gray-500">{item.originalFilename}</div>
      {item.status === 'created_record' ? (
        <div className="mt-1 text-sm text-gray-800">
          {item.personName} <span className="text-gray-500">· {item.entryNumber}</span>
        </div>
      ) : suggestedName ? (
        <div className="mt-1 text-sm text-gray-700">{suggestedName}</div>
      ) : null}
    </button>
  );
}

// ============================================================================
// One entry: page picture, text, and the form
// ============================================================================

function PagePicture({ uploadId, page }: { uploadId: string; page: number }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [zoomed, setZoomed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    setUrl(null);
    setError(null);
    api
      .getDocumentPageImageUrl(uploadId, page)
      .then((u) => {
        objectUrl = u;
        if (cancelled) URL.revokeObjectURL(u);
        else setUrl(u);
      })
      .catch((err) => !cancelled && setError(err));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [uploadId, page, attempt]);

  return (
    <div className="card p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-gray-900">Picture of page {page}</h3>
        {url && (
          <div className="flex gap-3 text-sm">
            <button type="button" className="text-church-navy underline" onClick={() => setZoomed((z) => !z)}>
              {zoomed ? 'Fit to width' : 'Zoom in'}
            </button>
            <a href={url} target="_blank" rel="noreferrer" className="text-church-navy underline">
              Open in new tab
            </a>
          </div>
        )}
      </div>
      {error ? (
        <ErrorAlert error={error} onRetry={() => setAttempt((a) => a + 1)} />
      ) : !url ? (
        <LoadingState label="Loading the page picture..." />
      ) : (
        <div className={`rounded border border-gray-200 bg-gray-100 ${zoomed ? 'max-h-[80vh] overflow-auto' : 'max-h-[80vh] overflow-y-auto'}`}>
          <img src={url} alt={`Scanned page ${page}`} className={zoomed ? 'max-w-none' : 'w-full'} style={zoomed ? { width: '200%' } : undefined} />
        </div>
      )}
    </div>
  );
}

function TextOnPage({ item }: { item: ReviewItem }) {
  const confidence = item.confidenceScore !== null ? Math.round(item.confidenceScore) : null;
  return (
    <details className="card p-3" open={!!item.rawOcrText && item.rawOcrText.length < 1500}>
      <summary className="cursor-pointer text-sm font-semibold text-gray-900">Text the computer read from this page</summary>
      <p className="mt-2 text-xs text-gray-600">
        {item.textSource === 'text'
          ? 'This page already contained typed text in the file.'
          : `Read from the picture${confidence !== null ? ` (the computer was about ${confidence}% sure)` : ''}. Handwriting is often misread: always trust the picture.`}
      </p>
      <pre className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap rounded bg-gray-50 p-3 font-mono text-xs text-gray-700">
        {item.rawOcrText || 'No text could be read from this page.'}
      </pre>
    </details>
  );
}

function DateField({
  id,
  label,
  value,
  onChange,
  required,
  check,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  check: DateCheck;
}) {
  return (
    <Field id={id} label={label} required={required}>
      <input
        id={id}
        className={`input ${check.problem ? 'border-red-400' : ''}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="MM/DD/YYYY"
        aria-invalid={!!check.problem}
        aria-describedby={`${id}-reads`}
      />
      <p id={`${id}-reads`} className={`mt-1 text-xs ${check.problem ? 'text-red-700' : 'text-gray-500'}`} aria-live="polite">
        {check.problem ? check.problem : check.iso ? `Reads as ${formatDateLong(check.iso)}` : ''}
      </p>
    </Field>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-3">
      <legend className="mb-1 text-sm font-semibold uppercase tracking-wide text-gray-500">{title}</legend>
      {children}
    </fieldset>
  );
}

function ReviewDetail({
  item,
  onBack,
  onChanged,
  onOpen,
  onNext,
}: {
  item: ReviewItem;
  onBack: () => void;
  onChanged: (item: ReviewItem) => void;
  onOpen: (item: ReviewItem) => void;
  onNext: () => void;
}) {
  const { user, parish } = useAuth();
  const parishName = parish?.name || user?.parishName || 'your parish';
  const type = item.registerType;
  const [form, setForm] = useState<ReviewForm>(() => initialForm(item));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [result, setResult] = useState<CreateRecordResult | null>(null);
  const [candidates, setCandidates] = useState<DuplicateCandidate[] | null>(null);
  const [duplicateCheckFailed, setDuplicateCheckFailed] = useState(false);
  const [existing, setExisting] = useState<DuplicateCandidate | null>(null);

  const set = <K extends keyof ReviewForm>(key: K, value: ReviewForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setNotice(null);
    // A changed name or birth date needs a fresh check for people already in the records
    if (key === 'firstName' || key === 'lastName' || key === 'dateOfBirth') {
      setCandidates(null);
      setDuplicateCheckFailed(false);
    }
  };
  const text = (key: keyof ReviewForm) => ({
    value: form[key] as string,
    onChange: (e: { target: { value: string } }) => set(key, e.target.value as never),
  });

  const birth = useMemo(() => checkDate(form.dateOfBirth), [form.dateOfBirth]);
  const sacramentDate = useMemo(() => checkDate(form.date, false), [form.date]);
  const burial = useMemo(() => checkDate(form.burialDate), [form.burialDate]);
  const showNoticeChoice = NOTICE_TYPES.includes(type) && !form.baptizedHere && !existing;

  // ---------------------------------------------------------------- actions
  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  };

  const saveDraft = () =>
    run('draft', async () => {
      const updated = (await api.updateReviewItem(item.id, { correctedData: form })) as ReviewItem;
      setNotice('Your changes are saved. You can come back to this entry later.');
      onChanged(updated);
    });

  const skip = () =>
    run('skip', async () => {
      const updated = (await api.skipReviewItem(item.id, 'Skipped during review')) as ReviewItem;
      onChanged(updated);
    });

  const restore = () =>
    run('restore', async () => {
      const updated = (await api.restoreReviewItem(item.id)) as ReviewItem;
      onChanged(updated);
    });

  const anotherEntry = () =>
    run('another', async () => {
      // Not in api.ts yet: POST /documents/review-queue/:id/another-entry
      const created = await request<ReviewItem>('POST', `/documents/review-queue/${item.id}/another-entry`);
      onOpen(created);
    });

  const problems = (): string[] => {
    const list: string[] = [];
    if (!existing) {
      if (!form.firstName.trim()) list.push('Enter the first name.');
      if (!form.lastName.trim()) list.push('Enter the last name.');
      if (birth.problem) list.push(`Date of birth: ${birth.problem}`);
    }
    if (sacramentDate.problem) list.push(`${DATE_LABELS[type]}: ${sacramentDate.problem === 'Required' ? 'enter the date.' : sacramentDate.problem}`);
    if (birth.iso && sacramentDate.iso && birth.iso > sacramentDate.iso) list.push(`The date of birth is after the ${DATE_LABELS[type].toLowerCase()}.`);
    if (!form.ministerNotLegible && !form.minister.trim()) list.push('Enter the minister, or tick "Not legible" if the name cannot be read.');
    if (type === 'death' && burial.problem) list.push(`Burial date: ${burial.problem}`);
    return list;
  };

  const create = async (personChoice: DuplicateCandidate | null) => {
    const details: Record<string, string> = {};
    if (type === 'baptism' && form.sponsors.trim()) details.sponsors = form.sponsors.trim();
    if (type === 'confirmation') {
      if (form.confirmationName.trim()) details.confirmationName = form.confirmationName.trim();
      if (form.sponsors.trim()) details.sponsor = form.sponsors.trim();
    }
    if (type === 'marriage') {
      if (form.spouseName.trim()) details.spouseName = form.spouseName.trim();
      if (form.witnesses.trim()) details.witnesses = form.witnesses.trim();
    }
    if (type === 'death') {
      if (burial.iso) details.burialDate = burial.iso;
      if (form.burialPlace.trim()) details.burialPlace = form.burialPlace.trim();
    }
    const payload = {
      existingPersonId: personChoice?.id,
      person: personChoice
        ? undefined
        : {
            firstName: form.firstName,
            middleName: form.middleName,
            lastName: form.lastName,
            maidenName: form.maidenName,
            dateOfBirth: birth.iso || '',
            placeOfBirth: form.placeOfBirth,
            fatherName: form.fatherName,
            motherMaidenName: form.motherMaidenName,
            isBaptizedHere: type === 'baptism' ? true : form.baptizedHere,
            baptismChurch: form.baptizedHere ? '' : form.baptismChurch,
            baptismChurchCity: form.baptizedHere ? '' : form.baptismChurchCity,
          },
      event: {
        date: sacramentDate.iso,
        church: form.church,
        churchCity: form.churchCity,
        minister: form.ministerNotLegible ? '' : form.minister,
        ministerNotLegible: form.ministerNotLegible,
        ministerType: form.ministerType,
        entryNumber: form.entryNumber,
        remarks: form.remarks,
        sendNotice: form.sendNotice,
        details,
      },
    };
    const created = (await api.createRecordFromReviewItem(item.id, payload)) as CreateRecordResult;
    clientLog.info('record created from scanned page', { context: { reviewItemId: item.id, eventId: created.eventId } });
    setResult(created);
    setCandidates(null);
    onChanged(created.item);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const list = problems();
    if (list.length) {
      setError(list.join(' '));
      return;
    }
    run('create', async () => {
      if (existing) return create(existing);
      // Before adding a new person, look for someone already in the records
      if (candidates === null && !duplicateCheckFailed) {
        let found: DuplicateCandidate[] = [];
        try {
          found = (await api.findPossibleDuplicates({
            firstName: form.firstName.trim(),
            lastName: form.lastName.trim(),
            dateOfBirth: birth.iso || undefined,
          })) as DuplicateCandidate[];
        } catch (err) {
          setDuplicateCheckFailed(true);
          throw err;
        }
        if (found.length > 0) {
          setCandidates(found);
          return;
        }
      }
      await create(null);
    });
  };

  // ---------------------------------------------------------------- view
  const header = (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <button type="button" onClick={onBack} className="mb-2 text-sm text-church-navy underline lg:hidden">
          Back to the list
        </button>
        <h2 className="text-lg font-semibold text-gray-900">
          {sacramentLabel(type)} register, page {item.pageNumber}
          {item.uploadPageCount ? ` of ${item.uploadPageCount}` : ''}
          {item.entryNumberOnPage && item.entryNumberOnPage !== '1' ? `, entry ${item.entryNumberOnPage}` : ''}
        </h2>
        <p className="text-sm text-gray-600">
          {item.originalFilename}
          {item.bookVolume ? ` · ${item.bookVolume}` : ''}
          {item.bookYears ? ` · ${item.bookYears}` : ''}
        </p>
      </div>
    </div>
  );

  const pictureAndText = (
    <div className="space-y-4">
      <PagePicture uploadId={item.documentUploadId} page={item.pageNumber} />
      <TextOnPage item={item} />
    </div>
  );

  if (item.status !== 'pending' || result) {
    return (
      <div className="space-y-4">
        {header}
        {error ? <ErrorAlert error={error} /> : null}
        {item.status === 'created_record' && (
          <SuccessAlert>
            <p className="font-medium">
              {result ? 'Added to the register. ' : ''}
              Entry {item.entryNumber || result?.entryNumber} for {item.personName || result?.personName}
              {item.eventDate ? ` (${formatDate(item.eventDate)})` : ''}.
            </p>
            {result?.notificationIds.length ? (
              <p className="mt-1">
                A notice to the parish of baptism was created. Send it from <Link to="/notifications" className="underline">Notifications</Link>.
              </p>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              {item.personId && (
                <Link to={`/persons/${item.personId}`} className="btn btn-secondary text-sm">
                  Open person
                </Link>
              )}
              <button type="button" className="btn btn-secondary text-sm" onClick={anotherEntry} disabled={!!busy}>
                Add another entry from this page
              </button>
              {result && (
                <button type="button" className="btn btn-primary text-sm" onClick={onNext} disabled={!!busy}>
                  Next entry
                </button>
              )}
            </div>
          </SuccessAlert>
        )}
        {result?.warnings.map((w) => (
          <WarningAlert key={w}>{w}</WarningAlert>
        ))}
        {item.status === 'skipped' && (
          <div className="card">
            <p className="text-gray-800">This entry was skipped{item.notes ? `: ${item.notes}` : '.'}</p>
            <button type="button" className="btn btn-primary mt-3" onClick={restore} disabled={!!busy}>
              {busy === 'restore' ? 'Restoring...' : 'Restore to the review list'}
            </button>
          </div>
        )}
        {pictureAndText}
      </div>
    );
  }

  const typeFields: ReactNode = (
    <>
      {type === 'baptism' && (
        <Field id="sponsors" label="Godparents (sponsors)">
          <input id="sponsors" className="input" {...text('sponsors')} />
        </Field>
      )}
      {type === 'confirmation' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field id="confirmationName" label="Confirmation name">
            <input id="confirmationName" className="input" {...text('confirmationName')} />
          </Field>
          <Field id="sponsor" label="Sponsor">
            <input id="sponsor" className="input" {...text('sponsors')} />
          </Field>
        </div>
      )}
      {type === 'marriage' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field id="spouseName" label="Spouse's full name">
            <input id="spouseName" className="input" {...text('spouseName')} />
          </Field>
          <Field id="witnesses" label="Witnesses">
            <input id="witnesses" className="input" {...text('witnesses')} />
          </Field>
        </div>
      )}
      {type === 'death' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <DateField id="burialDate" label="Date of burial" value={form.burialDate} onChange={(v) => set('burialDate', v)} check={burial} />
          <Field id="burialPlace" label="Place of burial">
            <input id="burialPlace" className="input" {...text('burialPlace')} />
          </Field>
        </div>
      )}
    </>
  );

  return (
    <div className="space-y-4">
      {header}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {pictureAndText}

        <form onSubmit={submit} className="card space-y-5" noValidate>
          <Section title={type === 'marriage' ? 'Person (one of the spouses)' : 'Person'}>
            {existing ? (
              <div className="rounded-md bg-blue-50 p-3 text-sm text-blue-900">
                Adding this entry to <strong>{existing.name}</strong>
                {existing.dateOfBirth ? `, born ${formatDate(existing.dateOfBirth)}` : ''}, who is already in your records.
                <button type="button" className="ml-2 underline" onClick={() => setExisting(null)}>
                  Change
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Field id="firstName" label="First name" required>
                    <input id="firstName" className="input" {...text('firstName')} autoComplete="off" />
                  </Field>
                  <Field id="middleName" label="Middle name">
                    <input id="middleName" className="input" {...text('middleName')} autoComplete="off" />
                  </Field>
                  <Field id="lastName" label="Last name" required>
                    <input id="lastName" className="input" {...text('lastName')} autoComplete="off" />
                  </Field>
                </div>
                {(type === 'marriage' || type === 'death') && (
                  <Field id="maidenName" label="Maiden name (if different)">
                    <input id="maidenName" className="input" {...text('maidenName')} />
                  </Field>
                )}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <DateField id="dateOfBirth" label="Date of birth" value={form.dateOfBirth} onChange={(v) => set('dateOfBirth', v)} check={birth} />
                  <Field id="placeOfBirth" label="Place of birth">
                    <input id="placeOfBirth" className="input" {...text('placeOfBirth')} />
                  </Field>
                  <Field id="fatherName" label="Father's full name">
                    <input id="fatherName" className="input" {...text('fatherName')} />
                  </Field>
                  <Field id="motherMaidenName" label="Mother's maiden name">
                    <input id="motherMaidenName" className="input" {...text('motherMaidenName')} />
                  </Field>
                </div>
                {type !== 'baptism' && (
                  <div className="space-y-3 rounded-md bg-gray-50 p-3">
                    <label className="flex items-center gap-2 text-sm text-gray-800">
                      <input type="checkbox" checked={form.baptizedHere} onChange={(e) => set('baptizedHere', e.target.checked)} />
                      Baptized at this parish ({parishName})
                    </label>
                    {!form.baptizedHere && (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Field id="baptismChurch" label="Church of baptism" hint="Used to notify the parish that keeps the baptism record.">
                          <input id="baptismChurch" className="input" {...text('baptismChurch')} />
                        </Field>
                        <Field id="baptismChurchCity" label="City of that church">
                          <input id="baptismChurchCity" className="input" {...text('baptismChurchCity')} />
                        </Field>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </Section>

          <Section title={sacramentLabel(type)}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <DateField id="date" label={DATE_LABELS[type]} value={form.date} onChange={(v) => set('date', v)} check={sacramentDate} required />
              <Field id="entryNumber" label="Entry number in the book" hint="Copy it as written. Leave blank to number it automatically.">
                <input id="entryNumber" className="input" {...text('entryNumber')} />
              </Field>
              <Field id="church" label="Church">
                <input id="church" className="input" {...text('church')} placeholder={parishName} />
              </Field>
              <Field id="churchCity" label="City">
                <input id="churchCity" className="input" {...text('churchCity')} />
              </Field>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <Field id="minister" label="Minister" required={!form.ministerNotLegible}>
                  <input id="minister" className="input" {...text('minister')} disabled={form.ministerNotLegible} placeholder={form.ministerNotLegible ? 'Will be saved as "Not recorded"' : ''} />
                </Field>
                <label className="mt-1 flex items-center gap-2 text-sm text-gray-700">
                  <input type="checkbox" checked={form.ministerNotLegible} onChange={(e) => set('ministerNotLegible', e.target.checked)} />
                  Not legible (the name cannot be read)
                </label>
              </div>
              <Field id="ministerType" label="Minister was a">
                <select id="ministerType" className="input" value={form.ministerType} onChange={(e) => set('ministerType', e.target.value as ReviewForm['ministerType'])}>
                  <option value="priest">Priest</option>
                  <option value="deacon">Deacon</option>
                  <option value="bishop">Bishop</option>
                </select>
              </Field>
            </div>
            {typeFields}
            <Field id="remarks" label="Remarks (optional)">
              <textarea id="remarks" className="input" rows={2} {...text('remarks')} />
            </Field>
            {showNoticeChoice && (
              <label className="flex items-start gap-2 text-sm text-gray-800">
                <input type="checkbox" className="mt-1" checked={form.sendNotice} onChange={(e) => set('sendNotice', e.target.checked)} />
                <span>
                  Prepare a notice to the parish of baptism
                  <span className="block text-xs text-gray-500">
                    Untick this if the parish of baptism was already told when this entry was first written.
                  </span>
                </span>
              </label>
            )}
          </Section>

          {candidates && candidates.length > 0 && (
            <div className="rounded-md border border-yellow-300 bg-yellow-50 p-3 text-sm" role="alert">
              <p className="font-medium text-yellow-900">These people are already in your records. Is this entry for one of them?</p>
              <ul className="mt-2 space-y-2">
                {candidates.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-white p-2">
                    <span>
                      <strong>{c.name}</strong>
                      {c.dateOfBirth ? `, born ${formatDate(c.dateOfBirth)}` : ''}
                      {c.baptismDate ? `, baptized ${formatDate(c.baptismDate)}` : ''}
                    </span>
                    <button
                      type="button"
                      className="btn btn-primary text-sm"
                      disabled={!!busy}
                      onClick={() => {
                        setExisting(c);
                        run('create', () => create(c));
                      }}
                    >
                      Yes, add to this person
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" className="btn btn-secondary mt-3 text-sm" disabled={!!busy} onClick={() => run('create', () => create(null))}>
                No, this is a different person
              </button>
            </div>
          )}

          {error ? <ErrorAlert error={error} /> : null}
          {duplicateCheckFailed && !candidates && (
            <WarningAlert>
              We could not check for people already in your records.{' '}
              <button type="button" className="underline" onClick={() => run('create', () => create(null))} disabled={!!busy}>
                Add as a new person anyway
              </button>
            </WarningAlert>
          )}
          {notice && <SuccessAlert>{notice}</SuccessAlert>}

          <div className="flex flex-wrap gap-2 border-t border-gray-200 pt-4">
            <button type="submit" className="btn btn-success" disabled={!!busy}>
              {busy === 'create' ? 'Adding...' : `Add to the ${sacramentLabel(type)} register`}
            </button>
            <button type="button" className="btn btn-secondary" onClick={saveDraft} disabled={!!busy}>
              {busy === 'draft' ? 'Saving...' : 'Save and finish later'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={skip} disabled={!!busy}>
              {busy === 'skip' ? 'Skipping...' : 'Skip this entry'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={anotherEntry} disabled={!!busy}>
              This page has another entry
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
