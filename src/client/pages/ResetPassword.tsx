// Choose a new password from a one-time link made by the parish administrator.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../utils/api';
import { useAuth } from '../contexts/AuthContext';
import { ErrorAlert, Field, LoadingState } from '../components/ui';
import { formatDateTime } from '../utils/dates';

const MIN_LENGTH = 10;

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const navigate = useNavigate();
  const { resetPassword, isAuthenticated, logout } = useAuth();

  const [info, setInfo] = useState<{ email: string; firstName: string; expiresAt: string } | null>(null);
  const [linkProblem, setLinkProblem] = useState(false);
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!token) {
      setLinkProblem(true);
      setChecking(false);
      return;
    }
    api
      .getPasswordReset(token)
      .then((data: { email: string; firstName: string; expiresAt: string }) => setInfo(data))
      .catch(() => setLinkProblem(true))
      .finally(() => setChecking(false));
  }, [token]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < MIN_LENGTH) {
      setError(`Your new password must be at least ${MIN_LENGTH} characters long.`);
      return;
    }
    if (password !== confirm) {
      setError('The two passwords do not match.');
      return;
    }
    setSaving(true);
    try {
      await resetPassword(token, password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err);
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-100 px-4 py-8">
      <div className="w-full max-w-md">
        <h1 className="mb-6 text-center text-2xl font-bold text-church-navy">Choose a new password</h1>
        <div className="rounded-lg bg-white p-6 shadow-md sm:p-8">
          {checking ? (
            <LoadingState label="Checking your link..." />
          ) : linkProblem || !info ? (
            <div className="space-y-4 text-sm text-gray-700">
              <ErrorAlert error="This reset link is not valid. It may have been used already or be more than a day old." />
              <p>Ask your parish administrator to make a new one in Settings, under Staff.</p>
              <Link to="/login" className="btn btn-secondary">
                Back to sign in
              </Link>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-5" noValidate>
              {isAuthenticated && (
                <div className="rounded-md border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-900">
                  Someone is signed in on this computer.{' '}
                  <button type="button" onClick={logout} className="font-medium underline">
                    Sign them out first
                  </button>
                </div>
              )}
              <p className="text-sm text-gray-700">
                Hello {info.firstName}. Choose a new password for <strong>{info.email}</strong>. This link works once, until{' '}
                {formatDateTime(info.expiresAt)}.
              </p>
              <ErrorAlert error={error} />
              <Field id="new-password" label="New password" required hint={`At least ${MIN_LENGTH} characters.`}>
                <input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input"
                  autoFocus
                />
              </Field>
              <Field id="confirm-password" label="Type it again" required>
                <input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className="input"
                />
              </Field>
              <button type="submit" disabled={saving} className="btn btn-primary w-full py-2.5 disabled:opacity-50">
                {saving ? 'Saving...' : 'Save new password and sign in'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
