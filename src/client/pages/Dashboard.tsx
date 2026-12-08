import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../utils/api';
import { useAuth } from '../contexts/AuthContext';
import { formatDate } from '../utils/dates';
import { ErrorAlert, LoadingState, WarningAlert, sacramentLabel } from '../components/ui';
import { NOTICE_STATUS_BADGE, REGISTER_TITLES, noticeStatusLabel } from '../components/records/labels';
import { REGISTER_TYPES, type BackupStatus } from '../types/records';
import type { DashboardStats, Notification } from '../types';

const QUICK_ACTIONS = [
  { to: '/persons/new', label: 'Add a person', hint: 'A new parishioner or someone to record' },
  { to: '/sacraments/new', label: 'Record a sacrament', hint: 'Baptism, confirmation, marriage, and more' },
  { to: '/persons', label: 'Find a person', hint: 'Search everyone in the records' },
  { to: '/notifications', label: 'Notices', hint: 'To and from other parishes' },
];

function NoticeItem({ notice, direction }: { notice: Notification; direction: 'outgoing' | 'incoming' }) {
  const who = notice.personName || notice.eventDetails?.personName || 'Unnamed person';
  return (
    <li>
      <Link
        to={`/notifications/${notice.id}`}
        className="block rounded-md border border-gray-200 p-3 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-church-navy"
      >
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium text-gray-900">{who}</span>
          <span className={`badge ${NOTICE_STATUS_BADGE[notice.status] || 'bg-gray-100 text-gray-800'}`}>{noticeStatusLabel(notice.status, direction)}</span>
        </span>
        <span className="mt-1 block text-sm text-gray-700">
          {sacramentLabel(notice.sacramentType)}
          {notice.eventDate && ` on ${formatDate(notice.eventDate)}`}
        </span>
        <span className="block text-sm text-gray-600">
          {direction === 'outgoing'
            ? `To ${notice.receivingParishName || 'the parish of baptism'}`
            : `From ${notice.sendingParishName || 'another parish'}`}
        </span>
      </Link>
    </li>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  // Backup status is for administrators and pastors; secretaries cannot act on it
  const canSeeBackup = user?.role === 'admin' || user?.role === 'pastor';
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [backup, setBackup] = useState<BackupStatus | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    api
      .getDashboardStats()
      .then((data: DashboardStats) => setStats(data))
      .catch((err) => setError(err))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
    if (!canSeeBackup) return;
    // The reminder is a nicety: if it cannot be checked, say nothing
    api
      .getBackupStatus()
      .then((status: BackupStatus) => setBackup(status))
      .catch(() => setBackup(null));
  }, [load, canSeeBackup]);

  if (loading && !stats) return <LoadingState label="Loading the dashboard..." />;

  if (error && !stats) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
        <ErrorAlert error={error} onRetry={load} />
      </div>
    );
  }

  if (!stats) return null;

  const counts = stats.eventCounts || {};
  const registerCount = (type: string) => (counts[type] || 0) + (type === 'baptism' ? counts.profession_of_faith || 0 : 0);
  const outgoing = stats.pendingOutgoingNotifications || [];
  const incoming = stats.pendingIncomingNotifications || [];
  const recent = stats.recentEntries || [];

  return (
    <div className="space-y-6">
      {/* Parish header */}
      <div className="card bg-church-navy text-white">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold">{stats.parish?.name || 'Your parish'}</h1>
            {stats.parish?.diocese && <p className="text-blue-100">{stats.parish.diocese}</p>}
          </div>
          <Link to="/settings" className="text-sm font-medium text-white underline">
            Parish settings
          </Link>
        </div>
      </div>

      {backup?.backupRecommended && (
        <WarningAlert>
          <p>
            {backup.daysSinceBackup === null || backup.daysSinceBackup === undefined
              ? 'Your records have not been backed up yet.'
              : `It has been ${backup.daysSinceBackup} ${backup.daysSinceBackup === 1 ? 'day' : 'days'} since your records were backed up.`}{' '}
            <Link to="/settings" className="font-medium underline">
              Download a backup in Parish Settings
            </Link>
            .
          </p>
        </WarningAlert>
      )}

      {/* Quick actions */}
      <nav aria-label="Common tasks" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {QUICK_ACTIONS.map((a) => (
          <Link
            key={a.to}
            to={a.to}
            className="card block p-4 transition-shadow hover:shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-church-navy"
          >
            <span className="block font-medium text-church-navy">{a.label}</span>
            <span className="block text-sm text-gray-600">{a.hint}</span>
          </Link>
        ))}
      </nav>

      {/* Registers */}
      <section className="card" aria-labelledby="registers-heading">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="registers-heading" className="text-lg font-semibold text-gray-900">
            Register books
          </h2>
          <p className="text-sm text-gray-600">
            {stats.totalPersons === 1 ? '1 person' : `${stats.totalPersons} people`} in the records
          </p>
        </div>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
          {REGISTER_TYPES.map((type) => (
            <li key={type}>
              <Link
                to={`/registers/${type}`}
                className="block h-full rounded-md border border-gray-200 bg-gray-50 p-4 hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-church-navy"
              >
                <span className="block font-medium text-gray-900">{REGISTER_TITLES[type]}</span>
                <span className="block text-sm text-gray-600">
                  {registerCount(type) === 1 ? '1 entry' : `${registerCount(type)} entries`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Recent entries */}
        <section className="card" aria-labelledby="recent-heading">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 id="recent-heading" className="text-lg font-semibold text-gray-900">
              Recently added
            </h2>
            <span className="text-sm text-gray-600">Last 30 days</span>
          </div>
          {recent.length === 0 ? (
            <p className="py-6 text-center text-gray-700">Nothing has been recorded in the last 30 days.</p>
          ) : (
            <ul className="space-y-2">
              {recent.map((entry) => (
                <li key={entry.id}>
                  <Link
                    to={`/persons/${entry.personId}`}
                    className="block rounded-md border border-gray-200 p-3 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-church-navy"
                  >
                    <span className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-medium text-gray-900">{entry.personName}</span>
                      <span className="text-sm text-gray-600">{formatDate(entry.date)}</span>
                    </span>
                    <span className="block text-sm text-gray-700">
                      {sacramentLabel(entry.sacramentType)} · entry {entry.entryNumber}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Notices */}
        <section className="card" aria-labelledby="notices-heading">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 id="notices-heading" className="text-lg font-semibold text-gray-900">
              Notices needing attention
            </h2>
            <Link to="/notifications" className="text-sm font-medium text-church-navy underline">
              All notices
            </Link>
          </div>

          {outgoing.length === 0 && incoming.length === 0 ? (
            <p className="py-6 text-center text-gray-700">Nothing is waiting. All notices are up to date.</p>
          ) : (
            <div className="space-y-5">
              {outgoing.length > 0 && (
                <div>
                  <h3 className="mb-1 text-sm font-semibold text-gray-800">To other parishes</h3>
                  <p className="mb-2 text-xs text-gray-600">Notices about our parishioners for the parish that keeps their baptismal record.</p>
                  <ul className="space-y-2">
                    {outgoing.slice(0, 5).map((n) => (
                      <NoticeItem key={n.id} notice={n} direction="outgoing" />
                    ))}
                  </ul>
                  {outgoing.length > 5 && (
                    <Link to="/notifications?direction=outgoing" className="mt-2 inline-block text-sm font-medium text-church-navy underline">
                      {outgoing.length - 5} more
                    </Link>
                  )}
                </div>
              )}
              {incoming.length > 0 && (
                <div>
                  <h3 className="mb-1 text-sm font-semibold text-gray-800">From other parishes</h3>
                  <p className="mb-2 text-xs text-gray-600">To write in our Baptismal Register.</p>
                  <ul className="space-y-2">
                    {incoming.slice(0, 5).map((n) => (
                      <NoticeItem key={n.id} notice={n} direction="incoming" />
                    ))}
                  </ul>
                  {incoming.length > 5 && (
                    <Link to="/notifications?direction=incoming" className="mt-2 inline-block text-sm font-medium text-church-navy underline">
                      {incoming.length - 5} more
                    </Link>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
