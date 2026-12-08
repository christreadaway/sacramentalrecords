import { ReactNode, useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import api, { ApiError } from '../utils/api';
import { formatDateLong, formatDateTime } from '../utils/dates';
import { useAuth } from '../contexts/AuthContext';
import { ErrorAlert, LoadingState, SuccessAlert, sacramentLabel } from '../components/ui';
import { useConfirm } from '../components/settings/ConfirmDialog';
import PersonPicker from '../components/notifications/PersonPicker';
import {
  announceNotificationsChanged,
  noticeBadgeClass,
  noticeDirection,
  noticePersonName,
  noticeStatusLabel,
} from '../components/notifications/status';
import type { Notification, QuickSearchResult } from '../types';

/** Date-only values print as calendar dates; timestamps print with the time. */
function when(value?: string | null): string {
  if (!value) return '';
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDateLong(value) : formatDateTime(value);
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  if (children === null || children === undefined || children === '' || children === false) return null;
  return (
    <div>
      <dt className="text-sm text-gray-500">{label}</dt>
      <dd className="font-medium text-gray-900">{children}</dd>
    </div>
  );
}

function ActionCard({ tone = 'gray', title, children }: { tone?: 'gray' | 'yellow' | 'blue' | 'purple' | 'green'; title: string; children: ReactNode }) {
  const tones: Record<string, string> = {
    gray: 'bg-gray-50 border-gray-200',
    yellow: 'bg-yellow-50 border-yellow-200',
    blue: 'bg-blue-50 border-blue-200',
    purple: 'bg-purple-50 border-purple-200',
    green: 'bg-green-50 border-green-200',
  };
  return (
    <div className={`rounded-lg border p-4 ${tones[tone]}`}>
      <h3 className="font-medium text-gray-900">{title}</h3>
      <div className="mt-2 space-y-3 text-sm text-gray-700">{children}</div>
    </div>
  );
}

export default function NotificationDetail() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const { parish } = useAuth();
  const [confirmDialog, confirm] = useConfirm();
  const [notification, setNotification] = useState<Notification | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(
    (location.state as { justLogged?: boolean } | null)?.justLogged
      ? 'Notice saved. When you are ready, record it in your baptismal register below.'
      : null
  );
  const [recordPerson, setRecordPerson] = useState<QuickSearchResult | null>(null);

  const load = useCallback(
    (quiet = false) => {
      if (!id) return;
      if (!quiet) setLoading(true);
      setLoadError(null);
      api
        .getNotification(id)
        .then((data: Notification) => setNotification(data))
        .catch((err: unknown) => {
          if (!quiet) setLoadError(err);
        })
        .finally(() => setLoading(false));
    },
    [id]
  );

  useEffect(() => load(), [load]);

  // If the notice is already linked to one of our people, pre-select them for recording
  const receivingPersonId = notification?.receivingPersonId;
  useEffect(() => {
    if (!receivingPersonId) return;
    let cancelled = false;
    api
      .getPerson(receivingPersonId)
      .then((data: any) => {
        const p = data?.person || data;
        if (cancelled || !p?.id) return;
        setRecordPerson(
          (current) =>
            current || {
              id: p.id,
              name: [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' '),
              dateOfBirth: p.dateOfBirth,
              baptismDate: p.baptismDate,
              baptismChurch: p.baptismChurch,
            }
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [receivingPersonId]);

  if (loading) return <LoadingState label="Loading notice..." />;

  if (loadError || !notification) {
    const notFound = loadError instanceof ApiError && loadError.status === 404;
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Link to="/notifications" className="text-sm text-church-navy hover:underline">
          &larr; All notifications
        </Link>
        {notFound ? (
          <div className="card">
            <h1 className="text-xl font-semibold text-gray-900">Notice not found</h1>
            <p className="mt-2 text-gray-700">This notice does not exist, or it belongs to another parish.</p>
          </div>
        ) : (
          <ErrorAlert error={loadError || 'This notice could not be loaded.'} onRetry={() => load()} />
        )}
      </div>
    );
  }

  const n = notification;
  const d = n.eventDetails || {};
  const direction = noticeDirection(n, parish?.id);
  const outgoing = direction === 'outgoing';
  const otherParish = (outgoing ? n.receivingParishName : n.sendingParishName) || 'the other parish';
  const personName = noticePersonName(n);
  const what = sacramentLabel(n.sacramentType);
  const isPaper = n.method === 'paper';

  /** Run a status change: confirm first, keep the page on failure, refresh the badge on success. */
  const act = async (key: string, run: () => Promise<Notification | undefined>, success: string) => {
    setBusy(key);
    setActionError(null);
    setActionMessage(null);
    try {
      const updated = await run();
      if (updated && typeof updated === 'object') setNotification((prev) => (prev ? { ...prev, ...updated } : updated));
      else load(true);
      setActionMessage(success);
      announceNotificationsChanged();
    } catch (err) {
      setActionError(err);
      // Someone else may have changed it meanwhile: show the current state
      if (err instanceof ApiError && err.status === 409) load(true);
    } finally {
      setBusy(null);
    }
  };

  const handlePrint = async () => {
    setActionError(null);
    setBusy('print');
    try {
      await api.downloadNotificationLetter(n.id);
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(null);
    }
  };

  const handleMarkSent = async () => {
    const ok = await confirm({
      title: 'Mark this notice as sent?',
      body: isPaper ? (
        <p>Only do this once the letter to {otherParish} has been printed and put in the mail.</p>
      ) : (
        <p>{otherParish} also uses this app. They will see this notice in their Incoming notices.</p>
      ),
      confirmLabel: 'Mark as sent',
    });
    if (!ok) return;
    await act('send', () => api.markNotificationSent(n.id), isPaper ? 'Marked as sent.' : `Sent. ${otherParish} can now see it.`);
  };

  const handleConfirmedByMail = async () => {
    const ok = await confirm({
      title: `Did ${otherParish} confirm by mail?`,
      body: <p>Only do this when {otherParish} has written back to say the notation is now in their baptismal register.</p>,
      confirmLabel: 'Yes, they confirmed',
    });
    if (!ok) return;
    await act('confirmed', () => api.markNotificationRecorded(n.id), 'Recorded. This notice is complete.');
  };

  const handleMarkReceived = async () => {
    const ok = await confirm({
      title: 'Mark this notice as received?',
      body: <p>{otherParish} will see that you have it. You can record it in your baptismal register now or later.</p>,
      confirmLabel: 'Mark received',
    });
    if (!ok) return;
    await act('receive', () => api.markNotificationReceived(n.id), 'Marked as received.');
  };

  const handleRecord = async () => {
    if (!recordPerson) return;
    const ok = await confirm({
      title: `Record this on ${recordPerson.name}'s record?`,
      body: (
        <>
          <p>
            The app will add a dated notation to <strong>{recordPerson.name}</strong>'s record: {what}, {formatDateLong(n.eventDate)}
            {d.church ? `, ${d.church}` : ''} (notice from {otherParish}).
          </p>
          <p>The notice will then show as written in the baptismal register. If you also keep the paper book, write the notation in its margin too.</p>
        </>
      ),
      confirmLabel: 'Record it',
    });
    if (!ok) return;
    await act('record', () => api.markNotificationRecorded(n.id, recordPerson.id), `Recorded on ${recordPerson.name}'s record.`);
  };

  const handleRecordPaperOnly = async () => {
    const ok = await confirm({
      title: 'Mark as recorded without linking a person?',
      body: (
        <>
          <p>Use this when the baptism is only in your old paper register and the person is not in this app.</p>
          <p>Write the notation in the margin of the paper register first.</p>
        </>
      ),
      confirmLabel: 'Mark as recorded',
    });
    if (!ok) return;
    await act('record-paper', () => api.markNotificationRecorded(n.id), 'Marked as written in the baptismal register.');
  };

  const canRecordHere = !outgoing && (n.status === 'sent' || n.status === 'received');

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {confirmDialog}

      <div>
        <Link to={`/notifications?direction=${direction}`} className="text-sm text-church-navy hover:underline">
          &larr; {outgoing ? 'Outgoing' : 'Incoming'} notices
        </Link>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">
              {what} notice: {personName}
            </h1>
            <p className="mt-1 text-gray-600">
              {outgoing ? `From us to ${otherParish}` : `To us from ${otherParish}`} · {isPaper ? 'by mail' : 'in the app'}
            </p>
          </div>
          <span className={`${noticeBadgeClass(n.status)} self-start px-3 py-1 text-sm`}>{noticeStatusLabel(n.status, direction)}</span>
        </div>
      </div>

      {/* What to do next */}
      <section className="card" aria-labelledby="next-step-title">
        <h2 id="next-step-title" className="mb-4 text-lg font-semibold text-gray-900">
          {n.status === 'recorded' ? 'Status' : 'Next step'}
        </h2>
        <div className="space-y-4" aria-live="polite">
          <ErrorAlert error={actionError} />
          {actionMessage && <SuccessAlert>{actionMessage}</SuccessAlert>}

          {outgoing && n.status === 'pending' && (
            <ActionCard tone="yellow" title={isPaper ? 'Print the letter and mail it' : `Send it to ${otherParish}`}>
              {isPaper ? (
                <ol className="list-decimal space-y-1 pl-5">
                  <li>Print the letter and mail it to {otherParish}.</li>
                  <li>Once it is in the mail, click "Mark as sent".</li>
                </ol>
              ) : (
                <p>{otherParish} also uses this app. Marking it sent delivers it to them. You can still print a copy for your files.</p>
              )}
              <div className="flex flex-col gap-2 sm:flex-row">
                <button type="button" onClick={handlePrint} disabled={busy !== null} className={`btn ${isPaper ? 'btn-primary' : 'btn-secondary'} disabled:opacity-50`}>
                  {busy === 'print' ? 'Preparing letter...' : isPaper ? 'Print letter' : 'Print a copy'}
                </button>
                <button type="button" onClick={handleMarkSent} disabled={busy !== null} className={`btn ${isPaper ? 'btn-secondary' : 'btn-primary'} disabled:opacity-50`}>
                  {busy === 'send' ? 'Saving...' : 'Mark as sent'}
                </button>
              </div>
            </ActionCard>
          )}

          {outgoing && n.status === 'sent' && isPaper && (
            <ActionCard tone="blue" title={`Waiting for ${otherParish}`}>
              <p>The letter was sent. When {otherParish} writes back to say they added the notation to their baptismal register, record it here.</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <button type="button" onClick={handleConfirmedByMail} disabled={busy !== null} className="btn btn-primary disabled:opacity-50">
                  {busy === 'confirmed' ? 'Saving...' : 'Baptismal parish confirmed by mail'}
                </button>
                <button type="button" onClick={handlePrint} disabled={busy !== null} className="btn btn-secondary disabled:opacity-50">
                  {busy === 'print' ? 'Preparing letter...' : 'Print the letter again'}
                </button>
              </div>
            </ActionCard>
          )}

          {outgoing && (n.status === 'sent' || n.status === 'received') && !isPaper && (
            <ActionCard tone="blue" title={`Waiting for ${otherParish}`}>
              <p>
                {n.status === 'received' ? `${otherParish} has received it.` : `${otherParish} can see it in the app.`} Nothing more to do here: it
                will show as complete once they write it in their baptismal register.
              </p>
            </ActionCard>
          )}

          {!outgoing && n.status === 'sent' && (
            <ActionCard tone="blue" title="Let them know you have it">
              <p>{otherParish} sent this notice to you. Mark it received, then record it in your baptismal register (below).</p>
              <button type="button" onClick={handleMarkReceived} disabled={busy !== null} className="btn btn-secondary disabled:opacity-50">
                {busy === 'receive' ? 'Saving...' : 'Mark received'}
              </button>
            </ActionCard>
          )}

          {canRecordHere && (
            <ActionCard tone="purple" title="Record in our baptismal register">
              <p>
                Find the person's baptism in our records. Use the details under "Who it is about" (birth date, parents, baptism date) to make sure
                it is the right person.
              </p>
              <PersonPicker
                label="Find the person in our parish's records"
                initialQuery={d.lastName || ''}
                selected={recordPerson}
                onSelect={setRecordPerson}
              />
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <button type="button" onClick={handleRecord} disabled={busy !== null || !recordPerson} className="btn btn-primary disabled:cursor-not-allowed disabled:opacity-50">
                  {busy === 'record' ? 'Recording...' : 'Record in our baptismal register'}
                </button>
                {!recordPerson && <span className="text-xs text-gray-500">Pick the person first.</span>}
              </div>
              <p className="border-t border-purple-200 pt-3">
                Baptism only in the old paper book?{' '}
                <button type="button" onClick={handleRecordPaperOnly} disabled={busy !== null} className="font-medium text-church-navy underline disabled:opacity-50">
                  Mark as recorded without linking a person
                </button>
              </p>
            </ActionCard>
          )}

          {n.status === 'recorded' && (
            <ActionCard tone="green" title="Complete">
              <p>
                {outgoing
                  ? `${otherParish} has the notation in their baptismal register.`
                  : 'This notice is written in our baptismal register.'}
                {n.dateRecorded && ` Recorded ${when(n.dateRecorded)}.`}
              </p>
              {!outgoing && n.receivingPersonId && (
                <Link to={`/persons/${n.receivingPersonId}`} className="btn btn-secondary inline-block">
                  Open the baptismal record
                </Link>
              )}
            </ActionCard>
          )}
        </div>
      </section>

      {/* Who it is about */}
      <section className="card" aria-labelledby="who-title">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="who-title" className="text-lg font-semibold text-gray-900">
            Who it is about
          </h2>
          {outgoing && n.personId && (
            <Link to={`/persons/${n.personId}`} className="btn btn-secondary">
              Open person record
            </Link>
          )}
        </div>
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Item label="Name">{personName}</Item>
          <Item label="Date of birth">{when(d.dateOfBirth || n.personDob)}</Item>
          <Item label="Father">{d.fatherName}</Item>
          <Item label="Mother's maiden name">{d.motherMaidenName}</Item>
          <Item label="Baptized">{when(d.baptismDate || n.personBaptismDate)}</Item>
          <Item label="Church of baptism">
            {[d.baptismChurch || n.personBaptismChurch, d.baptismChurchCity].filter(Boolean).join(', ')}
          </Item>
          <Item label="Baptism entry number">{d.baptismEntryNumber}</Item>
        </dl>
      </section>

      {/* The sacrament */}
      <section className="card" aria-labelledby="sacrament-title">
        <h2 id="sacrament-title" className="mb-4 text-lg font-semibold text-gray-900">
          The {what.toLowerCase()}
        </h2>
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Item label={n.sacramentType === 'death' ? 'Date of death' : 'Date'}>{formatDateLong(n.eventDate)}</Item>
          <Item label="Church">{[d.church, d.churchCity].filter(Boolean).join(', ')}</Item>
          <Item label="Minister">{d.minister}</Item>
          <Item label="Entry number">{d.entryNumber}</Item>
          <Item label="Spouse">{d.spouseName}</Item>
          <Item label="Declaration of nullity date">{when(d.annulmentDate)}</Item>
          <Item label="Tribunal reference">{d.tribunalReference}</Item>
        </dl>
      </section>

      {/* History */}
      <section className="card" aria-labelledby="history-title">
        <h2 id="history-title" className="mb-4 text-lg font-semibold text-gray-900">
          Notice history
        </h2>
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Item label="From">{n.sendingParishName || (outgoing ? parish?.name : '')}</Item>
          <Item label="To">{n.receivingParishName}</Item>
          <Item label="How">{isPaper ? 'Letter by mail' : 'Through this app'}</Item>
          <Item label="Created">{when(n.createdAt)}</Item>
          <Item label="Sent">{when(n.dateSent)}</Item>
          <Item label="Received">{when(n.dateReceived)}</Item>
          <Item label="Written in baptismal register">{when(n.dateRecorded)}</Item>
        </dl>
        {n.notes && (
          <div className="mt-4 rounded bg-gray-50 p-3">
            <h3 className="text-sm font-medium text-gray-700">Notes</h3>
            <p className="mt-1 whitespace-pre-wrap text-gray-700">{n.notes}</p>
          </div>
        )}
      </section>
    </div>
  );
}
