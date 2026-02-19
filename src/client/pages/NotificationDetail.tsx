import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import api from '../utils/api';
import type { Notification } from '../types';
import { SACRAMENT_LABELS, STATUS_LABELS } from '../types';

export default function NotificationDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [notification, setNotification] = useState<Notification | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;

    api.getNotification(id)
      .then((data: Notification) => {
        setNotification(data);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, [id]);

  const handleMarkSent = async () => {
    if (!id) return;
    setUpdating(true);
    try {
      const updated = await api.markNotificationSent(id) as Notification;
      setNotification(updated);
    } catch (err: any) {
      setError(err.message);
    }
    setUpdating(false);
  };

  const handleMarkReceived = async () => {
    if (!id) return;
    setUpdating(true);
    try {
      const updated = await api.markNotificationReceived(id) as Notification;
      setNotification(updated);
    } catch (err: any) {
      setError(err.message);
    }
    setUpdating(false);
  };

  const handleMarkRecorded = async () => {
    if (!id) return;
    setUpdating(true);
    try {
      const updated = await api.markNotificationRecorded(id) as Notification;
      setNotification(updated);
    } catch (err: any) {
      setError(err.message);
    }
    setUpdating(false);
  };

  const handleDownloadLetter = () => {
    if (!id) return;
    api.downloadNotificationLetter(id);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-church-navy"></div>
      </div>
    );
  }

  if (error || !notification) {
    return (
      <div className="card bg-red-50 border border-red-200">
        <h2 className="text-lg font-semibold text-red-700">Error</h2>
        <p className="text-red-600 mt-2">{error || 'Notification not found'}</p>
        <button onClick={() => navigate('/notifications')} className="btn btn-secondary mt-4">
          Back to Notifications
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <button onClick={() => navigate(-1)} className="text-church-navy hover:underline text-sm mb-2">
            &larr; Back
          </button>
          <h1 className="text-2xl font-bold text-gray-900">Notification Details</h1>
        </div>
        <span className={`badge badge-${notification.status} text-base px-4 py-2`}>
          {STATUS_LABELS[notification.status]}
        </span>
      </div>

      {/* Person info */}
      <div className="card">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Person</h2>
        <div className="flex items-center justify-between">
          <div>
            <Link to={`/persons/${notification.personId}`} className="text-xl font-medium text-church-navy hover:underline">
              {notification.personName}
            </Link>
            {notification.personDob && (
              <p className="text-gray-600">DOB: {new Date(notification.personDob).toLocaleDateString()}</p>
            )}
            {notification.personBaptismDate && (
              <p className="text-gray-600">
                Baptized: {new Date(notification.personBaptismDate).toLocaleDateString()} at {notification.personBaptismChurch}
              </p>
            )}
          </div>
          <Link to={`/persons/${notification.personId}`} className="btn btn-secondary">
            View Record
          </Link>
        </div>
      </div>

      {/* Sacrament info */}
      <div className="card">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Sacrament Details</h2>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <dt className="text-sm text-gray-500">Sacrament Type</dt>
            <dd className="font-medium">{SACRAMENT_LABELS[notification.sacramentType]}</dd>
          </div>
          <div>
            <dt className="text-sm text-gray-500">Date</dt>
            <dd className="font-medium">{new Date(notification.eventDate).toLocaleDateString()}</dd>
          </div>
          {notification.eventDetails?.church && (
            <div>
              <dt className="text-sm text-gray-500">Church</dt>
              <dd className="font-medium">{notification.eventDetails.church}</dd>
            </div>
          )}
          {notification.eventDetails?.minister && (
            <div>
              <dt className="text-sm text-gray-500">Minister</dt>
              <dd className="font-medium">{notification.eventDetails.minister}</dd>
            </div>
          )}
          {notification.eventDetails?.entryNumber && (
            <div>
              <dt className="text-sm text-gray-500">Entry Number</dt>
              <dd className="font-medium">{notification.eventDetails.entryNumber}</dd>
            </div>
          )}
        </dl>
      </div>

      {/* Notification info */}
      <div className="card">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Notification Details</h2>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <dt className="text-sm text-gray-500">Sending Parish</dt>
            <dd className="font-medium">{notification.sendingParishName || 'Our Parish'}</dd>
          </div>
          <div>
            <dt className="text-sm text-gray-500">Receiving Parish</dt>
            <dd className="font-medium">{notification.receivingParishName}</dd>
          </div>
          <div>
            <dt className="text-sm text-gray-500">Method</dt>
            <dd className="font-medium capitalize">{notification.method}</dd>
          </div>
          <div>
            <dt className="text-sm text-gray-500">Created</dt>
            <dd className="font-medium">{new Date(notification.createdAt).toLocaleString()}</dd>
          </div>
          {notification.dateSent && (
            <div>
              <dt className="text-sm text-gray-500">Date Sent</dt>
              <dd className="font-medium">{new Date(notification.dateSent).toLocaleString()}</dd>
            </div>
          )}
          {notification.dateReceived && (
            <div>
              <dt className="text-sm text-gray-500">Date Received</dt>
              <dd className="font-medium">{new Date(notification.dateReceived).toLocaleString()}</dd>
            </div>
          )}
          {notification.dateRecorded && (
            <div>
              <dt className="text-sm text-gray-500">Date Recorded</dt>
              <dd className="font-medium">{new Date(notification.dateRecorded).toLocaleString()}</dd>
            </div>
          )}
        </dl>
        {notification.notes && (
          <div className="mt-4 p-3 bg-gray-50 rounded">
            <h3 className="text-sm font-medium text-gray-700">Notes</h3>
            <p className="text-gray-600 mt-1">{notification.notes}</p>
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="card">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Actions</h2>

        <div className="space-y-4">
          {/* Download letter */}
          <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
            <div>
              <h3 className="font-medium">Download Notification Letter</h3>
              <p className="text-sm text-gray-600">Generate a PDF letter to send to the baptismal parish</p>
            </div>
            <button onClick={handleDownloadLetter} className="btn btn-secondary">
              Download PDF
            </button>
          </div>

          {/* Status workflow */}
          {notification.status === 'pending' && (
            <div className="flex items-center justify-between p-4 bg-yellow-50 rounded-lg">
              <div>
                <h3 className="font-medium">Mark as Sent</h3>
                <p className="text-sm text-gray-600">After printing and mailing the letter</p>
              </div>
              <button onClick={handleMarkSent} disabled={updating} className="btn btn-primary">
                {updating ? 'Updating...' : 'Mark Sent'}
              </button>
            </div>
          )}

          {notification.status === 'sent' && (
            <div className="flex items-center justify-between p-4 bg-blue-50 rounded-lg">
              <div>
                <h3 className="font-medium">Mark as Received</h3>
                <p className="text-sm text-gray-600">When you receive confirmation from the other parish</p>
              </div>
              <button onClick={handleMarkReceived} disabled={updating} className="btn btn-primary">
                {updating ? 'Updating...' : 'Mark Received'}
              </button>
            </div>
          )}

          {notification.status === 'received' && (
            <div className="flex items-center justify-between p-4 bg-purple-50 rounded-lg">
              <div>
                <h3 className="font-medium">Mark as Recorded</h3>
                <p className="text-sm text-gray-600">After recording in the baptismal register</p>
              </div>
              <button onClick={handleMarkRecorded} disabled={updating} className="btn btn-success">
                {updating ? 'Updating...' : 'Mark Recorded'}
              </button>
            </div>
          )}

          {notification.status === 'recorded' && (
            <div className="p-4 bg-green-50 rounded-lg">
              <h3 className="font-medium text-green-800">Completed</h3>
              <p className="text-sm text-green-700">This notification has been fully processed and recorded.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
