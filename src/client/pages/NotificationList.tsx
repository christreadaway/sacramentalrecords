import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../utils/api';
import { formatDate, formatDateTime } from '../utils/dates';
import { useAuth } from '../contexts/AuthContext';
import { EmptyState, ErrorAlert, LoadingState, Pagination, sacramentLabel } from '../components/ui';
import Modal from '../components/settings/Modal';
import IncomingNoticeForm from '../components/notifications/IncomingNoticeForm';
import {
  NOTICE_STATUS_OPTIONS,
  announceNotificationsChanged,
  noticeBadgeClass,
  noticeDirection,
  noticePersonName,
  noticeStatusLabel,
} from '../components/notifications/status';
import type { Notification, NotificationDirection, PaginatedResponse, PendingNotificationCounts } from '../types';

const PAGE_SIZE = 25;

export default function NotificationList() {
  const navigate = useNavigate();
  const { parish } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [counts, setCounts] = useState<PendingNotificationCounts | null>(null);
  const [showIncomingForm, setShowIncomingForm] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const direction: NotificationDirection = searchParams.get('direction') === 'incoming' ? 'incoming' : 'outgoing';
  const status = searchParams.get('status') || '';
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getNotifications({ direction, status: status || undefined, page, limit: PAGE_SIZE })
      .then((response: PaginatedResponse<Notification>) => {
        if (cancelled) return;
        setNotifications(Array.isArray(response?.data) ? response.data : []);
        setTotal(Number(response?.total) || 0);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setNotifications([]);
        setTotal(0);
        setError(err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [direction, status, page, attempt]);

  const loadCounts = useCallback(() => {
    api
      .getPendingNotificationCount()
      .then((data: PendingNotificationCounts) => setCounts(data))
      .catch(() => setCounts(null));
  }, []);

  useEffect(loadCounts, [loadCounts, attempt]);

  const updateParams = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setSearchParams(next);
  };

  const setDirection = (d: NotificationDirection) => updateParams({ direction: d, status: null, page: null });

  const handleIncomingCreated = (created: Notification) => {
    setShowIncomingForm(false);
    announceNotificationsChanged();
    if (created?.id) {
      navigate(`/notifications/${created.id}`, { state: { justLogged: true } });
    } else {
      updateParams({ direction: 'incoming', status: null, page: null });
      setAttempt((n) => n + 1);
    }
  };

  const tabs: { key: NotificationDirection; label: string; hint: string; count?: number }[] = [
    { key: 'outgoing', label: 'Outgoing', hint: 'Notices we send', count: counts?.outgoing },
    { key: 'incoming', label: 'Incoming', hint: 'Notices sent to us', count: counts?.incoming },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Notifications</h1>
          <p className="mt-1 max-w-2xl text-gray-600">
            Notices between parishes so each baptismal register stays complete. When someone baptized elsewhere is confirmed, married or
            dies here, their parish of baptism must be told.
          </p>
        </div>
        <button type="button" className="btn btn-primary whitespace-nowrap" onClick={() => setShowIncomingForm(true)}>
          Log a notice that arrived by mail
        </button>
      </div>

      {showIncomingForm && (
        <Modal title="Log a notice that arrived by mail" onClose={() => setShowIncomingForm(false)} size="lg">
          <IncomingNoticeForm onCreated={handleIncomingCreated} onCancel={() => setShowIncomingForm(false)} />
        </Modal>
      )}

      {/* Direction tabs */}
      <div className="border-b border-gray-300">
        <div role="group" aria-label="Which notices" className="-mb-px flex gap-2">
          {tabs.map((tab) => {
            const selected = direction === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                aria-pressed={selected}
                onClick={() => setDirection(tab.key)}
                className={`flex items-center gap-2 rounded-t-md border px-4 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-church-navy ${
                  selected ? 'border-gray-300 border-b-white bg-white text-church-navy' : 'border-transparent text-gray-600 hover:text-gray-900'
                }`}
              >
                <span>
                  {tab.label}
                  <span className="hidden font-normal text-gray-500 sm:inline"> ({tab.hint.toLowerCase()})</span>
                </span>
                {typeof tab.count === 'number' && tab.count > 0 && (
                  <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
                    {tab.count}
                    <span className="sr-only"> need attention</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Status filter */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <label htmlFor="notice-status" className="label">
            Show
          </label>
          <select id="notice-status" value={status} onChange={(e) => updateParams({ status: e.target.value || null, page: null })} className="input w-full sm:w-72">
            <option value="">All {direction} notices</option>
            {NOTICE_STATUS_OPTIONS.filter((o) => direction === 'outgoing' || o.value !== 'pending').map((o) => (
              <option key={o.value} value={o.value}>
                {direction === 'incoming' ? noticeStatusLabel(o.value, 'incoming') : o.label}
              </option>
            ))}
          </select>
        </div>
        {!loading && !error && <p className="text-sm text-gray-600">{total === 1 ? '1 notice' : `${total} notices`}</p>}
      </div>

      <div className="card overflow-hidden p-0">
        {loading ? (
          <LoadingState label="Loading notices..." />
        ) : error ? (
          <div className="p-4">
            <ErrorAlert error={error} onRetry={() => setAttempt((n) => n + 1)} />
          </div>
        ) : notifications.length === 0 ? (
          <EmptyState title={status ? 'No notices with this status.' : direction === 'outgoing' ? 'No outgoing notices yet.' : 'No incoming notices yet.'}>
            {direction === 'outgoing'
              ? 'Notices are created for you when you record a confirmation, marriage or death for someone baptized at another parish.'
              : 'Notices from parishes that use this app appear here. Use "Log a notice that arrived by mail" for paper letters.'}
          </EmptyState>
        ) : (
          <>
            {/* Phones: one card per notice */}
            <ul className="divide-y divide-gray-200 md:hidden">
              {notifications.map((n) => {
                const dir = noticeDirection(n, parish?.id);
                const name = noticePersonName(n);
                const other = dir === 'outgoing' ? n.receivingParishName : n.sendingParishName;
                return (
                  <li key={n.id}>
                    <Link to={`/notifications/${n.id}`} className="block space-y-1 p-4 hover:bg-gray-50 focus:bg-gray-50 focus:outline-none">
                      <span className="flex items-start justify-between gap-2">
                        <span className="font-medium text-church-navy">{name}</span>
                        <span className={`${noticeBadgeClass(n.status)} whitespace-nowrap`}>{noticeStatusLabel(n.status, dir)}</span>
                      </span>
                      <span className="block text-sm text-gray-700">
                        {sacramentLabel(n.sacramentType)} on {formatDate(n.eventDate)}
                      </span>
                      <span className="block text-sm text-gray-600">
                        {dir === 'outgoing' ? 'To ' : 'From '}
                        {other || 'unknown parish'} · {n.method === 'paper' ? 'by mail' : 'in the app'}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            {/* Tablets and computers: table */}
            <div className="relative hidden overflow-x-auto md:block">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="table-header">
                  <tr>
                    <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">
                      Person
                    </th>
                    <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">
                      About
                    </th>
                    <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">
                      {direction === 'outgoing' ? 'To parish' : 'From parish'}
                    </th>
                    <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">
                      Created
                    </th>
                    <th scope="col" className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider">
                      <span className="sr-only">Open</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 bg-white">
                  {notifications.map((n) => {
                    const dir = noticeDirection(n, parish?.id);
                    const name = noticePersonName(n);
                    return (
                      <tr key={n.id} className="hover:bg-gray-50">
                        <td className="px-4 py-3 text-sm">
                          {dir === 'outgoing' && n.personId ? (
                            <Link to={`/persons/${n.personId}`} className="font-medium text-church-navy hover:underline">
                              {name}
                            </Link>
                          ) : (
                            <span className="font-medium text-gray-900">{name}</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-sm text-gray-700">
                          <div>{sacramentLabel(n.sacramentType)}</div>
                          <div className="text-xs text-gray-500">{formatDate(n.eventDate)}</div>
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-700">
                          {dir === 'outgoing' ? n.receivingParishName || 'Unknown parish' : n.sendingParishName || 'Unknown parish'}
                          <div className="text-xs text-gray-500">{n.method === 'paper' ? 'By mail' : 'In the app'}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={noticeBadgeClass(n.status)}>{noticeStatusLabel(n.status, dir)}</span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-sm text-gray-500">{formatDateTime(n.createdAt)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right text-sm">
                          <Link
                            to={`/notifications/${n.id}`}
                            className="font-medium text-church-navy hover:underline"
                            aria-label={`Open the ${sacramentLabel(n.sacramentType).toLowerCase()} notice for ${name}`}
                          >
                            Open
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination page={page} total={total} limit={PAGE_SIZE} onPageChange={(p) => updateParams({ page: p > 1 ? String(p) : null })} />
          </>
        )}
      </div>

      <div className="card bg-gray-50">
        <h2 className="mb-2 text-sm font-semibold text-gray-700">What the statuses mean</h2>
        {direction === 'outgoing' ? (
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="inline">
                <span className="badge badge-pending">Waiting to be sent</span>
              </dt>
              <dd className="mt-1 text-gray-600">The notice is ready. Print and mail the letter (or send it in the app), then mark it sent.</dd>
            </div>
            <div>
              <dt className="inline">
                <span className="badge badge-sent">Sent</span>
              </dt>
              <dd className="mt-1 text-gray-600">We sent it. Waiting for the parish of baptism to record it.</dd>
            </div>
            <div>
              <dt className="inline">
                <span className="badge badge-received">Received</span>
              </dt>
              <dd className="mt-1 text-gray-600">The other parish has opened it in the app.</dd>
            </div>
            <div>
              <dt className="inline">
                <span className="badge badge-recorded">Written in baptismal register</span>
              </dt>
              <dd className="mt-1 text-gray-600">Done. The parish of baptism added the notation.</dd>
            </div>
          </dl>
        ) : (
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="inline">
                <span className="badge badge-sent">New</span>
              </dt>
              <dd className="mt-1 text-gray-600">Another parish sent this to us. Open it to see who it is about.</dd>
            </div>
            <div>
              <dt className="inline">
                <span className="badge badge-received">Received</span>
              </dt>
              <dd className="mt-1 text-gray-600">We have it. Next, find the baptism entry and record it.</dd>
            </div>
            <div>
              <dt className="inline">
                <span className="badge badge-recorded">Written in baptismal register</span>
              </dt>
              <dd className="mt-1 text-gray-600">Done. The notation is on the person's baptismal record.</dd>
            </div>
          </dl>
        )}
      </div>
    </div>
  );
}
