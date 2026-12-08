// The signed-in user's own account: who they are, and changing their password.
import { useState } from 'react';
import api from '../../utils/api';
import { useAuth } from '../../contexts/AuthContext';
import { ErrorAlert, Field, SuccessAlert } from '../ui';
import { ROLE_LABELS } from '../../types';

const MIN_PASSWORD = 10;

export default function PasswordSection() {
  const { user } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmNext, setConfirmNext] = useState('');
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setDone(false);
    if (!current) {
      setError('Please type your current password.');
      return;
    }
    if (next.length < MIN_PASSWORD) {
      setError(`The new password must be at least ${MIN_PASSWORD} characters long.`);
      return;
    }
    if (next !== confirmNext) {
      setError('The two new passwords do not match. Please type the same new password in both boxes.');
      return;
    }
    if (next === current) {
      setError('The new password is the same as the current one. Please choose a different password.');
      return;
    }
    setSaving(true);
    try {
      await api.changePassword(current, next);
      setDone(true);
      setCurrent('');
      setNext('');
      setConfirmNext('');
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  };

  const type = show ? 'text' : 'password';

  return (
    <div className="space-y-4">
      {user && (
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-gray-500">Name</dt>
            <dd className="font-medium text-gray-900">
              {user.firstName} {user.lastName}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-sm text-gray-500">Email (used to sign in)</dt>
            <dd className="truncate font-medium text-gray-900">{user.email}</dd>
          </div>
          <div>
            <dt className="text-sm text-gray-500">Role</dt>
            <dd className="font-medium text-gray-900">{ROLE_LABELS[user.role] || user.role}</dd>
          </div>
        </dl>
      )}

      <form onSubmit={handleSubmit} className="space-y-4 border-t pt-4">
        <h3 className="font-medium text-gray-900">Change your password</h3>
        <ErrorAlert error={error} />
        {done && <SuccessAlert>Your password was changed. Use the new one next time you sign in.</SuccessAlert>}
        <Field id="pw-current" label="Current password" required>
          <input id="pw-current" type={type} autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className="input sm:w-80" />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="pw-new" label="New password" required hint={`At least ${MIN_PASSWORD} characters. A short phrase you will remember works well.`}>
            <input id="pw-new" type={type} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className="input" />
          </Field>
          <Field id="pw-confirm" label="Type the new password again" required>
            <input id="pw-confirm" type={type} autoComplete="new-password" value={confirmNext} onChange={(e) => setConfirmNext(e.target.value)} className="input" />
          </Field>
        </div>
        <label className="inline-flex items-center gap-2 text-sm text-gray-600">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="h-4 w-4" />
          Show passwords
        </label>
        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="btn btn-primary disabled:opacity-50">
            {saving ? 'Changing password...' : 'Change password'}
          </button>
        </div>
      </form>
    </div>
  );
}
