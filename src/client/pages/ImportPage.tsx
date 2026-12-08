import { DragEvent, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../utils/api';
import { clientLog } from '../utils/logger';
import { formatDate } from '../utils/dates';
import { useAuth } from '../contexts/AuthContext';
import { ErrorAlert, Field, SuccessAlert, WarningAlert, sacramentLabel } from '../components/ui';
import { REGISTER_OPTIONS, type ImportPreview, type ImportResult, type RegisterType } from '../types/documents';

const MAX_BYTES = 10 * 1024 * 1024;
const ROWS_SHOWN = 100;

function fileProblem(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (!['csv', 'xlsx', 'xls'].includes(ext)) return 'Choose a CSV or Excel file (.csv, .xlsx or .xls).';
  if (file.size > MAX_BYTES) return 'This file is larger than 10 MB. Split it into smaller files.';
  if (file.size === 0) return 'This file is empty.';
  return null;
}

export default function ImportPage() {
  const { user, parish } = useAuth();
  const parishName = parish?.name || user?.parishName || '';

  const [sacramentType, setSacramentType] = useState<RegisterType>('baptism');
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [church, setChurch] = useState('');
  const [churchCity, setChurchCity] = useState('');
  const [minister, setMinister] = useState('');
  const [ministerType, setMinisterType] = useState('priest');

  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [resultType, setResultType] = useState<RegisterType>('baptism');
  const [busy, setBusy] = useState<'preview' | 'import' | 'template' | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const resetChecks = () => {
    setPreview(null);
    setResult(null);
    setError(null);
  };

  const changeType = (type: RegisterType) => {
    setSacramentType(type);
    // A preview made for another register no longer applies
    resetChecks();
  };

  const chooseFile = (candidate: File | null | undefined) => {
    if (!candidate) return;
    resetChecks();
    const problem = fileProblem(candidate);
    if (problem) {
      setError(problem);
      setFile(null);
      return;
    }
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
    if (e.dataTransfer.files.length > 1) {
      setError('Drop one file at a time.');
      return;
    }
    chooseFile(e.dataTransfer.files[0]);
  };

  const downloadTemplate = async () => {
    setBusy('template');
    setError(null);
    try {
      await api.downloadTemplate(sacramentType);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  };

  const check = async () => {
    if (!file) return;
    setBusy('preview');
    resetChecks();
    try {
      const data = (await api.previewImport(file, sacramentType)) as ImportPreview;
      setPreview(data);
      setOnlyProblems(false);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  };

  // Rows that will be imported but have no minister in the file need the minister typed here
  const rowsNeedingMinister = preview ? preview.data.filter((r) => r.willImport && !r.minister).length : 0;
  const ministerMissing = rowsNeedingMinister > 0 && !minister.trim();

  let disabledReason: string | null = null;
  if (!file) disabledReason = 'Choose a file first.';
  else if (!preview) disabledReason = 'Check the file first, so you can see what will be added.';
  else if (preview.validRows === 0) disabledReason = 'No rows can be added. Fix the problems listed below in your file, save it, and choose it again.';
  else if (ministerMissing) disabledReason = 'Enter the minister above (or add a Minister column to the file).';

  const runImport = async () => {
    if (!file || !preview || disabledReason) return;
    const label = sacramentLabel(sacramentType);
    const ok = window.confirm(
      `This will add ${preview.validRows} ${preview.validRows === 1 ? 'entry' : 'entries'} to the ${label} register.` +
        (preview.invalidRows + preview.duplicateRows > 0
          ? ` ${preview.invalidRows + preview.duplicateRows} ${preview.invalidRows + preview.duplicateRows === 1 ? 'row' : 'rows'} will be skipped.`
          : '') +
        '\n\nContinue?'
    );
    if (!ok) return;
    setBusy('import');
    setError(null);
    try {
      const data = (await api.executeImport(file, sacramentType, church, churchCity, minister, ministerType)) as ImportResult;
      clientLog.info('import finished', { context: { type: sacramentType, eventsCreated: data.eventsCreated, skipped: data.skipped.length } });
      setResult(data);
      setResultType(sacramentType);
      setPreview(null);
      // The file is done; choosing it again would only find entries already added
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  };

  const startOver = () => {
    resetChecks();
    setFile(null);
    if (fileInput.current) fileInput.current.value = '';
  };

  const rows = preview ? preview.data.filter((r) => !onlyProblems || !r.willImport) : [];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Import from a spreadsheet</h1>
        <p className="mt-1 text-sm text-gray-600">
          Add many register entries at once from a CSV or Excel file, for example a list typed up from an old book.
        </p>
      </div>

      <section className="card space-y-4" aria-labelledby="step1">
        <h2 id="step1" className="text-lg font-semibold text-gray-900">
          1. Choose the register and get the template
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field id="sacramentType" label="Which register are these entries for?" required>
            <select id="sacramentType" className="input" value={sacramentType} onChange={(e) => changeType(e.target.value as RegisterType)}>
              {REGISTER_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          <div>
            <span className="label">Template</span>
            <button type="button" onClick={downloadTemplate} className="btn btn-secondary w-full" disabled={busy === 'template'}>
              {busy === 'template' ? 'Downloading...' : `Download the ${sacramentLabel(sacramentType)} template`}
            </button>
            <p className="mt-1 text-xs text-gray-500">
              Keep the first row (the column headings). Write dates as YYYY-MM-DD (1952-05-14) or MM/DD/YYYY (05/14/1952).
            </p>
          </div>
        </div>
      </section>

      <section className="card space-y-4" aria-labelledby="step2">
        <h2 id="step2" className="text-lg font-semibold text-gray-900">
          2. Choose your file and check it
        </h2>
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
            id="import-file"
            type="file"
            accept=".csv,.xlsx,.xls"
            className="sr-only"
            onChange={(e) => chooseFile(e.target.files?.[0])}
          />
          {file ? (
            <p className="font-medium break-all text-green-800">
              {file.name} <span className="text-sm font-normal">({Math.max(1, Math.round(file.size / 1024))} KB)</span>
            </p>
          ) : (
            <p className="font-medium text-gray-700">Drag your CSV or Excel file here</p>
          )}
          <label htmlFor="import-file" className="btn btn-secondary mt-3 inline-block cursor-pointer">
            {file ? 'Choose a different file' : 'Choose a file'}
          </label>
          <p className="mt-2 text-xs text-gray-500">CSV, XLSX or XLS, up to 10 MB. Only the first sheet is read.</p>
        </div>
        <button type="button" onClick={check} className="btn btn-primary" disabled={!file || busy === 'preview'}>
          {busy === 'preview' ? 'Checking...' : 'Check the file'}
        </button>
      </section>

      {error ? <ErrorAlert error={error} /> : null}

      {preview && (
        <section className="card space-y-4" aria-labelledby="step3">
          <h2 id="step3" className="text-lg font-semibold text-gray-900">
            3. Look over what will happen
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Stat value={preview.totalRows} label="Rows in the file" />
            <Stat value={preview.validRows} label="Will be added" tone="green" />
            <Stat value={preview.invalidRows} label="Have problems" tone={preview.invalidRows ? 'red' : undefined} />
            <Stat value={preview.duplicateRows} label="Already in the register" tone={preview.duplicateRows ? 'yellow' : undefined} />
            <Stat value={preview.newPersons} label="New people" />
            <Stat value={preview.existingPersons} label="People already on file" />
          </div>
          {preview.ignoredColumns.length > 0 && (
            <WarningAlert>These columns were not recognized and will be ignored: {preview.ignoredColumns.join(', ')}.</WarningAlert>
          )}

          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />
            Only show rows that will be skipped
          </label>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50 text-left text-gray-700">
                <tr>
                  <th className="px-3 py-2">Row</th>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Born</th>
                  <th className="px-3 py-2">{sacramentType === 'death' ? 'Died' : 'Date'}</th>
                  <th className="px-3 py-2">What will happen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {rows.slice(0, ROWS_SHOWN).map((row) => (
                  <tr key={row.rowNumber} className={row.errors.length ? 'bg-red-50' : row.duplicate ? 'bg-yellow-50' : ''}>
                    <td className="px-3 py-2 align-top">{row.rowNumber}</td>
                    <td className="px-3 py-2 align-top">{[row.firstName, row.middleName, row.lastName].filter(Boolean).join(' ') || '(no name)'}</td>
                    <td className="px-3 py-2 align-top whitespace-nowrap">{formatDate(row.dateOfBirth)}</td>
                    <td className="px-3 py-2 align-top whitespace-nowrap">{formatDate(row.sacramentDate)}</td>
                    <td className="px-3 py-2 align-top">
                      {row.errors.length > 0 ? (
                        <span className="text-red-700">Skipped: {row.errors.join(' ')}</span>
                      ) : row.duplicate ? (
                        <span className="text-yellow-800">Skipped: {row.warnings.join(' ')}</span>
                      ) : (
                        <>
                          <span className="text-green-800">{row.isNewPerson ? 'Added as a new person' : 'Added to a person already on file'}</span>
                          {row.warnings.length > 0 && <span className="block text-yellow-800">{row.warnings.join(' ')}</span>}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > ROWS_SHOWN && <p className="mt-2 text-sm text-gray-500">Showing the first {ROWS_SHOWN} of {rows.length} rows.</p>}
            {rows.length === 0 && <p className="mt-2 text-sm text-gray-500">No rows to show.</p>}
          </div>
        </section>
      )}

      {preview && (
        <section className="card space-y-4" aria-labelledby="step4">
          <h2 id="step4" className="text-lg font-semibold text-gray-900">
            4. Details for every entry, then import
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field id="church" label="Church" hint={`Leave blank for ${parishName || 'your parish'}.`}>
              <input id="church" className="input" value={church} onChange={(e) => setChurch(e.target.value)} placeholder={parishName} />
            </Field>
            <Field id="churchCity" label="City">
              <input id="churchCity" className="input" value={churchCity} onChange={(e) => setChurchCity(e.target.value)} />
            </Field>
            <Field
              id="minister"
              label="Minister"
              required={rowsNeedingMinister > 0}
              hint="Used for every row that has no Minister column of its own."
            >
              <input id="minister" className="input" value={minister} onChange={(e) => setMinister(e.target.value)} placeholder="For example: Rev. John Example" />
            </Field>
            <Field id="ministerType" label="Minister was a">
              <select id="ministerType" className="input" value={ministerType} onChange={(e) => setMinisterType(e.target.value)}>
                <option value="priest">Priest</option>
                <option value="deacon">Deacon</option>
                <option value="bishop">Bishop</option>
              </select>
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={runImport} className="btn btn-success" disabled={!!disabledReason || busy === 'import'} aria-describedby="import-disabled-reason">
              {busy === 'import'
                ? 'Importing...'
                : `Add ${preview.validRows} ${preview.validRows === 1 ? 'entry' : 'entries'} to the ${sacramentLabel(sacramentType)} register`}
            </button>
            <button type="button" onClick={startOver} className="btn btn-secondary" disabled={busy === 'import'}>
              Cancel
            </button>
          </div>
          {disabledReason && (
            <p id="import-disabled-reason" className="text-sm text-gray-600">
              {disabledReason}
            </p>
          )}
        </section>
      )}

      {result && (
        <section className="card space-y-4" aria-labelledby="result-heading">
          <h2 id="result-heading" className="text-lg font-semibold text-gray-900">
            Import finished
          </h2>
          <SuccessAlert>
            {result.eventsCreated} {result.eventsCreated === 1 ? 'entry was' : 'entries were'} added to the {sacramentLabel(resultType)} register.
          </SuccessAlert>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Stat value={result.eventsCreated} label="Entries added" tone="green" />
            <Stat value={result.personsCreated} label="New people" />
            <Stat value={result.personsMatched} label="People already on file" />
            <Stat value={result.notificationsCreated} label="Notices to prepare" />
            <Stat value={result.skipped.length} label="Rows skipped" tone={result.skipped.length ? 'red' : undefined} />
          </div>
          {result.notificationsCreated > 0 && (
            <p className="text-sm text-gray-700">
              Notices to the parishes of baptism are waiting in <Link to="/notifications" className="underline">Notifications</Link>.
            </p>
          )}
          {result.skipped.length > 0 && (
            <div>
              <h3 className="font-medium text-red-800">Rows that were not imported</h3>
              <ul className="mt-1 max-h-64 space-y-1 overflow-y-auto text-sm text-red-700">
                {result.skipped.map((s) => (
                  <li key={s.row}>
                    Row {s.row}: {s.error}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.warnings.length > 0 && (
            <WarningAlert>
              <p className="font-medium">Please check</p>
              <ul className="mt-1 max-h-64 list-disc space-y-1 overflow-y-auto pl-5">
                {result.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </WarningAlert>
          )}
          <div className="flex flex-wrap gap-3">
            <Link to={`/registers/${resultType}`} className="btn btn-primary">
              View the {sacramentLabel(resultType)} register
            </Link>
            <button type="button" onClick={startOver} className="btn btn-secondary">
              Import another file
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

function Stat({ value, label, tone }: { value: number; label: string; tone?: 'green' | 'red' | 'yellow' }) {
  const color = tone === 'green' ? 'text-green-700' : tone === 'red' ? 'text-red-700' : tone === 'yellow' ? 'text-yellow-800' : 'text-gray-900';
  return (
    <div className="rounded bg-gray-50 p-3 text-center">
      <div className={`text-2xl font-bold ${color}`}>{value}</div>
      <div className="text-xs text-gray-600">{label}</div>
    </div>
  );
}
