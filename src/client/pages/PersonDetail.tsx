import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import api from '../utils/api';
import type { Person, SacramentalEvent, Notification } from '../types';
import { SACRAMENT_LABELS, STATUS_LABELS, MINISTER_LABELS } from '../types';

interface PersonData {
  person: Person;
  events: SacramentalEvent[];
  notifications: Notification[];
}

export default function PersonDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [data, setData] = useState<PersonData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;

    api.getPerson(id)
      .then((response: PersonData) => {
        setData(response);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, [id]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-church-navy"></div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="card bg-red-50 border border-red-200">
        <h2 className="text-lg font-semibold text-red-700">Error</h2>
        <p className="text-red-600 mt-2">{error || 'Person not found'}</p>
        <button onClick={() => navigate('/persons')} className="btn btn-secondary mt-4">
          Back to Persons
        </button>
      </div>
    );
  }

  const { person, events, notifications } = data;
  const fullName = `${person.firstName} ${person.middleName || ''} ${person.lastName}`.replace(/\s+/g, ' ');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <button onClick={() => navigate(-1)} className="text-church-navy hover:underline text-sm mb-2 flex items-center">
            &larr; Back
          </button>
          <h1 className="text-2xl font-bold text-gray-900">{fullName}</h1>
          {person.confirmationName && (
            <p className="text-gray-600">Confirmation name: {person.confirmationName}</p>
          )}
        </div>
        <div className="flex gap-2">
          <Link to={`/persons/${id}/edit`} className="btn btn-secondary">
            Edit
          </Link>
          <Link to={`/sacraments/new/${id}`} className="btn btn-primary">
            + Record Sacrament
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Personal Information */}
        <div className="lg:col-span-2 space-y-6">
          <div className="card">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Personal Information</h2>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <dt className="text-sm text-gray-500">Date of Birth</dt>
                <dd className="font-medium">{new Date(person.dateOfBirth).toLocaleDateString()}</dd>
              </div>
              <div>
                <dt className="text-sm text-gray-500">Place of Birth</dt>
                <dd className="font-medium">{person.placeOfBirth}</dd>
              </div>
              <div>
                <dt className="text-sm text-gray-500">Father's Name</dt>
                <dd className="font-medium">{person.fatherName}</dd>
              </div>
              <div>
                <dt className="text-sm text-gray-500">Mother's Maiden Name</dt>
                <dd className="font-medium">{person.motherMaidenName}</dd>
              </div>
              {person.currentAddress && (
                <div className="sm:col-span-2">
                  <dt className="text-sm text-gray-500">Current Address</dt>
                  <dd className="font-medium">
                    {person.currentAddress}
                    {person.city && `, ${person.city}`}
                    {person.state && `, ${person.state}`}
                    {person.zipCode && ` ${person.zipCode}`}
                  </dd>
                </div>
              )}
              {person.phone && (
                <div>
                  <dt className="text-sm text-gray-500">Phone</dt>
                  <dd className="font-medium">{person.phone}</dd>
                </div>
              )}
              {person.email && (
                <div>
                  <dt className="text-sm text-gray-500">Email</dt>
                  <dd className="font-medium">{person.email}</dd>
                </div>
              )}
            </dl>
          </div>

          {/* Baptism Information */}
          <div className="card">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Baptism Record</h2>
            {person.otherDenomination ? (
              <div className="bg-blue-50 p-4 rounded-lg">
                <p className="text-sm text-blue-800 mb-2">
                  <strong>Convert from {person.otherDenomination}</strong>
                </p>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <dt className="text-sm text-gray-500">Original Baptism</dt>
                    <dd className="font-medium">
                      {person.otherDenominationChurch}
                      {person.otherDenominationDate && (
                        <span className="text-gray-500 text-sm block">
                          {new Date(person.otherDenominationDate).toLocaleDateString()}
                        </span>
                      )}
                    </dd>
                  </div>
                  {person.professionOfFaithDate && (
                    <div>
                      <dt className="text-sm text-gray-500">Profession of Faith</dt>
                      <dd className="font-medium">{new Date(person.professionOfFaithDate).toLocaleDateString()}</dd>
                    </div>
                  )}
                </dl>
              </div>
            ) : person.baptismDate ? (
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <dt className="text-sm text-gray-500">Date</dt>
                  <dd className="font-medium">{new Date(person.baptismDate).toLocaleDateString()}</dd>
                </div>
                <div>
                  <dt className="text-sm text-gray-500">Church</dt>
                  <dd className="font-medium">
                    {person.baptismChurch}
                    {person.baptismChurchCity && <span className="text-gray-500">, {person.baptismChurchCity}</span>}
                  </dd>
                </div>
                {person.baptismMinister && (
                  <div>
                    <dt className="text-sm text-gray-500">Minister</dt>
                    <dd className="font-medium">
                      {person.baptismMinister}
                      {person.baptismMinisterType && (
                        <span className="text-gray-500 text-sm"> ({MINISTER_LABELS[person.baptismMinisterType]})</span>
                      )}
                    </dd>
                  </div>
                )}
                {person.baptismSponsors && (
                  <div>
                    <dt className="text-sm text-gray-500">Godparents/Sponsors</dt>
                    <dd className="font-medium">{person.baptismSponsors}</dd>
                  </div>
                )}
                {person.baptismEntryNumber && (
                  <div>
                    <dt className="text-sm text-gray-500">Entry Number</dt>
                    <dd className="font-medium">{person.baptismEntryNumber}</dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="text-gray-500">Baptism information not recorded</p>
            )}

            {person.isBaptizedHere ? (
              <div className="mt-4 p-2 bg-green-50 rounded text-sm text-green-700">
                Baptismal record maintained at this parish
              </div>
            ) : (
              <div className="mt-4 p-2 bg-yellow-50 rounded text-sm text-yellow-700">
                Baptized at another parish - notifications sent on sacrament entry
              </div>
            )}
          </div>

          {/* Sacramental History */}
          <div className="card">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-gray-900">Sacramental History</h2>
              <Link to={`/sacraments/new/${id}`} className="text-sm text-church-navy hover:underline">
                + Add
              </Link>
            </div>

            {events.length === 0 ? (
              <p className="text-gray-500 text-center py-8">No sacraments recorded</p>
            ) : (
              <div className="space-y-4">
                {events.map((event) => (
                  <div key={event.id} className="border rounded-lg p-4">
                    <div className="flex items-start justify-between">
                      <div>
                        <h3 className="font-semibold text-gray-900">
                          {SACRAMENT_LABELS[event.sacramentType]}
                        </h3>
                        <p className="text-sm text-gray-600">
                          {new Date(event.date).toLocaleDateString()} at {event.church}
                          {event.churchCity && `, ${event.churchCity}`}
                        </p>
                      </div>
                      <span className="text-xs text-gray-400">{event.entryNumber}</span>
                    </div>

                    <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                      <div>
                        <dt className="text-gray-500">Minister</dt>
                        <dd>{event.minister} ({MINISTER_LABELS[event.ministerType]})</dd>
                      </div>
                      {event.details.sponsor && (
                        <div>
                          <dt className="text-gray-500">Sponsor</dt>
                          <dd>{event.details.sponsor}</dd>
                        </div>
                      )}
                      {event.details.confirmationName && (
                        <div>
                          <dt className="text-gray-500">Confirmation Name</dt>
                          <dd>{event.details.confirmationName}</dd>
                        </div>
                      )}
                      {event.details.spouseName && (
                        <div>
                          <dt className="text-gray-500">Spouse</dt>
                          <dd>{event.details.spouseName}</dd>
                        </div>
                      )}
                      {event.details.witnesses && (
                        <div className="col-span-2">
                          <dt className="text-gray-500">Witnesses</dt>
                          <dd>{event.details.witnesses}</dd>
                        </div>
                      )}
                    </dl>

                    {event.remarks && (
                      <div className="mt-3 p-2 bg-gray-50 rounded text-sm text-gray-600">
                        <strong>Remarks:</strong> {event.remarks}
                      </div>
                    )}

                    <div className="mt-3 flex gap-2">
                      <button
                        onClick={() => api.downloadCertificate(event.sacramentType, person.id, event.id)}
                        className="text-xs text-church-navy hover:underline"
                      >
                        Download Certificate
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {/* Quick Actions */}
          <div className="card">
            <h3 className="text-sm font-semibold text-gray-900 mb-3">Quick Actions</h3>
            <div className="space-y-2">
              <Link
                to={`/sacraments/new/${id}`}
                className="block w-full text-left px-3 py-2 text-sm bg-gray-50 rounded hover:bg-gray-100"
              >
                Record Single Sacrament
              </Link>
              <Link
                to={`/sacraments/batch/${id}`}
                className="block w-full text-left px-3 py-2 text-sm bg-gray-50 rounded hover:bg-gray-100"
              >
                RCIA / Easter Vigil Entry
              </Link>
              {events.some(e => e.sacramentType === 'baptism') && (
                <button
                  onClick={() => api.downloadCertificate('baptism', person.id)}
                  className="block w-full text-left px-3 py-2 text-sm bg-gray-50 rounded hover:bg-gray-100"
                >
                  Download Baptism Certificate
                </button>
              )}
            </div>
          </div>

          {/* Notifications */}
          {notifications.length > 0 && (
            <div className="card">
              <h3 className="text-sm font-semibold text-gray-900 mb-3">Cross-Parish Notifications</h3>
              <div className="space-y-2">
                {notifications.map((notification) => (
                  <Link
                    key={notification.id}
                    to={`/notifications/${notification.id}`}
                    className="block p-2 bg-gray-50 rounded hover:bg-gray-100"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">
                        {SACRAMENT_LABELS[notification.sacramentType]}
                      </span>
                      <span className={`badge badge-${notification.status}`}>
                        {STATUS_LABELS[notification.status]}
                      </span>
                    </div>
                    <div className="text-xs text-gray-500 mt-1">
                      To: {notification.receivingParishName}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Notes */}
          {person.notes && (
            <div className="card">
              <h3 className="text-sm font-semibold text-gray-900 mb-3">Notes</h3>
              <p className="text-sm text-gray-600 whitespace-pre-wrap">{person.notes}</p>
            </div>
          )}

          {/* Metadata */}
          <div className="card text-sm text-gray-500">
            <div>Created: {new Date(person.createdAt).toLocaleString()}</div>
            <div>Updated: {new Date(person.updatedAt).toLocaleString()}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
