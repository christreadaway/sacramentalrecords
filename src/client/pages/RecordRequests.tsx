import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../utils/api';
import { useAuth } from '../contexts/AuthContext';
import type { RecordRequest, Parish, PaginatedResponse, Invitation } from '../types';
import { SACRAMENT_LABELS } from '../types';

const STATUS_COLORS: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-800',
  fulfilled: 'bg-green-100 text-green-800',
  denied: 'bg-red-100 text-red-800',
  cancelled: 'bg-gray-100 text-gray-800',
};

export default function RecordRequests() {
  const { parish } = useAuth();
  const [requests, setRequests] = useState<RecordRequest[]>([]);
  const [total, setTotal] = useState(0);
  const [direction, setDirection] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  // New request form
  const [showNewRequest, setShowNewRequest] = useState(false);
  const [showInviteForm, setShowInviteForm] = useState(false);
  const [parishes, setParishes] = useState<Parish[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [showInvitations, setShowInvitations] = useState(false);

  const [newRequest, setNewRequest] = useState({
    targetParishId: '',
    targetParishName: '',
    targetParishCity: '',
    targetParishState: '',
    personFirstName: '',
    personLastName: '',
    personDob: '',
    sacramentType: 'baptism',
    requestNotes: '',
  });

  const [inviteForm, setInviteForm] = useState({
    email: '',
    parishName: '',
    parishCity: '',
    parishState: '',
    message: '',
  });

  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');

  const loadRequests = () => {
    setLoading(true);
    api.getRecordRequests({ direction, status: statusFilter, page, limit: 25 })
      .then((data: unknown) => {
        const result = data as PaginatedResponse<RecordRequest>;
        setRequests(result.data);
        setTotal(result.total);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadRequests(); }, [direction, statusFilter, page]);

  useEffect(() => {
    api.getParishes().then((data: unknown) => setParishes(data as Parish[])).catch(console.error);
  }, []);

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.createRecordRequest(newRequest);
      setShowNewRequest(false);
      setNewRequest({
        targetParishId: '', targetParishName: '', targetParishCity: '', targetParishState: '',
        personFirstName: '', personLastName: '', personDob: '', sacramentType: 'baptism', requestNotes: '',
      });
      setSuccessMessage('Record request sent successfully');
      setTimeout(() => setSuccessMessage(''), 3000);
      loadRequests();
    } catch (err: any) {
      alert(err.message || 'Failed to create request');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFulfill = async (id: string) => {
    const notes = prompt('Add any notes about the record being provided:');
    if (notes === null) return;
    try {
      await api.fulfillRecordRequest(id, { responseNotes: notes });
      setSuccessMessage('Request fulfilled');
      setTimeout(() => setSuccessMessage(''), 3000);
      loadRequests();
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleDeny = async (id: string) => {
    const reason = prompt('Reason for denying this request:');
    if (reason === null) return;
    try {
      await api.denyRecordRequest(id, reason);
      loadRequests();
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleCancel = async (id: string) => {
    if (!confirm('Cancel this record request?')) return;
    try {
      await api.cancelRecordRequest(id);
      loadRequests();
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const result: any = await api.inviteParish(inviteForm);
      setShowInviteForm(false);
      setInviteForm({ email: '', parishName: '', parishCity: '', parishState: '', message: '' });
      setSuccessMessage(`Invitation created! Share this link with them: ${window.location.origin}${result.registrationLink}`);
      setTimeout(() => setSuccessMessage(''), 10000);
    } catch (err: any) {
      alert(err.message || 'Failed to send invitation');
    } finally {
      setSubmitting(false);
    }
  };

  const loadInvitations = () => {
    api.getSentInvitations()
      .then((data: unknown) => {
        setInvitations(data as Invitation[]);
        setShowInvitations(true);
      })
      .catch(console.error);
  };

  const targetParish = newRequest.targetParishId
    ? parishes.find(p => p.id === newRequest.targetParishId)
    : null;

  const isTargetOnPlatform = targetParish?.isOnPlatform;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Record Requests</h1>
          <p className="text-sm text-gray-500 mt-1">
            Request records from other parishes or fulfill incoming requests
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setShowInviteForm(true)}
            className="bg-green-600 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-green-700">
            Invite a Parish
          </button>
          <button onClick={() => setShowNewRequest(true)}
            className="bg-church-navy text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-blue-800">
            New Request
          </button>
        </div>
      </div>

      {successMessage && (
        <div className="mb-4 p-3 bg-green-50 border border-green-200 text-green-700 rounded-md text-sm break-all">
          {successMessage}
        </div>
      )}

      {/* New Request Modal */}
      {showNewRequest && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6">
            <h2 className="text-lg font-bold mb-4">Request a Record</h2>
            <form onSubmit={handleCreateRequest} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Target Parish</label>
                <select value={newRequest.targetParishId}
                  onChange={(e) => {
                    const p = parishes.find(p => p.id === e.target.value);
                    setNewRequest(prev => ({
                      ...prev,
                      targetParishId: e.target.value,
                      targetParishName: p?.name || '',
                      targetParishCity: p?.city || '',
                      targetParishState: p?.state || '',
                    }));
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md">
                  <option value="">-- Select a parish or type below --</option>
                  {parishes.filter(p => p.id !== parish?.id).map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.city}, {p.state}) {p.isOnPlatform ? ' - On Platform' : ''}
                    </option>
                  ))}
                </select>
                {!newRequest.targetParishId && (
                  <div className="mt-2 space-y-2">
                    <input type="text" placeholder="Or type parish name"
                      value={newRequest.targetParishName}
                      onChange={(e) => setNewRequest(prev => ({ ...prev, targetParishName: e.target.value }))}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm" />
                    <div className="grid grid-cols-2 gap-2">
                      <input type="text" placeholder="City"
                        value={newRequest.targetParishCity}
                        onChange={(e) => setNewRequest(prev => ({ ...prev, targetParishCity: e.target.value }))}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm" />
                      <input type="text" placeholder="State"
                        value={newRequest.targetParishState}
                        onChange={(e) => setNewRequest(prev => ({ ...prev, targetParishState: e.target.value }))}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm" />
                    </div>
                  </div>
                )}
                {newRequest.targetParishId && !isTargetOnPlatform && (
                  <p className="mt-1 text-xs text-amber-600">
                    This parish is not on the platform yet.
                    <button type="button" onClick={() => { setShowNewRequest(false); setShowInviteForm(true); }}
                      className="ml-1 underline font-medium">Invite them</button>
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Person First Name *</label>
                  <input type="text" required value={newRequest.personFirstName}
                    onChange={(e) => setNewRequest(prev => ({ ...prev, personFirstName: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Person Last Name *</label>
                  <input type="text" required value={newRequest.personLastName}
                    onChange={(e) => setNewRequest(prev => ({ ...prev, personLastName: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Date of Birth</label>
                  <input type="date" value={newRequest.personDob}
                    onChange={(e) => setNewRequest(prev => ({ ...prev, personDob: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Record Type *</label>
                  <select value={newRequest.sacramentType}
                    onChange={(e) => setNewRequest(prev => ({ ...prev, sacramentType: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md">
                    <option value="baptism">Baptism</option>
                    <option value="first_communion">First Communion</option>
                    <option value="confirmation">Confirmation</option>
                    <option value="marriage">Marriage</option>
                    <option value="death">Death</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
                <textarea value={newRequest.requestNotes}
                  onChange={(e) => setNewRequest(prev => ({ ...prev, requestNotes: e.target.value }))}
                  rows={3} className="w-full px-3 py-2 border border-gray-300 rounded-md"
                  placeholder="Any additional details to help locate the record..." />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowNewRequest(false)}
                  className="px-4 py-2 border border-gray-300 rounded-md text-sm hover:bg-gray-50">Cancel</button>
                <button type="submit" disabled={submitting}
                  className="px-4 py-2 bg-church-navy text-white rounded-md text-sm font-medium hover:bg-blue-800 disabled:opacity-50">
                  {submitting ? 'Sending...' : 'Send Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Invite Parish Modal */}
      {showInviteForm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6">
            <h2 className="text-lg font-bold mb-2">Invite a Parish</h2>
            <p className="text-sm text-gray-500 mb-4">
              Send an invitation to another parish secretary to join the platform.
              They'll register using their parish email domain.
            </p>
            <form onSubmit={handleInvite} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Secretary's Email *</label>
                <input type="email" required value={inviteForm.email}
                  onChange={(e) => setInviteForm(prev => ({ ...prev, email: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md"
                  placeholder="secretary@other-parish.org" />
                <p className="mt-1 text-xs text-gray-500">
                  Their email domain will verify their parish identity
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Parish Name</label>
                <input type="text" value={inviteForm.parishName}
                  onChange={(e) => setInviteForm(prev => ({ ...prev, parishName: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md"
                  placeholder="St. Theresa Catholic Church" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">City</label>
                  <input type="text" value={inviteForm.parishCity}
                    onChange={(e) => setInviteForm(prev => ({ ...prev, parishCity: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">State</label>
                  <input type="text" value={inviteForm.parishState}
                    onChange={(e) => setInviteForm(prev => ({ ...prev, parishState: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Personal Message</label>
                <textarea value={inviteForm.message}
                  onChange={(e) => setInviteForm(prev => ({ ...prev, message: e.target.value }))}
                  rows={2} className="w-full px-3 py-2 border border-gray-300 rounded-md"
                  placeholder="Hi, we'd like to exchange sacramental records digitally..." />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowInviteForm(false)}
                  className="px-4 py-2 border border-gray-300 rounded-md text-sm hover:bg-gray-50">Cancel</button>
                <button type="submit" disabled={submitting}
                  className="px-4 py-2 bg-green-600 text-white rounded-md text-sm font-medium hover:bg-green-700 disabled:opacity-50">
                  {submitting ? 'Sending...' : 'Create Invitation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex gap-4 mb-4">
        <select value={direction} onChange={(e) => { setDirection(e.target.value); setPage(1); }}
          className="px-3 py-2 border border-gray-300 rounded-md text-sm">
          <option value="">All Requests</option>
          <option value="outgoing">Sent by Us</option>
          <option value="incoming">Sent to Us</option>
        </select>
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
          className="px-3 py-2 border border-gray-300 rounded-md text-sm">
          <option value="">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="fulfilled">Fulfilled</option>
          <option value="denied">Denied</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <button onClick={loadInvitations}
          className="text-sm text-church-navy hover:underline ml-auto">
          View Sent Invitations
        </button>
      </div>

      {/* Invitations Panel */}
      {showInvitations && (
        <div className="mb-6 bg-white rounded-lg shadow p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-gray-900">Sent Invitations</h3>
            <button onClick={() => setShowInvitations(false)} className="text-gray-400 hover:text-gray-600 text-sm">Close</button>
          </div>
          {invitations.length === 0 ? (
            <p className="text-sm text-gray-500">No invitations sent yet.</p>
          ) : (
            <div className="space-y-2">
              {invitations.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-md">
                  <div>
                    <p className="text-sm font-medium">{inv.invitedEmail}</p>
                    <p className="text-xs text-gray-500">
                      {inv.invitedParishName && `${inv.invitedParishName} - `}
                      {inv.status === 'pending' ? 'Awaiting response' : inv.status}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                      inv.status === 'accepted' ? 'bg-green-100 text-green-800' :
                      inv.status === 'pending' ? 'bg-yellow-100 text-yellow-800' :
                      'bg-gray-100 text-gray-800'
                    }`}>
                      {inv.status}
                    </span>
                    {inv.status === 'pending' && (
                      <button onClick={() => {
                        navigator.clipboard.writeText(`${window.location.origin}${inv.registrationLink}`);
                        setSuccessMessage('Invitation link copied to clipboard!');
                        setTimeout(() => setSuccessMessage(''), 3000);
                      }}
                        className="text-xs text-church-navy hover:underline">
                        Copy Link
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Requests Table */}
      {loading ? (
        <div className="text-center py-12 text-gray-500">Loading...</div>
      ) : requests.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-lg shadow">
          <p className="text-gray-500">No record requests found.</p>
          <button onClick={() => setShowNewRequest(true)}
            className="mt-3 text-church-navy hover:underline text-sm font-medium">
            Create your first request
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-lg shadow overflow-hidden">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Person</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Record Type</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">From / To</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Date</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {requests.map((req) => {
                const isIncoming = req.targetParishId === parish?.id;
                return (
                  <tr key={req.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">
                      {req.personFirstName} {req.personLastName}
                      {req.personDob && (
                        <span className="block text-xs text-gray-500">DOB: {new Date(req.personDob).toLocaleDateString()}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-700">
                      {SACRAMENT_LABELS[req.sacramentType] || req.sacramentType}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-700">
                      {isIncoming ? (
                        <span>
                          <span className="text-xs text-gray-400">From: </span>
                          {req.requestingParishName}
                          {req.requestingParishCity && `, ${req.requestingParishCity}`}
                        </span>
                      ) : (
                        <span>
                          <span className="text-xs text-gray-400">To: </span>
                          {req.targetParishName}
                          {req.targetParishCity && `, ${req.targetParishCity}`}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLORS[req.status]}`}>
                        {req.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-500">
                      {new Date(req.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {isIncoming && req.status === 'pending' && (
                        <div className="flex gap-2">
                          <button onClick={() => handleFulfill(req.id)}
                            className="text-green-600 hover:underline text-xs font-medium">Fulfill</button>
                          <button onClick={() => handleDeny(req.id)}
                            className="text-red-600 hover:underline text-xs font-medium">Deny</button>
                        </div>
                      )}
                      {!isIncoming && req.status === 'pending' && (
                        <button onClick={() => handleCancel(req.id)}
                          className="text-gray-500 hover:underline text-xs">Cancel</button>
                      )}
                      {req.status === 'fulfilled' && req.responseNotes && (
                        <span className="text-xs text-gray-500" title={req.responseNotes}>View response</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Pagination */}
          {total > 25 && (
            <div className="px-4 py-3 border-t flex items-center justify-between">
              <span className="text-sm text-gray-500">{total} total requests</span>
              <div className="flex gap-2">
                <button disabled={page <= 1} onClick={() => setPage(p => p - 1)}
                  className="px-3 py-1 border rounded text-sm disabled:opacity-50">Previous</button>
                <button disabled={page * 25 >= total} onClick={() => setPage(p => p + 1)}
                  className="px-3 py-1 border rounded text-sm disabled:opacity-50">Next</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
