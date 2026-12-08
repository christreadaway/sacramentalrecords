// Staff: who can sign in for this parish. Administrators invite people, change roles and
// turn access off or on. Everyone else sees the list read-only.
import { useCallback, useEffect, useState } from 'react';
import api from '../../utils/api';
import { formatDateTime } from '../../utils/dates';
import { useAuth } from '../../contexts/AuthContext';
import { EmptyState, ErrorAlert, Field, LoadingState, SuccessAlert } from '../ui';
import { CopyableText, absoluteLink } from './CopyText';
import { useConfirm } from './ConfirmDialog';
import type { StaffInvitation, StaffMember, UserRole } from '../../types';
import { ROLE_LABELS } from '../../types';

const ROLE_OPTIONS: { value: UserRole; label: string; description: string }[] = [
  { value: 'secretary', label: 'Secretary', description: 'Keeps the registers, sends notices, prints certificates.' },
  { value: 'pastor', label: 'Pastor', description: 'Same as a secretary, and can see the history of changes.' },
  { value: 'admin', label: 'Administrator', description: 'Everything, plus staff, parish details and backups.' },
];

function roleLabel(role: string): string {
  return ROLE_LABELS[role as UserRole] || role;
}

function invitationLink(inv: StaffInvitation): string | null {
  if (inv.registrationLink) return absoluteLink(inv.registrationLink);
  if (inv.token) return absoluteLink(`/register?invitation=${encodeURIComponent(inv.token)}`);
  return null;
}

function expiryText(value?: string): string {
  if (!value) return '';
  return formatDateTime(value);
}

export default function StaffSection() {
  const { user, isAdmin } = useAuth();
  const [confirmDialog, confirm] = useConfirm();

  const [staff, setStaff] = useState<StaffMember[] | null>(null);
  const [staffError, setStaffError] = useState<unknown>(null);
  const [invitations, setInvitations] = useState<StaffInvitation[] | null>(null);
  const [invitationsError, setInvitationsError] = useState<unknown>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('secretary');
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<unknown>(null);
  const [newInvite, setNewInvite] = useState<StaffInvitation | null>(null);

  const [actionError, setActionError] = useState<unknown>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [shownLinkId, setShownLinkId] = useState<string | null>(null);
  const [resetLink, setResetLink] = useState<{ memberId: string; name: string; link: string; expiresAt: string } | null>(null);

  const loadStaff = useCallback(() => {
    setStaffError(null);
    api
      .getStaff()
      .then((data: StaffMember[]) => setStaff(Array.isArray(data) ? data : []))
      .catch((err: unknown) => {
        setStaff(null);
        setStaffError(err);
      });
  }, []);

  const loadInvitations = useCallback(() => {
    if (!isAdmin) return;
    setInvitationsError(null);
    api
      .getStaffInvitations()
      .then((data: StaffInvitation[]) => setInvitations(Array.isArray(data) ? data : []))
      .catch((err: unknown) => {
        setInvitations(null);
        setInvitationsError(err);
      });
  }, [isAdmin]);

  useEffect(() => {
    loadStaff();
    loadInvitations();
  }, [loadStaff, loadInvitations]);

  const runAction = async (id: string, action: () => Promise<unknown>, success: string) => {
    setBusyId(id);
    setActionError(null);
    setActionMessage(null);
    try {
      await action();
      setActionMessage(success);
      loadStaff();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusyId(null);
    }
  };

  const changeRole = async (member: StaffMember, role: UserRole) => {
    if (role === member.role) return;
    const ok = await confirm({
      title: `Change ${member.firstName}'s role?`,
      body: (
        <>
          <p>
            {member.firstName} {member.lastName} will become <strong>{roleLabel(role)}</strong> (now {roleLabel(member.role)}).
          </p>
          <p className="text-gray-600">{ROLE_OPTIONS.find((r) => r.value === role)?.description}</p>
        </>
      ),
      confirmLabel: `Make ${roleLabel(role).toLowerCase()}`,
    });
    if (!ok) return;
    await runAction(member.id, () => api.setStaffRole(member.id, role), `${member.firstName} ${member.lastName} is now ${roleLabel(role)}.`);
  };

  const deactivate = async (member: StaffMember) => {
    const ok = await confirm({
      title: `Turn off access for ${member.firstName} ${member.lastName}?`,
      body: (
        <>
          <p>They will be signed out and will not be able to sign in.</p>
          <p>Their name stays on the records they entered. You can turn access back on at any time.</p>
        </>
      ),
      confirmLabel: 'Turn off access',
      danger: true,
    });
    if (!ok) return;
    await runAction(member.id, () => api.deactivateStaff(member.id), `${member.firstName} ${member.lastName} can no longer sign in.`);
  };

  const reactivate = async (member: StaffMember) => {
    const ok = await confirm({
      title: `Turn access back on for ${member.firstName} ${member.lastName}?`,
      body: <p>They will be able to sign in again with their old password.</p>,
      confirmLabel: 'Turn access on',
    });
    if (!ok) return;
    await runAction(member.id, () => api.reactivateStaff(member.id), `${member.firstName} ${member.lastName} can sign in again.`);
  };

  const makeResetLink = async (member: StaffMember) => {
    const ok = await confirm({
      title: `Make a password reset link for ${member.firstName} ${member.lastName}?`,
      body: (
        <>
          <p>Use this when {member.firstName} has forgotten their password. Give them the link in person or by email.</p>
          <p>The link works once, for one day. Their current password keeps working until they use it.</p>
        </>
      ),
      confirmLabel: 'Make reset link',
    });
    if (!ok) return;
    setBusyId(member.id);
    setActionError(null);
    setActionMessage(null);
    try {
      const data = (await api.createPasswordReset(member.id)) as { resetLink: string; expiresAt: string };
      setResetLink({ memberId: member.id, name: `${member.firstName} ${member.lastName}`, link: absoluteLink(data.resetLink), expiresAt: data.expiresAt });
    } catch (err) {
      setActionError(err);
    } finally {
      setBusyId(null);
    }
  };

  const revoke = async (inv: StaffInvitation) => {
    const ok = await confirm({
      title: 'Withdraw this invitation?',
      body: <p>The link sent to {inv.invitedEmail} will stop working. You can send a new invitation later.</p>,
      confirmLabel: 'Withdraw invitation',
      danger: true,
    });
    if (!ok) return;
    setBusyId(inv.id);
    setActionError(null);
    setActionMessage(null);
    try {
      await api.revokeStaffInvitation(inv.id);
      setActionMessage(`The invitation for ${inv.invitedEmail} was withdrawn.`);
      if (newInvite?.id === inv.id) setNewInvite(null);
      loadInvitations();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusyId(null);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError(null);
    setNewInvite(null);
    if (!inviteEmail.trim()) {
      setInviteError('Please enter the email address of the person you are inviting.');
      return;
    }
    setInviting(true);
    try {
      const created: StaffInvitation = await api.inviteStaff(inviteEmail.trim(), inviteRole);
      setNewInvite({ ...created, invitedEmail: created.invitedEmail || inviteEmail.trim(), role: created.role || inviteRole });
      setInviteEmail('');
      setInviteRole('secretary');
      loadInvitations();
    } catch (err) {
      setInviteError(err);
    } finally {
      setInviting(false);
    }
  };

  const pendingInvitations = (invitations || []).filter((i) => !i.status || i.status === 'pending');
  const newInviteLink = newInvite ? invitationLink(newInvite) : null;

  return (
    <div className="space-y-6">
      {confirmDialog}

      <div>
        <h3 className="font-medium text-gray-900">People who can sign in</h3>
        <ErrorAlert error={actionError} className="mt-3" />
        {actionMessage && <SuccessAlert className="mt-3">{actionMessage}</SuccessAlert>}
        {resetLink && (
          <div className="mt-3 rounded-md border border-blue-200 bg-blue-50 p-4">
            <CopyableText label={`Password reset link for ${resetLink.name} (works once, for one day)`} value={resetLink.link} />
            <button type="button" onClick={() => setResetLink(null)} className="mt-2 text-sm text-gray-600 underline">
              Hide this link
            </button>
          </div>
        )}
        {staffError ? (
          <ErrorAlert error={staffError} onRetry={loadStaff} className="mt-3" />
        ) : staff === null ? (
          <LoadingState label="Loading staff..." />
        ) : staff.length === 0 ? (
          <EmptyState title="No staff accounts found." />
        ) : (
          <ul className="mt-3 divide-y divide-gray-200 rounded-md border border-gray-200">
            {staff.map((member) => {
              const isMe = member.id === user?.id;
              const busy = busyId === member.id;
              return (
                <li key={member.id} className={`flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between ${member.isActive ? '' : 'bg-gray-50'}`}>
                  <div className="min-w-0">
                    <p className="font-medium text-gray-900">
                      {member.firstName} {member.lastName}
                      {isMe && <span className="ml-2 text-sm font-normal text-gray-500">(you)</span>}
                    </p>
                    <p className="truncate text-sm text-gray-600">{member.email}</p>
                    <p className="mt-1 text-sm">
                      {member.isActive ? (
                        <span className="badge bg-green-100 text-green-800">Can sign in</span>
                      ) : (
                        <span className="badge bg-gray-200 text-gray-700">Access turned off</span>
                      )}
                      {!isAdmin && <span className="ml-2 text-gray-700">{roleLabel(member.role)}</span>}
                    </p>
                  </div>
                  {isAdmin && (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      {isMe ? (
                        <p className="text-sm text-gray-600">
                          {roleLabel(member.role)}
                          <span className="block text-xs text-gray-500">Another administrator can change your role.</span>
                        </p>
                      ) : (
                        <>
                          <label htmlFor={`role-${member.id}`} className="sr-only">
                            Role for {member.firstName} {member.lastName}
                          </label>
                          <select
                            id={`role-${member.id}`}
                            value={member.role}
                            disabled={busy || !member.isActive}
                            onChange={(e) => changeRole(member, e.target.value as UserRole)}
                            className="input sm:w-44"
                          >
                            {ROLE_OPTIONS.map((r) => (
                              <option key={r.value} value={r.value}>
                                {r.label}
                              </option>
                            ))}
                          </select>
                          {member.isActive && (
                            <button type="button" disabled={busy} onClick={() => makeResetLink(member)} className="btn btn-secondary whitespace-nowrap disabled:opacity-50">
                              Reset password
                            </button>
                          )}
                          {member.isActive ? (
                            <button type="button" disabled={busy} onClick={() => deactivate(member)} className="btn btn-secondary whitespace-nowrap text-red-700 disabled:opacity-50">
                              Turn off access
                            </button>
                          ) : (
                            <button type="button" disabled={busy} onClick={() => reactivate(member)} className="btn btn-secondary whitespace-nowrap disabled:opacity-50">
                              Turn access on
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {!isAdmin && <p className="mt-3 text-sm text-gray-600">Only a parish administrator can invite staff or change their access.</p>}
      </div>

      {isAdmin && (
        <div className="border-t pt-6">
          <h3 className="font-medium text-gray-900">Invite a coworker</h3>
          <p className="mt-1 text-sm text-gray-600">
            Each person should have their own account. The app makes a link for them: send it by email or hand it to them. They choose
            their own password when they open it.
          </p>
          <form onSubmit={handleInvite} className="mt-4 space-y-4">
            <ErrorAlert error={inviteError} />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <Field id="invite-email" label="Their email address" required>
                  <input
                    id="invite-email"
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    className="input"
                    placeholder="coworker@your-parish.org"
                  />
                </Field>
              </div>
              <Field id="invite-role" label="Role">
                <select id="invite-role" value={inviteRole} onChange={(e) => setInviteRole(e.target.value as UserRole)} className="input">
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <ul className="space-y-1 text-xs text-gray-600">
              {ROLE_OPTIONS.map((r) => (
                <li key={r.value}>
                  <strong className="text-gray-800">{r.label}:</strong> {r.description}
                </li>
              ))}
            </ul>
            <div className="flex justify-end">
              <button type="submit" disabled={inviting} className="btn btn-primary disabled:opacity-50">
                {inviting ? 'Creating invitation...' : 'Create invitation link'}
              </button>
            </div>
          </form>

          {newInvite && (
            <div className="mt-4 space-y-3 rounded-md border border-green-200 bg-green-50 p-4">
              <p className="text-sm text-green-900">
                Invitation ready for <strong>{newInvite.invitedEmail}</strong> as {roleLabel(newInvite.role)}. Send them this link.
                {newInvite.expiresAt && <> It works once and stops working on {expiryText(newInvite.expiresAt)}.</>}
              </p>
              {newInviteLink ? (
                <CopyableText label="Invitation link" value={newInviteLink} copyLabel="Copy link" />
              ) : (
                <p className="text-sm text-gray-700">The server did not return a link. Look for it in the list below.</p>
              )}
              <button type="button" className="text-sm font-medium text-green-900 underline" onClick={() => setNewInvite(null)}>
                Done, hide this
              </button>
            </div>
          )}

          <div className="mt-6">
            <h3 className="font-medium text-gray-900">Invitations not yet accepted</h3>
            {invitationsError ? (
              <ErrorAlert error={invitationsError} onRetry={loadInvitations} className="mt-3" />
            ) : invitations === null ? (
              <LoadingState label="Loading invitations..." />
            ) : pendingInvitations.length === 0 ? (
              <p className="mt-2 text-sm text-gray-600">None. Everyone you invited has joined.</p>
            ) : (
              <ul className="mt-3 divide-y divide-gray-200 rounded-md border border-gray-200">
                {pendingInvitations.map((inv) => {
                  const link = invitationLink(inv);
                  return (
                    <li key={inv.id} className="p-4">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-gray-900">{inv.invitedEmail}</p>
                          <p className="text-sm text-gray-600">
                            {roleLabel(inv.role)}
                            {inv.expiresAt && <> · link stops working {expiryText(inv.expiresAt)}</>}
                          </p>
                        </div>
                        <div className="flex gap-2">
                          {link && (
                            <button
                              type="button"
                              aria-expanded={shownLinkId === inv.id}
                              onClick={() => setShownLinkId((id) => (id === inv.id ? null : inv.id))}
                              className="btn btn-secondary whitespace-nowrap"
                            >
                              {shownLinkId === inv.id ? 'Hide link' : 'Show link'}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyId === inv.id}
                            onClick={() => revoke(inv)}
                            className="btn btn-secondary whitespace-nowrap text-red-700 disabled:opacity-50"
                          >
                            Withdraw
                          </button>
                        </div>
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
          </div>
        </div>
      )}
    </div>
  );
}
