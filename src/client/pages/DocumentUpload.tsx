import { DragEvent, FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../utils/api';
import { clientLog } from '../utils/logger';
import { formatDateTime } from '../utils/dates';
import { useAuth } from '../contexts/AuthContext';
import { EmptyState, ErrorAlert, Field, LoadingState, Pagination, SuccessAlert } from '../components/ui';
import {
  READING_LANGUAGE_OPTIONS,
  REGISTER_OPTIONS,
  type DocumentUploadItem,
  type Paged,
  type RegisterType,
} from '../types/documents';

const PAGE_SIZE = 10;
const POLL_MS = 3000;
const MAX_BYTES = 100 * 1024 * 1024;
const ACCEPTED_EXTENSIONS = ['pdf', 'png', 'jpg', 'jpeg', 'tif', 'tiff'];

interface BookDetails {
  registerType: RegisterType | '';
  ocrLanguage: string;
  bookVolume: string;
  bookYears: string;
  firstEntryNumber: string;
  lastEntryNumber: string;
  firstPageDate: string;
  lastPageDate: string;
  description: string;
}

const EMPTY_DETAILS: BookDetails = {
  registerType: '',
  ocrLanguage: 'eng',
  bookVolume: '',
  bookYears: '',
  firstEntryNumber: '',
  lastEntryNumber: '',
  firstPageDate: '',
  lastPageDate: '',
  description: '',
};

function registerLabel(type: string): string {
  return REGISTER_OPTIONS.find((o) => o.value === type)?.label || type;
}

function fileProblem(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (!ACCEPTED_EXTENSIONS.includes(ext)) return 'Choose a PDF, JPEG, PNG or TIFF file.';
  if (file.size > MAX_BYTES) return 'This file is larger than 100 MB. Scan the book in parts (for example 50 pages per file).';
  if (file.size === 0) return 'This file is empty.';
  return null;
}

function sizeLabel(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function DocumentUpload() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  // ---------------------------------------------------------------- upload form
  const [file, setFile] = useState<File | null>(null);
  const [details, setDetails] = useState<BookDetails>(EMPTY_DETAILS);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [formError, setFormError] = useState<unknown>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // ---------------------------------------------------------------- uploaded books
  const [uploads, setUploads] = useState<DocumentUploadItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<unknown>(null);
  const [rowError, setRowError] = useState<{ id: string; error: unknown } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const loadingRef = useRef(false);

  const loadUploads = useCallback(
    async (quiet = false) => {
      if (loadingRef.current) return;
      loadingRef.current = true;
      if (!quiet) setLoading(true);
      try {
        const result = (await api.getDocumentUploads({ page, limit: PAGE_SIZE })) as Paged<DocumentUploadItem>;
        setUploads(result.data);
        setTotal(result.total);
        setListError(null);
      } catch (err) {
        setListError(err);
      } finally {
        loadingRef.current = false;
        setLoading(false);
      }
    },
    [page]
  );

  useEffect(() => {
    loadUploads();
  }, [loadUploads]);

  // While any book is being read, refresh every few seconds to show progress
  const anyProcessing = uploads.some((u) => u.status === 'processing');
  useEffect(() => {
    if (!anyProcessing) return;
    const timer = window.setInterval(() => loadUploads(true), POLL_MS);
    return () => window.clearInterval(timer);
  }, [anyProcessing, loadUploads]);

  const chooseFile = (candidate: File | undefined | null) => {
    if (!candidate) return;
    const problem = fileProblem(candidate);
    if (problem) {
      setFormError(problem);
      return;
    }
    setFormError(null);
    setSuccess(null);
    setFile(candidate);
  };

  const onDrag = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') setDragActive(true);
    else if (e.type === 'dragleave' && e.currentTarget === e.target) setDragActive(false);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const dropped = e.dataTransfer.files;
    if (dropped.length > 1) {
      setFormError('Drop one file at a time.');
      return;
    }
    chooseFile(dropped[0]);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccess(null);
    if (!details.registerType) {
      setFormError('Choose which register book this scan is from.');
      return;
    }
    if (!file) {
      setFormError('Choose the scanned file to upload.');
      return;
    }
    const form = new FormData();
    form.append('document', file);
    for (const [key, value] of Object.entries(details)) {
      if (value) form.append(key, value);
    }
    setUploading(true);
    try {
      const created = (await api.uploadDocument(form)) as DocumentUploadItem;
      clientLog.info('scanned book uploaded', { context: { uploadId: created.id, fileType: created.fileType } });
      try {
        await api.processDocument(created.id);
        setSuccess(`"${created.originalFilename}" was uploaded. The pages are being read now; you can follow the progress below.`);
      } catch (err) {
        setSuccess(`"${created.originalFilename}" was uploaded, but reading could not start: ${errorMessage(err)} Use Retry below.`);
      }
      setFile(null);
      setDetails((d) => ({ ...EMPTY_DETAILS, registerType: d.registerType, ocrLanguage: d.ocrLanguage }));
      if (fileInput.current) fileInput.current.value = '';
      if (page !== 1) setPage(1);
      else await loadUploads(true);
    } catch (err) {
      setFormError(err);
    } finally {
      setUploading(false);
    }
  };

  const startReading = async (upload: DocumentUploadItem) => {
    setBusyId(upload.id);
    setRowError(null);
    try {
      await api.processDocument(upload.id);
      await loadUploads(true);
    } catch (err) {
      setRowError({ id: upload.id, error: err });
    } finally {
      setBusyId(null);
    }
  };

  const viewOriginal = async (upload: DocumentUploadItem) => {
    setRowError(null);
    // Open the tab during the click so pop-up blockers allow it
    const tab = window.open('', '_blank');
    if (tab) tab.document.body.innerText = 'Opening the scan...';
    try {
      // Browsers cannot show TIFF, so use the page picture made from it
      const url = await api.getDocumentPageImageUrl(upload.id, upload.fileType === 'tiff' ? 1 : undefined);
      if (tab) tab.location.href = url;
      else window.location.assign(url);
      window.setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000);
    } catch (err) {
      tab?.close();
      setRowError({ id: upload.id, error: err });
    }
  };

  const remove = async (upload: DocumentUploadItem) => {
    const created = upload.recordsCreated;
    const ok = window.confirm(
      `Delete "${upload.originalFilename}"?\n\n` +
        'The scan and its review list will be removed.' +
        (created > 0 ? ` The ${created} record${created === 1 ? '' : 's'} already added to the register will stay.` : '') +
        '\n\nThis cannot be undone.'
    );
    if (!ok) return;
    setBusyId(upload.id);
    setRowError(null);
    try {
      await api.deleteDocumentUpload(upload.id);
      setSuccess(`"${upload.originalFilename}" was deleted.`);
      if (uploads.length === 1 && page > 1) setPage(page - 1);
      else await loadUploads(true);
    } catch (err) {
      setRowError({ id: upload.id, error: err });
    } finally {
      setBusyId(null);
    }
  };

  const set = (key: keyof BookDetails) => (e: { target: { value: string } }) => setDetails((d) => ({ ...d, [key]: e.target.value }));

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Scanned register books</h1>
          <p className="mt-1 text-sm text-gray-600">
            Upload scans of your old register books. Every page is read by the computer and placed in a review list, where you
            check it against the picture of the page and add each entry to the register.
          </p>
        </div>
        <Link to="/documents/review" className="btn btn-primary whitespace-nowrap text-center">
          Go to review list
        </Link>
      </div>

      <section className="card" aria-labelledby="upload-heading">
        <h2 id="upload-heading" className="mb-4 text-lg font-semibold text-gray-900">
          Upload a scanned book
        </h2>

        <form onSubmit={submit} className="space-y-5" noValidate>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field id="registerType" label="Which register book is this?" required>
              <select id="registerType" className="input" value={details.registerType} onChange={set('registerType')}>
                <option value="">Choose a register...</option>
                {REGISTER_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              id="ocrLanguage"
              label="Language the book is written in"
              hint="Helps the computer read typed or printed pages. Handwriting is often hard for it to read; you will type those details during review. The first time a language is used, this computer needs an internet connection to download it."
            >
              <select id="ocrLanguage" className="input" value={details.ocrLanguage} onChange={set('ocrLanguage')}>
                {READING_LANGUAGE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div
            onDragEnter={onDrag}
            onDragOver={onDrag}
            onDragLeave={onDrag}
            onDrop={onDrop}
            className={`rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
              dragActive ? 'border-church-navy bg-blue-50' : file ? 'border-green-500 bg-green-50' : 'border-gray-300'
            }`}
          >
            <input
              ref={fileInput}
              id="scan-file"
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff,application/pdf,image/png,image/jpeg,image/tiff"
              className="sr-only"
              onChange={(e) => chooseFile(e.target.files?.[0])}
            />
            {file ? (
              <div className="text-green-800">
                <p className="font-medium break-all">{file.name}</p>
                <p className="text-sm">{sizeLabel(file.size)}</p>
              </div>
            ) : (
              <p className="font-medium text-gray-700">Drag the scanned file here</p>
            )}
            <label htmlFor="scan-file" className="btn btn-secondary mt-3 inline-block cursor-pointer">
              {file ? 'Choose a different file' : 'Choose a file'}
            </label>
            <p className="mt-3 text-xs text-gray-500">
              PDF works best for books with many pages. Pictures (JPEG, PNG, or single-page TIFF) hold one page each. Up to 100 MB.
            </p>
          </div>

          <fieldset className="rounded-lg bg-gray-50 p-4">
            <legend className="px-1 text-sm font-medium text-gray-700">About this book (optional, helps you find entries later)</legend>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field id="bookVolume" label="Book or volume number">
                <input id="bookVolume" className="input" value={details.bookVolume} onChange={set('bookVolume')} placeholder="For example: Volume 3" />
              </Field>
              <Field id="bookYears" label="Years the book covers">
                <input id="bookYears" className="input" value={details.bookYears} onChange={set('bookYears')} placeholder="For example: 1950 to 1955" />
              </Field>
              <Field id="firstEntryNumber" label="First entry number in this scan">
                <input id="firstEntryNumber" className="input" value={details.firstEntryNumber} onChange={set('firstEntryNumber')} />
              </Field>
              <Field id="lastEntryNumber" label="Last entry number in this scan">
                <input id="lastEntryNumber" className="input" value={details.lastEntryNumber} onChange={set('lastEntryNumber')} />
              </Field>
              <Field id="firstPageDate" label="Date on the first page">
                <input id="firstPageDate" className="input" value={details.firstPageDate} onChange={set('firstPageDate')} placeholder="For example: January 1950" />
              </Field>
              <Field id="lastPageDate" label="Date on the last page">
                <input id="lastPageDate" className="input" value={details.lastPageDate} onChange={set('lastPageDate')} placeholder="For example: December 1955" />
              </Field>
            </div>
            <div className="mt-4">
              <Field id="description" label="Notes">
                <textarea id="description" className="input" rows={2} value={details.description} onChange={set('description')} />
              </Field>
            </div>
          </fieldset>

          {formError ? <ErrorAlert error={formError} /> : null}
          {success && <SuccessAlert>{success}</SuccessAlert>}

          <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={uploading}>
            {uploading ? 'Uploading...' : 'Upload and start reading'}
          </button>
        </form>
      </section>

      <section className="card p-0" aria-labelledby="books-heading">
        <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
          <h2 id="books-heading" className="text-lg font-semibold text-gray-900">
            Uploaded books
          </h2>
          {anyProcessing && <span className="text-xs text-gray-500">Updating every few seconds...</span>}
        </div>
        {listError ? <ErrorAlert error={listError} onRetry={() => loadUploads()} className="m-4" /> : null}
        {loading && uploads.length === 0 ? (
          <LoadingState label="Loading uploaded books..." />
        ) : !listError && uploads.length === 0 ? (
          <EmptyState title="No books uploaded yet">Upload a scan above to get started.</EmptyState>
        ) : (
          <ul className="divide-y divide-gray-200">
            {uploads.map((u) => (
              <UploadRow
                key={u.id}
                upload={u}
                busy={busyId === u.id}
                isAdmin={isAdmin}
                error={rowError?.id === u.id ? rowError.error : null}
                onStart={() => startReading(u)}
                onView={() => viewOriginal(u)}
                onDelete={() => remove(u)}
              />
            ))}
          </ul>
        )}
        <Pagination page={page} total={total} limit={PAGE_SIZE} onPageChange={setPage} />
      </section>
    </div>
  );
}

function UploadRow({
  upload: u,
  busy,
  isAdmin,
  error,
  onStart,
  onView,
  onDelete,
}: {
  upload: DocumentUploadItem;
  busy: boolean;
  isAdmin: boolean;
  error: unknown;
  onStart: () => void;
  onView: () => void;
  onDelete: () => void;
}) {
  const percent = u.pageCount ? Math.round((u.pagesProcessed / u.pageCount) * 100) : 0;
  return (
    <li className="px-6 py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <p className="break-all font-medium text-gray-900">{u.originalFilename}</p>
          <p className="mt-0.5 text-sm text-gray-600">
            {registerLabel(u.registerType)}
            {u.bookVolume && <> · {u.bookVolume}</>}
            {u.bookYears && <> · {u.bookYears}</>}
            {u.pageCount ? <> · {u.pageCount} {u.pageCount === 1 ? 'page' : 'pages'}</> : null}
          </p>
          <p className="mt-0.5 text-xs text-gray-500">
            Uploaded {formatDateTime(u.createdAt)}
            {u.uploaderName && <> by {u.uploaderName}</>}
          </p>

          <div className="mt-2 text-sm" aria-live="polite">
            {u.status === 'pending' && <span className="badge badge-pending">Not read yet</span>}
            {u.status === 'processing' &&
              (u.pageCount ? (
                <div>
                  <span className="text-blue-800">
                    Reading page {Math.min(u.pagesProcessed + 1, u.pageCount)} of {u.pageCount}...
                  </span>
                  <div className="mt-1 h-2 w-full max-w-xs rounded-full bg-gray-200" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Reading progress">
                    <div className="h-2 rounded-full bg-blue-600 transition-all" style={{ width: `${percent}%` }} />
                  </div>
                </div>
              ) : (
                <span className="text-blue-800">Waiting to start reading...</span>
              ))}
            {u.status === 'completed' && (
              <span className="text-gray-700">
                <span className={u.itemsPending > 0 ? 'font-medium text-yellow-800' : ''}>
                  {u.itemsPending} {u.itemsPending === 1 ? 'entry' : 'entries'} waiting for review
                </span>
                {' · '}
                {u.recordsCreated} added to the register
                {u.itemsSkipped > 0 && <> · {u.itemsSkipped} skipped</>}
              </span>
            )}
            {u.status === 'failed' && (
              <p className="text-red-700">
                <span className="font-medium">Could not finish reading. </span>
                {u.errorMessage}
              </p>
            )}
          </div>
          {error ? <ErrorAlert error={error} className="mt-2" /> : null}
        </div>

        <div className="flex flex-wrap gap-2 sm:justify-end">
          {u.status === 'pending' && (
            <button type="button" className="btn btn-primary text-sm" onClick={onStart} disabled={busy}>
              Start reading
            </button>
          )}
          {u.status === 'failed' && (
            <button type="button" className="btn btn-primary text-sm" onClick={onStart} disabled={busy}>
              Retry
            </button>
          )}
          {(u.status === 'completed' || u.itemsPending > 0) && (
            <Link to={`/documents/review?uploadId=${u.id}`} className="btn btn-secondary text-sm">
              Review entries
            </Link>
          )}
          <button type="button" className="btn btn-secondary text-sm" onClick={onView} disabled={busy}>
            View scan
          </button>
          {isAdmin && u.status !== 'processing' && (
            <button type="button" className="btn btn-danger text-sm" onClick={onDelete} disabled={busy}>
              Delete
            </button>
          )}
        </div>
      </div>
    </li>
  );
}
