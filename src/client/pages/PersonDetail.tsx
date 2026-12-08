import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import api from '../utils/api';
import { formatDate, formatDateLong, formatDateTime } from '../utils/dates';
import { useAuth } from '../contexts/AuthContext';
import { ErrorAlert, LoadingState, SuccessAlert, WarningAlert, sacramentLabel } from '../components/ui';
import EntryCard from '../components/records/EntryCard';
import { MINISTER_TYPE_LABELS, NOTICE_STATUS_BADGE, baptismStatus, fullName, noticeStatusLabel } from '../components/records/labels';
import type { EntryRecord, PersonDetailResponse } from '../types/records';

function Item({ label, value, wide }: { label: string; value?: string | null; wide?: boolean }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="text-sm text-gray-600">{label}</dt>
      <dd className={value ? 'font-medium text-gray-900' : 'text-gray-500'}>{value || 'Not recorded'}</dd>
    </div>
  );
}

export default function PersonDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const [data, setData] = useState<PersonDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState<string | null>(() => (location.state as { message?: string } | null)?.message || null);
  const [warnings, setWarnings] = useState<string[]>(() => (location.state as { warnings?: string[] } | null)?.warnings || []);
  const [actionError, setActionError] = useState<unknown>(null);
  const [deleting, setDeleting] = useState(false);
  const [certificateBusy, setCertificateBusy] = useState(false);

  // A message passed from the previous page (e.g. "Changes saved.") is shown once
  useEffect(() => {
    if ((location.state as { message?: string; warnings?: string[] } | null)?.message) {
      navigate(location.pathname, { replace: true, state: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(
    (showSpinner = true) => {
      if (!id) return;
      if (showSpinner) setLoading(true);
      setError(null);
      api
        .getPerson(id)
        .then((response: PersonDetailResponse) => setData(response))
        .catch((err) => setError(err))
        .finally(() => setLoading(false));
    },
    [id]
  );

  useEffect(() => {
    load();
  }, [load]);

  const handleChanged = (text: string) => {
    setMessage(text);
    setActionError(null);
    load(false);
  };

  if (loading && !data) return <LoadingState label="Loading this person's record..." />;

  if (error && !data) {
    return (
      <div className="space-y-4">
        <Link to="/persons" className="text-sm font-medium text-church-navy underline">
          &larr; All persons
        </Link>
        <ErrorAlert error={error} onRetry={() => load()} />
      </div>
    );
  }

  if (!data) return null;

  const { person, events, notifications } = data;
  const relatedEvents = data.relatedEvents || [];
  const name = fullName(person);
  const status = baptismStatus(person, user?.parishId);
  const history: { entry: EntryRecord; relation: 'own' | 'spouse' }[] = [
    ...events.map((entry) => ({ entry, relation: 'own' as const })),
    ...relatedEvents.map((entry) => ({ entry, relation: 'spouse' as const })),
  ].sort((a, b) => (a.entry.date || '').localeCompare(b.entry.date || ''));
  const baptismEntry = events.find((e) => e.sacramentType === 'baptism');
  const canDelete = events.length === 0 && relatedEvents.length === 0 && notifications.length === 0;

  const downloadBaptismCertificate = async () => {
    setActionError(null);
    setCertificateBusy(true);
    try {
      await api.downloadCertificate('baptism', person.id, baptismEntry?.id);
    } catch (err) {
      setActionError(err);
    } finally {
      setCertificateBusy(false);
    }
  };

  const deletePerson = async () => {
    if (!window.confirm(`Delete the record for ${name}? This cannot be undone.`)) return;
    setDeleting(true);
    setActionError(null);
    try {
      await api.deletePerson(person.id);
      navigate('/persons', { state: { message: `The record for ${name} was deleted.` } });
    } catch (err) {
      setActionError(err);
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link to="/persons" className="text-sm font-medium text-church-navy underline">
            &larr; All persons
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-gray-900">{name}</h1>
          {person.maidenName && <p className="text-gray-700">Maiden name: {person.maidenName}</p>}
          {person.confirmationName && <p className="text-gray-700">Confirmation name: {person.confirmationName}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={`/persons/${person.id}/edit`} className="btn btn-secondary">
            Edit details
          </Link>
          <Link to={`/sacraments/new/${person.id}`} className="btn btn-primary">
            Record a sacrament
          </Link>
        </div>
      </div>

      {message && (
        <SuccessAlert>
          <div className="flex items-start justify-between gap-4">
            <p>{message}</p>
            <button type="button" onClick={() => setMessage(null)} className="shrink-0 font-medium underline">
              Dismiss
            </button>
          </div>
        </SuccessAlert>
      )}
      {warnings.map((w, i) => (
        <WarningAlert key={i}>
          <div className="flex items-start justify-between gap-4">
            <p>{w}</p>
            <button type="button" onClick={() => setWarnings((list) => list.filter((_, j) => j !== i))} className="shrink-0 font-medium underline">
              Dismiss
            </button>
          </div>
        </WarningAlert>
      ))}
      <ErrorAlert error={actionError} />
      {!!error && data && <ErrorAlert error={error} onRetry={() => load()} />}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Personal information */}
          <section className="card" aria-labelledby="personal-heading">
            <h2 id="personal-heading" className="mb-4 text-lg font-semibold text-gray-900">
              Personal information
            </h2>
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Item label="Date of birth" value={formatDateLong(person.dateOfBirth)} />
              <Item label="Place of birth" value={person.placeOfBirth} />
              <Item label="Father's name" value={person.fatherName} />
              <Item label="Mother's maiden name" value={person.motherMaidenName} />
              {(person.currentAddress || person.city) && (
                <Item
                  wide
                  label="Address"
                  value={[person.currentAddress, person.city, [person.state, person.zipCode].filter(Boolean).join(' ')].filter(Boolean).join(', ')}
                />
              )}
              {person.phone && <Item label="Phone" value={person.phone} />}
              {person.email && <Item label="Email" value={person.email} />}
            </dl>
          </section>

          {/* Baptism */}
          <section className="card" aria-labelledby="baptism-heading">
            <h2 id="baptism-heading" className="mb-4 text-lg font-semibold text-gray-900">
              Baptism
            </h2>

            {person.otherDenomination ? (
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Item label="Baptized in" value={`${person.otherDenomination} church`} />
                <Item label="Church" value={person.otherDenominationChurch} />
                <Item label="Date of that baptism" value={formatDateLong(person.otherDenominationDate)} />
                <Item label="Profession of faith (received into full communion)" value={formatDateLong(person.professionOfFaithDate)} />
              </dl>
            ) : person.baptismDate || person.baptismChurch ? (
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Item label="Date of baptism" value={formatDateLong(person.baptismDate)} />
                <Item label="Church" value={[person.baptismChurch, person.baptismChurchCity].filter(Boolean).join(', ')} />
                <Item
                  label="Minister"
                  value={
                    person.baptismMinister
                      ? `${person.baptismMinister}${person.baptismMinisterType ? ` (${MINISTER_TYPE_LABELS[person.baptismMinisterType] || person.baptismMinisterType})` : ''}`
                      : null
                  }
                />
                <Item label="Godparents" value={person.baptismSponsors} />
                {person.baptismEntryNumber && <Item label="Baptismal register entry" value={person.baptismEntryNumber} />}
              </dl>
            ) : (
              <p className="text-gray-700">No baptism information has been recorded for this person.</p>
            )}

            <div className="mt-4 text-sm">
              {status === 'here' && (
                <p className="rounded-md bg-green-50 p-3 text-green-900">
                  Our parish keeps this person's baptismal record. Confirmations, marriages, and other notations are written on it here.
                </p>
              )}
              {status === 'here' && !baptismEntry && (
                <WarningAlert className="mt-3">
                  This baptism is not in our Baptismal Register yet.{' '}
                  <Link to={`/sacraments/new/${person.id}?type=baptism`} className="font-medium underline">
                    Record it in the register
                  </Link>{' '}
                  so it has an entry number.
                </WarningAlert>
              )}
              {status === 'elsewhere_linked' && (
                <p className="rounded-md bg-blue-50 p-3 text-blue-900">
                  Baptized at another parish. When you record a confirmation, marriage, or death here, a notice is created for that parish so
                  they can note it in their baptismal register.
                </p>
              )}
              {status === 'elsewhere_unlinked' && (
                <p className="rounded-md bg-blue-50 p-3 text-blue-900">
                  Baptized at another parish that is not linked to the parish directory. Notices for it are printed as letters.{' '}
                  <Link to={`/persons/${person.id}/edit`} className="font-medium underline">
                    Link the parish
                  </Link>{' '}
                  if it is in the directory, so notices can reach it directly.
                </p>
              )}
              {status === 'other_church' && (
                <p className="rounded-md bg-purple-50 p-3 text-purple-900">
                  Baptized in another Christian church. Their reception into full communion is recorded in our Baptismal Register; no notice
                  to another parish is needed.
                </p>
              )}
              {status === 'unknown' && (
                <p className="rounded-md bg-gray-100 p-3 text-gray-800">
                  The parish of baptism is not on file.{' '}
                  <Link to={`/persons/${person.id}/edit`} className="font-medium underline">
                    Add it
                  </Link>{' '}
                  so that a notice can be sent when this person is confirmed, married, or buried.
                </p>
              )}
            </div>
          </section>

          {/* Sacramental history */}
          <section className="card" aria-labelledby="history-heading">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 id="history-heading" className="text-lg font-semibold text-gray-900">
                Sacramental history
              </h2>
              <Link to={`/sacraments/new/${person.id}`} className="text-sm font-medium text-church-navy underline">
                Record a sacrament
              </Link>
            </div>

            {history.length === 0 ? (
              <p className="py-6 text-center text-gray-700">No register entries for this person yet.</p>
            ) : (
              <div className="space-y-4">
                {history.map(({ entry, relation }) => (
                  <EntryCard key={`${relation}-${entry.id}`} entry={entry} personId={person.id} relation={relation} onChanged={handleChanged} />
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          <section className="card" aria-labelledby="actions-heading">
            <h2 id="actions-heading" className="mb-3 text-sm font-semibold text-gray-900">
              What would you like to do?
            </h2>
            <div className="space-y-2">
              <Link to={`/sacraments/new/${person.id}`} className="block rounded-md bg-gray-50 px-3 py-2 text-sm hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-church-navy">
                Record one sacrament
              </Link>
              <Link to={`/sacraments/batch/${person.id}`} className="block rounded-md bg-gray-50 px-3 py-2 text-sm hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-church-navy">
                Easter Vigil, several sacraments at once
              </Link>
              {baptismEntry && (
                <button
                  type="button"
                  onClick={downloadBaptismCertificate}
                  disabled={certificateBusy}
                  className="block w-full rounded-md bg-gray-50 px-3 py-2 text-left text-sm hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-church-navy disabled:text-gray-400"
                >
                  {certificateBusy ? 'Preparing certificate...' : 'Download baptismal certificate (with notations)'}
                </button>
              )}
              {(user?.role === 'admin' || user?.role === 'pastor') && (
                <Link to={`/history?personId=${person.id}`} className="block rounded-md bg-gray-50 px-3 py-2 text-sm hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-church-navy">
                  See the change history for this person
                </Link>
              )}
            </div>
          </section>

          <section className="card" aria-labelledby="notices-heading">
            <h2 id="notices-heading" className="mb-1 text-sm font-semibold text-gray-900">
              Notices to other parishes
            </h2>
            <p className="mb-3 text-xs text-gray-600">Sent so the parish of baptism can note this person's sacraments in its register.</p>
            {notifications.length === 0 ? (
              <p className="text-sm text-gray-700">None for this person.</p>
            ) : (
              <ul className="space-y-2">
                {notifications.map((n) => (
                  <li key={n.id}>
                    <Link to={`/notifications/${n.id}`} className="block rounded-md bg-gray-50 p-3 hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-church-navy">
                      <span className="block text-sm font-medium text-gray-900">
                        {sacramentLabel(n.sacramentType)}
                        {n.eventDate && <span className="font-normal text-gray-600"> on {formatDate(n.eventDate)}</span>}
                      </span>
                      <span className="block text-sm text-gray-700">To {n.receivingParishName || 'parish of baptism'}</span>
                      <span className={`badge mt-1 ${NOTICE_STATUS_BADGE[n.status] || 'bg-gray-100 text-gray-800'}`}>{noticeStatusLabel(n.status)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {person.notes && (
            <section className="card" aria-labelledby="notes-heading">
              <h2 id="notes-heading" className="mb-3 text-sm font-semibold text-gray-900">
                Notes
              </h2>
              <p className="whitespace-pre-wrap text-sm text-gray-700">{person.notes}</p>
            </section>
          )}

          <section className="card text-sm text-gray-600" aria-label="Record history">
            <p>Record created {formatDateTime(person.createdAt)}</p>
            <p>Last changed {formatDateTime(person.updatedAt)}</p>
          </section>

          {canDelete && (
            <section className="card" aria-labelledby="delete-heading">
              <h2 id="delete-heading" className="mb-1 text-sm font-semibold text-gray-900">
                Added by mistake?
              </h2>
              <p className="mb-3 text-sm text-gray-600">
                This person has no register entries or notices, so the record can be deleted.
              </p>
              <button type="button" onClick={deletePerson} disabled={deleting} className="btn btn-danger w-full">
                {deleting ? 'Deleting...' : 'Delete this person'}
              </button>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
