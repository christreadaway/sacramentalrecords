import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../utils/api';
import type { Notification, PaginatedResponse } from '../types';
import { SACRAMENT_LABELS, STATUS_LABELS } from '../types';

export default function NotificationList() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const page = parseInt(searchParams.get('page') || '1');
  const direction = searchParams.get('direction') || '';
  const status = searchParams.get('status') || '';

  useEffect(() => {
    setLoading(true);
    api.getNotifications({ direction: direction || undefined, status: status || undefined, page, limit: 25 })
      .then((response: PaginatedResponse<Notification>) => {
        setNotifications(response.data);
        setTotal(response.total);
        setLoading(false);
      })
      .catch((err) => {
        console.error(err);
        setLoading(false);
      });
  }, [page, direction, status]);

  const handleFilterChange = (key: string, value: string) => {
    const params: any = { page: '1' };
    if (key === 'direction' && value) params.direction = value;
    else if (direction && key !== 'direction') params.direction = direction;
    if (key === 'status' && value) params.status = value;
    else if (status && key !== 'status') params.status = status;
    setSearchParams(params);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Notifications</h1>
          <p className="text-gray-600">Cross-parish communication tracking</p>
        </div>
      </div>

      {/* Filters */}
      <div className="card">
        <div className="flex flex-wrap gap-4">
          <div>
            <label className="label">Direction</label>
            <select
              value={direction}
              onChange={(e) => handleFilterChange('direction', e.target.value)}
              className="input w-40"
            >
              <option value="">All</option>
              <option value="outgoing">Outgoing</option>
              <option value="incoming">Incoming</option>
            </select>
          </div>
          <div>
            <label className="label">Status</label>
            <select
              value={status}
              onChange={(e) => handleFilterChange('status', e.target.value)}
              className="input w-40"
            >
              <option value="">All</option>
              <option value="pending">Pending</option>
              <option value="sent">Sent</option>
              <option value="received">Received</option>
              <option value="recorded">Recorded</option>
            </select>
          </div>
        </div>
      </div>

      {/* Results */}
      <div className="card overflow-hidden p-0">
        {loading ? (
          <div className="flex items-center justify-center h-48">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-church-navy"></div>
          </div>
        ) : notifications.length === 0 ? (
          <div className="text-center py-12 text-gray-500">
            No notifications found
          </div>
        ) : (
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="table-header">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider">Person</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider">Sacrament</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider">To Parish</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider">Status</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider">Created</th>
                <th className="px-6 py-3 text-right text-xs font-medium uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {notifications.map((notification) => (
                <tr key={notification.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <Link to={`/persons/${notification.personId}`} className="text-church-navy hover:underline font-medium">
                      {notification.personName}
                    </Link>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                    <div>{SACRAMENT_LABELS[notification.sacramentType]}</div>
                    <div className="text-xs text-gray-400">{new Date(notification.eventDate).toLocaleDateString()}</div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                    {notification.receivingParishName}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className={`badge badge-${notification.status}`}>
                      {STATUS_LABELS[notification.status]}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {new Date(notification.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right text-sm">
                    <Link to={`/notifications/${notification.id}`} className="text-church-navy hover:underline">
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Legend */}
      <div className="card bg-gray-50">
        <h3 className="text-sm font-semibold text-gray-700 mb-2">Notification Workflow</h3>
        <div className="flex flex-wrap gap-4 text-sm">
          <div className="flex items-center">
            <span className="badge badge-pending mr-2">Pending</span>
            <span className="text-gray-600">Created, not yet sent</span>
          </div>
          <div className="flex items-center">
            <span className="badge badge-sent mr-2">Sent</span>
            <span className="text-gray-600">Letter printed/sent</span>
          </div>
          <div className="flex items-center">
            <span className="badge badge-received mr-2">Received</span>
            <span className="text-gray-600">Acknowledged by receiving parish</span>
          </div>
          <div className="flex items-center">
            <span className="badge badge-recorded mr-2">Recorded</span>
            <span className="text-gray-600">Added to baptismal register</span>
          </div>
        </div>
      </div>
    </div>
  );
}
