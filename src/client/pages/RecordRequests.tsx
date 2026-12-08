import { Fragment, useCallback, useEffect, useState } from 'react';
import api from '../utils/api';
import { formatDate, formatDateLong, formatDateTime, todayIso } from '../utils/dates';
import { useAuth } from '../contexts/AuthContext';
import { EmptyState, ErrorAlert, Field, LoadingState, Pagination, SuccessAlert, sacramentLabel } from '../components/ui';
import Modal from '../components/settings/Modal';
import { useConfirm } from '../components/settings/ConfirmDialog';
import { CopyableText, absoluteLink } from '../components/settings/CopyText';
import type { Invitation, PaginatedResponse, Parish, RecordRequest, RecordResponseData } from '../types';

const PAGE_SIZE = 25;

const RECORD_TYPES = ['baptism', 'first_communion', 'confirmation', 'marriage', 'death'];

const STATUS_STYLES: Record<string, { label: string; className: string }> = {
  pending: { label: 'Waiting for reply', className: 'bg-yellow-100 text-yellow-800' },
  fulfilled: { label: 'Record sent', className: 'bg-green-100 text-green-800' },
  denied: { label: 'Declined', className: 'bg-red-100 text-red-800' },
  cancelled: { label: 'Cancelled', className: 'bg-gray-100 text-gray-800' },
};

const EMPTY_REQUEST = {
  targetParishId: '',
  targetParishName: '',
  targetParishCity: '',
  targetParishState: '',
  personFirstName: '',
  personLastName: '',
  personDob: '',
  sacramentType: 'baptism',
  requestNotes: '',
};

const EMPTY_INVITE = { email: '', parishName: '', parishCity: '', parishState: '', message: '' };

function inviteLink(inv: { registrationLink?: string; token?: string }): string | null {
  if (inv.registrationLink) return absoluteLink(inv.registrationLink);
  if (inv.token) return absoluteLink(`/register?invitation=${encodeURIComponent(inv.token)}`);
  return null;
}

/** The reply to a request, shown in full (not hidden in a hover tooltip). */
function ReplyDetails({ req, incoming }: { req: RecordRequest; incoming: boolean }) {
  const data: RecordResponseData = req.responseData || {};
  const from = incoming ? 'Our reply' : `Reply from ${req.targetParishName || 'the parish'}`;
  if (req.status === 'denied') {
    return (
      <p>
        <span className="font-medium text-gray-900">{incoming ? 'We declined' : 'Declined'}</span>
        {req.responseNotes ? `: ${req.responseNotes}` : '. No reason was given.'}
      </p>
    );
  }
  if (req.status !== 'fulfilled') return null;
  const facts: [string, string | undefined][] = [
    ['Record', data.sacramentType ? sacramentLabel(data.sacramentType) : undefined],
    ['Date', data.date ? formatDateLong(data.date) : undefined],
    ['Church', data.church],
    ['Minister', data.minister],
    ['Entry number', data.entryNumber],
  ];
  const shown = facts.filter(([, v]) => v);
  return (
    <div className="space-y-1">
      <p className="font-medium text-gray-900">
        {from}
        {req.fulfillerName ? ` (${req.fulfillerName})` : ''}
      </p>
      {shown.length > 0 && (
        <dl className="flex flex-wrap gap-x-6 gap-y-1">
          {shown.map(([label, value]) => (
            <div key={label}>
              <dt className="inline text-gray-500">{label}: </dt>
              <dd className="inline text-gray-900">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {data.notations && (
        <p>
          <span className="text-gray-500">Notations: </span>
          <span className="whitespace-pre-wrap text-gray-900">{data.notations}</span>
        </p>
      )}
      {req.responseNotes && (
        <p>
          <span className="text-gray-500">Note: </span>
          <span className="whitespace-pre-wrap text-gray-900">{req.responseNotes}</span>
        </p>
      )}
      {shown.length === 0 && !data.notations && !req.responseNotes && <p className="text-gray-600">No details were included.</p>}
    </div>
  );
}

function FulfillForm({ req, onDone, onCancel }: { req: RecordRequest; onDone: () => void; onCancel: () => void }) {
  const [form, setForm] = useState({
    sacramentType: req.sacramentType || 'baptism',
    date: '',
    church: '',
    minister: '',
    entryNumber: '',
    notations: '',
    responseNotes: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.date) return setError('Please enter the date from the register entry.');
    if (!form.church.trim()) return setError('Please enter the church where the sacrament took place.');
    setSaving(true);
    try {
      const responseData: RecordResponseData = {
        sacramentType: form.sacramentType,
        date: form.date,
        church: form.church.trim(),
        minister: form.minister.trim(),
        entryNumber: form.entryNumber.trim(),
        notations: form.notations.trim(),
      };
      await api.fulfillRecordRequest(req.id, { responseNotes: form.responseNotes.trim() || undefined, responseData });
      onDone();
    } catch (err) {
      setError(err);
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="text-sm text-gray-600">
        {req.requestingParishName || 'The parish'} asked for the {sacramentLabel(req.sacramentType).toLowerCase()} record of{' '}
        <strong>
          {req.personFirstName} {req.personLastName}
        </strong>
        {req.personDob ? ` (born ${formatDate(req.personDob)})` : ''}. Copy the details from your register.
      </p>
      {req.requestNotes && (
        <p className="rounded bg-gray-50 p-3 text-sm text-gray-700">
          <span className="text-gray-500">Their note: </span>
          {req.requestNotes}
        </p>
      )}
      <ErrorAlert error={error} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id="ff-type" label="Record" required>
          <select id="ff-type" value={form.sacramentType} onChange={set('sacramentType')} className="input">
            {RECORD_TYPES.map((t) => (
              <option key={t} value={t}>
                {sacramentLabel(t)}
              </option>
            ))}
          </select>
        </Field>
        <Field id="ff-date" label="Date" required>
          <input id="ff-date" type="date" required max={todayIso()} value={form.date} onChange={set('date')} className="input" />
        </Field>
        <Field id="ff-church" label="Church" required>
          <input id="ff-church" type="text" required value={form.church} onChange={set('church')} className="input" />
        </Field>
        <Field id="ff-minister" label="Minister">
          <input id="ff-minister" type="text" value={form.minister} onChange={set('minister')} className="input" />
        </Field>
        <Field id="ff-entry" label="Entry number">
          <input id="ff-entry" type="text" value={form.entryNumber} onChange={set('entryNumber')} className="input" />
        </Field>
      </div>
      <Field id="ff-notations" label="Notations" hint="Everything written in the margin: confirmation, marriage, declaration of nullity, and so on. Write 'None' if there are none.">
        <textarea id="ff-notations" rows={3} value={form.notations} onChange={set('notations')} className="input" />
      </Field>
      <Field id="ff-notes" label="Note to the parish (optional)">
        <textarea id="ff-notes" rows={2} value={form.responseNotes} onChange={set('responseNotes')} className="input" />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} className="btn btn-secondary">
          Cancel
        </button>
        <button type="submit" disabled={saving} className="btn btn-success disabled:opacity-50">
          {saving ? 'Sending...' : 'Send the record'}
        </button>
      </div>
    </form>
  );
}

function DenyForm({ req, onDone, onCancel }: { req: RecordRequest; onDone: () => void; onCancel: () => void }) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!reason.trim()) return setError('Please say why, so the other parish knows what to do next.');
    setSaving(true);
    try {
      await api.denyRecordRequest(req.id, reason.trim());
      onDone();
    } catch (err) {
      setError(err);
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="text-sm text-gray-600">
        {req.requestingParishName || 'The parish'} will see your reason. For example: "No baptism found for this name between 1980 and 1990."
      </p>
      <ErrorAlert error={error} />
      <Field id="deny-reason" label="Reason" required>
        <textarea id="deny-reason" rows={3} required value={reason} onChange={(e) => setReason(e.target.value)} className="input" />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} className="btn btn-secondary">
          Cancel
        </button>
        <button type="submit" disabled={saving} className="btn btn-danger disabled:opacity-50">
          {saving ? 'Sending...' : 'Decline the request'}
        </button>
      </div>
    </form>
  );
}

export default function RecordRequests() {
  const { parish } = useAuth();
  const [confirmDialog, confirm] = useConfirm();
  const [requests, setRequests] = useState<RecordRequest[]>([]);
  const [total, setTotal] = useState(0);
  const [direction, setDirection] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  const [parishes, setParishes] = useState<Parish[]>([]);
  const [showNewRequest, setShowNewRequest] = useState(false);
  const [newRequest, setNewRequest] = useState(EMPTY_REQUEST);
  const [requestError, setRequestError] = useState<unknown>(null);

  const [showInviteForm, setShowInviteForm] = useState(false);
  const [inviteForm, setInviteForm] = useState(EMPTY_INVITE);
  const [inviteError, setInviteError] = useState<unknown>(null);
  const [createdInvite, setCreatedInvite] = useState<{ email: string; link: string | null } | null>(null);

  const [invitations, setInvitations] = useState<Invitation[] | null>(null);
  const [invitationsError, setInvitationsError] = useState<unknown>(null);
  const [showInvitations, setShowInvitations] = useState(false);
  const [shownLinkId, setShownLinkId] = useState<string | null>(null);

  const [fulfilling, setFulfilling] = useState<RecordRequest | null>(null);
  const [denying, setDenying] = useState<RecordRequest | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [actionError, setActionError] = useState<unknown>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    api
      .getRecordRequests({ direction: direction || undefined, status: statusFilter || undefined, page, limit: PAGE_SIZE })
      .then((result: PaginatedResponse<RecordRequest>) => {
        if (cancelled) return;
        setRequests(Array.isArray(result?.data) ? result.data : []);
        setTotal(Number(result?.total) || 0);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setRequests([]);
        setTotal(0);
        setLoadError(err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [direction, statusFilter, page, attempt]);

  const reload = () => setAttempt((n) => n + 1);

  useEffect(() => {
    api
      .getParishes()
      .then((data: Parish[]) => setParishes(Array.isArray(data) ? data : []))
      .catch(() => setParishes([]));
  }, []);

  const loadInvitations = useCallback(() => {
    setInvitationsError(null);
    api
      .getSentInvitations()
      .then((data: Invitation[]) => setInvitations(Array.isArray(data) ? data : []))
      .catch((err: unknown) => {
        setInvitations(null);
        setInvitationsError(err);
      });
  }, []);

  const flash = (message: string) => {
    setSuccessMessage(message);
    setActionError(null);
  };

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setRequestError(null);
    if (!newRequest.targetParishId && !newRequest.targetParishName.trim()) {
      setRequestError('Please choose a parish from the list, or type its name.');
      return;
    }
    setSubmitting(true);
    try {
      await api.createRecordRequest({
        ...newRequest,
        targetParishId: newRequest.targetParishId || undefined,
        personDob: newRequest.personDob || undefined,
      });
      setShowNewRequest(false);
      setNewRequest(EMPTY_REQUEST);
      flash('Your request was sent.');
      reload();
    } catch (err) {
      setRequestError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (req: RecordRequest) => {
    const ok = await confirm({
      title: 'Cancel this request?',
      body: (
        <p>
          The request for {req.personFirstName} {req.personLastName}'s record will be withdrawn. {req.targetParishName || 'The other parish'} will see it as
          cancelled.
        </p>
      ),
      confirmLabel: 'Cancel the request',
      cancelLabel: 'Keep it',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.cancelRecordRequest(req.id);
      flash('The request was cancelled.');
      reload();
    } catch (err) {
      setSuccessMessage('');
      setActionError(err);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError(null);
    setSubmitting(true);
    try {
      const result = await api.inviteParish(inviteForm);
      setShowInviteForm(false);
      setCreatedInvite({ email: result?.invitedEmail || inviteForm.email, link: inviteLink(result || {}) });
      setInviteForm(EMPTY_INVITE);
      if (showInvitations) loadInvitations();
    } catch (err) {
      setInviteError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const targetParish = newRequest.targetParishId ? parishes.find((p) => p.id === newRequest.targetParishId) : null;

  const renderActions = (req: RecordRequest, incoming: boolean) => (
    <>
                            {incoming && req.status === 'pending' && (
                              <div className="flex flex-col gap-2 sm:flex-row">
                                <button type="button" onClick={() => setFulfilling(req)} className="btn btn-success whitespace-nowrap px-3 py-1.5 text-sm">
                                  Send record
                                </button>
                                <button type="button" onClick={() => setDenying(req)} className="btn btn-secondary whitespace-nowrap px-3 py-1.5 text-sm">
                                  Decline
                                </button>
                              </div>
                            )}
                            {!incoming && req.status === 'pending' && (
                              <button type="button" onClick={() => handleCancel(req)} className="btn btn-secondary whitespace-nowrap px-3 py-1.5 text-sm">
                                Cancel request
                              </button>
                            )}
    </>
  );

  const otherParishOf = (req: RecordRequest, incoming: boolean) =>
    incoming
      ? [req.requestingParishName, req.requestingParishCity].filter(Boolean).join(', ')
      : [req.targetParishName, req.targetParishCity].filter(Boolean).join(', ');

  return (
    <div className="space-y-6">
      {confirmDialog}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Record Requests</h1>
          <p className="mt-1 text-sm text-gray-600">Ask another parish for a record, or answer a request sent to us.</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="button" onClick={() => { setInviteError(null); setShowInviteForm(true); }} className="btn btn-secondary">
            Invite a parish
          </button>
          <button type="button" onClick={() => { setRequestError(null); setShowNewRequest(true); }} className="btn btn-primary">
            New request
          </button>
        </div>
      </div>

      {successMessage && <SuccessAlert>{successMessage}</SuccessAlert>}
      <ErrorAlert error={actionError} />

      {createdInvite && (
        <div className="space-y-3 rounded-md border border-green-200 bg-green-50 p-4">
          <p className="text-sm text-green-900">
            Invitation created for <strong>{createdInvite.email}</strong>. Send them this link (by email, for example). It stays listed under "Sent
            invitations" too.
          </p>
          {createdInvite.link && <CopyableText label="Invitation link" value={createdInvite.link} copyLabel="Copy link" />}
          <button type="button" onClick={() => setCreatedInvite(null)} className="text-sm font-medium text-green-900 underline">
            Done, hide this
          </button>
        </div>
      )}

      {/* New request */}
      {showNewRequest && (
        <Modal title="Request a record" onClose={() => setShowNewRequest(false)}>
          <form onSubmit={handleCreateRequest} className="space-y-4">
            <ErrorAlert error={requestError} />
            <Field id="rq-parish" label="Parish that holds the record">
              <select
                id="rq-parish"
                value={newRequest.targetParishId}
                onChange={(e) => {
                  const p = parishes.find((x) => x.id === e.target.value);
                  setNewRequest((prev) => ({
                    ...prev,
                    targetParishId: e.target.value,
                    targetParishName: p?.name || '',
                    targetParishCity: p?.city || '',
                    targetParishState: p?.state || '',
                  }));
                }}
                className="input"
              >
                <option value="">Not in the list (type it below)</option>
                {parishes
                  .filter((p) => p.id !== parish?.id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.city ? ` (${[p.city, p.state].filter(Boolean).join(', ')})` : ''}
                      {p.isOnPlatform ? ', uses this app' : ''}
                    </option>
                  ))}
              </select>
            </Field>
            {!newRequest.targetParishId && (
              <div className="space-y-3 rounded-md bg-gray-50 p-3">
                <Field id="rq-pname" label="Parish name">
                  <input
                    id="rq-pname"
                    type="text"
                    value={newRequest.targetParishName}
                    onChange={(e) => setNewRequest((prev) => ({ ...prev, targetParishName: e.target.value }))}
                    className="input"
                  />
                </Field>
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <Field id="rq-pcity" label="City">
                      <input
                        id="rq-pcity"
                        type="text"
                        value={newRequest.targetParishCity}
                        onChange={(e) => setNewRequest((prev) => ({ ...prev, targetParishCity: e.target.value }))}
                        className="input"
                      />
                    </Field>
                  </div>
                  <Field id="rq-pstate" label="State">
                    <input
                      id="rq-pstate"
                      type="text"
                      maxLength={2}
                      value={newRequest.targetParishState}
                      onChange={(e) => setNewRequest((prev) => ({ ...prev, targetParishState: e.target.value }))}
                      className="input"
                    />
                  </Field>
                </div>
              </div>
            )}
            {targetParish && !targetParish.isOnPlatform && (
              <p className="text-sm text-amber-700">
                This parish does not use the app yet, so they will not see the request until they join.{' '}
                <button
                  type="button"
                  onClick={() => {
                    setShowNewRequest(false);
                    setInviteForm((prev) => ({ ...prev, parishName: targetParish.name, parishCity: targetParish.city || '', parishState: targetParish.state || '' }));
                    setShowInviteForm(true);
                  }}
                  className="font-medium underline"
                >
                  Invite them
                </button>
              </p>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field id="rq-first" label="Person's first name" required>
                <input
                  id="rq-first"
                  type="text"
                  required
                  value={newRequest.personFirstName}
                  onChange={(e) => setNewRequest((prev) => ({ ...prev, personFirstName: e.target.value }))}
                  className="input"
                />
              </Field>
              <Field id="rq-last" label="Person's last name" required>
                <input
                  id="rq-last"
                  type="text"
                  required
                  value={newRequest.personLastName}
                  onChange={(e) => setNewRequest((prev) => ({ ...prev, personLastName: e.target.value }))}
                  className="input"
                />
              </Field>
              <Field id="rq-dob" label="Date of birth">
                <input
                  id="rq-dob"
                  type="date"
                  max={todayIso()}
                  value={newRequest.personDob}
                  onChange={(e) => setNewRequest((prev) => ({ ...prev, personDob: e.target.value }))}
                  className="input"
                />
              </Field>
              <Field id="rq-type" label="Record needed" required>
                <select
                  id="rq-type"
                  value={newRequest.sacramentType}
                  onChange={(e) => setNewRequest((prev) => ({ ...prev, sacramentType: e.target.value }))}
                  className="input"
                >
                  {RECORD_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {sacramentLabel(t)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field id="rq-notes" label="Notes" hint="Anything that helps them find it: parents' names, approximate year, maiden name.">
              <textarea
                id="rq-notes"
                rows={3}
                value={newRequest.requestNotes}
                onChange={(e) => setNewRequest((prev) => ({ ...prev, requestNotes: e.target.value }))}
                className="input"
              />
            </Field>
            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setShowNewRequest(false)} className="btn btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={submitting} className="btn btn-primary disabled:opacity-50">
                {submitting ? 'Sending...' : 'Send request'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Invite a parish */}
      {showInviteForm && (
        <Modal title="Invite a parish" onClose={() => setShowInviteForm(false)} size="sm">
          <p className="mb-4 text-sm text-gray-600">
            Invite another parish's secretary to use the app, so you can exchange records and notices without paper. You will get a link to
            send them.
          </p>
          <form onSubmit={handleInvite} className="space-y-4">
            <ErrorAlert error={inviteError} />
            <Field id="inv-email" label="Their email address" required>
              <input
                id="inv-email"
                type="email"
                required
                value={inviteForm.email}
                onChange={(e) => setInviteForm((prev) => ({ ...prev, email: e.target.value }))}
                className="input"
                placeholder="office@other-parish.org"
              />
            </Field>
            <Field id="inv-pname" label="Parish name">
              <input
                id="inv-pname"
                type="text"
                value={inviteForm.parishName}
                onChange={(e) => setInviteForm((prev) => ({ ...prev, parishName: e.target.value }))}
                className="input"
              />
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <Field id="inv-city" label="City">
                  <input
                    id="inv-city"
                    type="text"
                    value={inviteForm.parishCity}
                    onChange={(e) => setInviteForm((prev) => ({ ...prev, parishCity: e.target.value }))}
                    className="input"
                  />
                </Field>
              </div>
              <Field id="inv-state" label="State">
                <input
                  id="inv-state"
                  type="text"
                  maxLength={2}
                  value={inviteForm.parishState}
                  onChange={(e) => setInviteForm((prev) => ({ ...prev, parishState: e.target.value }))}
                  className="input"
                />
              </Field>
            </div>
            <Field id="inv-message" label="Personal message">
              <textarea
                id="inv-message"
                rows={2}
                value={inviteForm.message}
                onChange={(e) => setInviteForm((prev) => ({ ...prev, message: e.target.value }))}
                className="input"
              />
            </Field>
            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setShowInviteForm(false)} className="btn btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={submitting} className="btn btn-primary disabled:opacity-50">
                {submitting ? 'Creating...' : 'Create invitation link'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {fulfilling && (
        <Modal title="Send the record" onClose={() => setFulfilling(null)} size="lg">
          <FulfillForm
            req={fulfilling}
            onCancel={() => setFulfilling(null)}
            onDone={() => {
              setFulfilling(null);
              flash('The record was sent. The other parish can see it now.');
              reload();
            }}
          />
        </Modal>
      )}

      {denying && (
        <Modal title="Decline this request" onClose={() => setDenying(null)}>
          <DenyForm
            req={denying}
            onCancel={() => setDenying(null)}
            onDone={() => {
              setDenying(null);
              flash('The request was declined. The other parish can see your reason.');
              reload();
            }}
          />
        </Modal>
      )}

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div>
          <label htmlFor="rr-direction" className="label">
            Show
          </label>
          <select
            id="rr-direction"
            value={direction}
            onChange={(e) => {
              setDirection(e.target.value);
              setPage(1);
            }}
            className="input sm:w-48"
          >
            <option value="">All requests</option>
            <option value="outgoing">Sent by us</option>
            <option value="incoming">Sent to us</option>
          </select>
        </div>
        <div>
          <label htmlFor="rr-status" className="label">
            Status
          </label>
          <select
            id="rr-status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="input sm:w-48"
          >
            <option value="">Any status</option>
            {Object.entries(STATUS_STYLES).map(([value, s]) => (
              <option key={value} value={value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          aria-expanded={showInvitations}
          onClick={() => {
            const next = !showInvitations;
            setShowInvitations(next);
            if (next) loadInvitations();
          }}
          className="text-left text-sm font-medium text-church-navy hover:underline sm:ml-auto sm:pb-2"
        >
          {showInvitations ? 'Hide sent invitations' : 'Sent invitations'}
        </button>
      </div>

      {showInvitations && (
        <section className="card" aria-labelledby="sent-inv-title">
          <h2 id="sent-inv-title" className="mb-3 font-semibold text-gray-900">
            Parishes we invited
          </h2>
          {invitationsError ? (
            <ErrorAlert error={invitationsError} onRetry={loadInvitations} />
          ) : invitations === null ? (
            <LoadingState label="Loading invitations..." />
          ) : invitations.length === 0 ? (
            <p className="text-sm text-gray-600">No invitations sent yet.</p>
          ) : (
            <ul className="divide-y divide-gray-200">
              {invitations.map((inv) => {
                const link = inv.status === 'pending' ? inviteLink(inv) : null;
                return (
                  <li key={inv.id} className="py-3">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-gray-900">{inv.invitedEmail}</p>
                        <p className="text-xs text-gray-600">
                          {inv.invitedParishName ? `${inv.invitedParishName} · ` : ''}
                          {inv.status === 'pending' ? 'Not joined yet' : inv.status === 'accepted' ? 'Joined' : 'Expired'}
                          {inv.createdAt ? ` · invited ${formatDateTime(inv.createdAt)}` : ''}
                        </p>
                      </div>
                      {link && (
                        <button
                          type="button"
                          aria-expanded={shownLinkId === inv.id}
                          onClick={() => setShownLinkId((id) => (id === inv.id ? null : inv.id))}
                          className="btn btn-secondary self-start whitespace-nowrap"
                        >
                          {shownLinkId === inv.id ? 'Hide link' : 'Show link'}
                        </button>
                      )}
                    </div>
                    {link && shownLinkId === inv.id && (
                      <div className="mt-3">
                        <CopyableText label={`Invitation link for ${inv.invitedEmail}`} value={link} copyLabel="Copy link" />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* Requests */}
      <div className="card overflow-hidden p-0">
        {loading ? (
          <LoadingState label="Loading requests..." />
        ) : loadError ? (
          <div className="p-4">
            <ErrorAlert error={loadError} onRetry={reload} />
          </div>
        ) : requests.length === 0 ? (
          <EmptyState title={direction || statusFilter ? 'No requests match these filters.' : 'No record requests yet.'}>
            <button type="button" onClick={() => setShowNewRequest(true)} className="font-medium text-church-navy hover:underline">
              Request a record from another parish
            </button>
          </EmptyState>
        ) : (
          <>
            {/* Phones: one card per request */}
            <ul className="divide-y divide-gray-200 md:hidden">
              {requests.map((req) => {
                const incoming = !!parish?.id && req.targetParishId === parish.id;
                const status = STATUS_STYLES[req.status] || { label: req.status, className: 'bg-gray-100 text-gray-800' };
                const hasReply = req.status === 'fulfilled' || req.status === 'denied';
                return (
                  <li key={req.id} className="space-y-2 p-4 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium text-gray-900">
                          {req.personFirstName} {req.personLastName}
                        </p>
                        <p className="text-gray-600">
                          {sacramentLabel(req.sacramentType)}
                          {req.personDob ? ` · born ${formatDate(req.personDob)}` : ''}
                        </p>
                      </div>
                      <span className={`badge whitespace-nowrap ${status.className}`}>{status.label}</span>
                    </div>
                    <p className="text-gray-700">
                      <span className="text-gray-500">{incoming ? 'From: ' : 'To: '}</span>
                      {otherParishOf(req, incoming)}
                    </p>
                    <p className="text-xs text-gray-500">Asked on {formatDateTime(req.createdAt)}</p>
                    {req.requestNotes && (
                      <p className="text-gray-700">
                        <span className="text-gray-500">Note: </span>
                        {req.requestNotes}
                      </p>
                    )}
                    {hasReply && (
                      <div className="rounded-md border border-gray-200 bg-gray-50 p-3 text-gray-700">
                        <ReplyDetails req={req} incoming={incoming} />
                      </div>
                    )}
                    {req.status === 'pending' && <div className="pt-1">{renderActions(req, incoming)}</div>}
                  </li>
                );
              })}
            </ul>
            {/* Tablets and computers: table */}
            <div className="relative hidden overflow-x-auto md:block">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-600">
                      Person
                    </th>
                    <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-600">
                      Record
                    </th>
                    <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-600">
                      From / To
                    </th>
                    <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-600">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-600">
                      Asked on
                    </th>
                    <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-600">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 bg-white">
                  {requests.map((req) => {
                    const incoming = !!parish?.id && req.targetParishId === parish.id;
                    const status = STATUS_STYLES[req.status] || { label: req.status, className: 'bg-gray-100 text-gray-800' };
                    const hasReply = req.status === 'fulfilled' || req.status === 'denied';
                    return (
                      <Fragment key={req.id}>
                        <tr className="align-top">
                          <td className="px-4 py-3 text-sm">
                            <span className="font-medium text-gray-900">
                              {req.personFirstName} {req.personLastName}
                            </span>
                            {req.personDob && <span className="block text-xs text-gray-500">Born {formatDate(req.personDob)}</span>}
                            {req.requestNotes && (
                              <span className="mt-1 block max-w-xs text-xs text-gray-600">
                                <span className="text-gray-500">Note: </span>
                                {req.requestNotes}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-sm text-gray-700">{sacramentLabel(req.sacramentType)}</td>
                          <td className="px-4 py-3 text-sm text-gray-700">
                            <span className="text-xs text-gray-500">{incoming ? 'From: ' : 'To: '}</span>
                            {otherParishOf(req, incoming)}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`badge ${status.className}`}>{status.label}</span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-sm text-gray-600">{formatDateTime(req.createdAt)}</td>
                          <td className="px-4 py-3 text-sm">{renderActions(req, incoming)}
                          </td>
                        </tr>
                        {hasReply && (
                          <tr className="bg-gray-50">
                            <td colSpan={6} className="px-4 pb-3 pt-0 text-sm text-gray-700">
                              <div className="rounded-md border border-gray-200 bg-white p-3">
                                <ReplyDetails req={req} incoming={incoming} />
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination page={page} total={total} limit={PAGE_SIZE} onPageChange={setPage} />
          </>
        )}
      </div>
    </div>
  );
}
