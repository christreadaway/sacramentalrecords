// Change history (the audit trail): who added, corrected, printed, or sent what, and when.
// Administrators and pastors only. Corrections show the values before and after, so
// nothing in the registers is ever changed without a trace.
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../utils/api';
import { useAuth } from '../contexts/AuthContext';
import { formatDateTime } from '../utils/dates';
import { EmptyState, ErrorAlert, LoadingState, Pagination, sacramentLabel } from '../components/ui';
import type { PersonDetailResponse } from '../types/records';

interface AuditEntry {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  previousValue: unknown;
  newValue: unknown;
  userName: string | null;
  userEmail: string | null;
  personId: string | null;
  personName: string | null;
  sacramentType: string | null;
  entryNumber: string | null;
  createdAt: string;
}

const PAGE_SIZE = 50;

const ACTION_FILTERS: { value: string; label: string }[] = [
  { value: '', label: 'Everything' },
  { value: 'create', label: 'Added' },
  { value: 'update', label: 'Changed or corrected' },
  { value: 'annotate', label: 'Notes and notations' },
  { value: 'status_change', label: 'Notices and requests' },
  { value: 'export', label: 'Printed or downloaded' },
  { value: 'delete', label: 'Deleted' },
  { value: 'login', label: 'Signed in' },
  { value: 'login_failed', label: 'Failed sign-in attempts' },
  { value: 'backup', label: 'Backups' },
];

/** camelCase or snake_case key to plain words: "baptism_date" to "baptism date". */
function words(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase();
}

function describe(e: AuditEntry): string {
  const who = e.personName || 'a person';
  const entry = `${sacramentLabel(e.sacramentType) || 'register'} entry${e.entryNumber ? ` ${e.entryNumber}` : ''}`;
  const key = `${e.entityType}:${e.action}`;
  switch (key) {
    case 'person:create': return `Added the record for ${who}`;
    case 'person:update': return `Changed the details of ${who}`;
    case 'person:delete': return 'Deleted a person record that had no register entries';
    case 'person:annotate': return `Added a notation to the record of ${who}`;
    case 'person:export': return `Printed a certificate for ${who}`;
    case 'sacramental_event:create': return `Recorded the ${entry} for ${who}`;
    case 'sacramental_event:update': return `Corrected the ${entry} for ${who}`;
    case 'sacramental_event:annotate': return `Added a note to the ${entry} for ${who}`;
    case 'sacramental_event:export': return `Printed the ${entry} for ${who}`;
    case 'notification:create': return 'Created a notice to another parish';
    case 'notification:status_change': return 'Updated a notice between parishes';
    case 'notification:export': return 'Printed a notice letter';
    case 'register:export': return 'Printed register pages';
    case 'record_request:create': return 'Asked another parish for a record';
    case 'record_request:status_change': return 'Answered or closed a record request';
    case 'invitation:invite': return 'Made an invitation link';
    case 'invitation:revoke': return 'Withdrew an invitation';
    case 'user:create': return 'A new account was created';
    case 'user:login': return 'Signed in';
    case 'user:login_failed': return 'Someone tried to sign in with a wrong password';
    case 'user:update': return 'Changed an account (role, password, or reset link)';
    case 'user:deactivate': return 'Turned off access for an account';
    case 'user:reactivate': return 'Turned access back on for an account';
    case 'parish:backup': return 'Downloaded a backup of the parish records';
    case 'parish:update': return 'Changed the parish details';
    case 'parish:create': return 'Added a parish to the directory';
    case 'import:create': return 'Imported entries from a spreadsheet';
    case 'document_upload:create': return 'Uploaded a scanned register book';
    case 'document_upload:delete': return 'Deleted a scanned register book';
    default: return `${words(e.action)} ${words(e.entityType)}`.replace(/^./, (c) => c.toUpperCase());
  }
}

function show(value: unknown): string {
  if (value === null || value === undefined || value === '') return '(empty)';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/** For corrections: the fields that changed, with before and after. */
function changes(e: AuditEntry): { field: string; before: string; after: string }[] {
  const before = e.previousValue && typeof e.previousValue === 'object' ? (e.previousValue as Record<string, unknown>) : null;
  const after = e.newValue && typeof e.newValue === 'object' ? (e.newValue as Record<string, unknown>) : null;
  if (!before || !after) return [];
  const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)]));
  return keys
    .filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]))
    .slice(0, 12)
    .map((k) => ({ field: words(k), before: show(before[k]), after: show(after[k]) }));
}

export default function ChangeHistory() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const action = params.get('action') || '';
  const personId = params.get('personId') || '';

  const [data, setData] = useState<{ data: AuditEntry[]; total: number } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [personName, setPersonName] = useState<string | null>(null);

  const allowed = user?.role === 'admin' || user?.role === 'pastor';

  const load = useCallback(() => {
    if (!allowed) return;
    setError(null);
    setData(null);
    api
      .getAuditTrail({ page, limit: PAGE_SIZE, action: action || undefined, personId: personId || undefined })
      .then((d: { data: AuditEntry[]; total: number }) => setData(d))
      .catch(setError);
  }, [allowed, page, action, personId]);

  useEffect(load, [load]);

  // The person's name for the heading, even before anything about them is in the history
  useEffect(() => {
    setPersonName(null);
    if (!allowed || !personId) return;
    let cancelled = false;
    api
      .getPerson(personId)
      .then((d: PersonDetailResponse) => {
        if (!cancelled) setPersonName([d.person.firstName, d.person.lastName].filter(Boolean).join(' '));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [allowed, personId]);

  const update = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    setParams(p);
  };

  if (!allowed) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-gray-900">Change history</h1>
        <p className="text-gray-700">Only a pastor or a parish administrator can see the change history.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Change history</h1>
        <p className="mt-1 text-gray-600">
          Every addition, correction, notation, printout, and sign-in is kept here with who did it and when. Corrections show
          what the entry said before.
        </p>
      </div>

      <div className="card flex flex-col gap-4 sm:flex-row sm:items-end">
        <div>
          <label htmlFor="history-action" className="label">
            Show
          </label>
          <select
            id="history-action"
            className="input sm:w-64"
            value={action}
            onChange={(e) => update({ action: e.target.value || null, page: null })}
          >
            {ACTION_FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
        {personId && (
          <div className="text-sm text-gray-700">
            Showing changes for {personName ? <strong>{personName}</strong> : 'one person'}.{' '}
            <Link to={`/persons/${personId}`} className="text-church-navy underline">
              Open their record
            </Link>{' '}
            <button type="button" className="ml-2 text-church-navy underline" onClick={() => update({ personId: null, page: null })}>
              Show everyone
            </button>
          </div>
        )}
      </div>

      {error ? (
        <ErrorAlert error={error} onRetry={load} />
      ) : !data ? (
        <LoadingState label="Loading the change history..." />
      ) : data.data.length === 0 ? (
        personId ? (
          <EmptyState title="Nothing recorded for this person yet.">
            Additions, corrections, and printouts for this person will appear here. Records entered before the change history
            began have no history to show.
          </EmptyState>
        ) : (
          <EmptyState title="Nothing to show yet.">Changes appear here as soon as anyone adds or corrects a record.</EmptyState>
        )
      ) : (
        <div className="card p-0">
          <ul className="divide-y divide-gray-200">
            {data.data.map((e) => {
              const diff = e.action === 'update' ? changes(e) : [];
              return (
                <li key={e.id} className="p-4">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
                    <p className="font-medium text-gray-900">
                      {describe(e)}
                      {e.personId && e.personId !== personId && (
                        <Link to={`/persons/${e.personId}`} className="ml-2 text-sm font-normal text-church-navy underline">
                          Open record
                        </Link>
                      )}
                    </p>
                    <p className="shrink-0 text-sm text-gray-500">{formatDateTime(e.createdAt)}</p>
                  </div>
                  <p className="text-sm text-gray-600">By {e.userName || 'someone no longer on staff'}</p>
                  {diff.length > 0 && (
                    <dl className="mt-2 grid gap-1 rounded-md bg-gray-50 p-3 text-sm">
                      {diff.map((d) => (
                        <div key={d.field} className="break-words">
                          <dt className="inline font-medium text-gray-700">{d.field}</dt>{' '}
                          <dd className="inline text-gray-600">
                            was <span className="line-through">{d.before}</span>, now {d.after}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </li>
              );
            })}
          </ul>
          <Pagination page={page} total={data.total} limit={PAGE_SIZE} onPageChange={(p) => update({ page: p > 1 ? String(p) : null })} />
        </div>
      )}
    </div>
  );
}
