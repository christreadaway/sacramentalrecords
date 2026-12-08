import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { ErrorAlert, Field, WarningAlert } from '../components/ui';

// Vite sets import.meta.env.DEV; typed loosely so this file does not depend on vite/client types
const IS_DEV = (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV === true;

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, sessionMessage } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);

  const from = (location.state as { from?: string } | null)?.from;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(email.trim(), password);
      navigate(from && from.startsWith('/') && !from.startsWith('/login') ? from : '/', { replace: true });
    } catch (err) {
      setError(err);
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-100 px-4 py-8">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mb-4 flex justify-center">
            <svg className="h-16 w-16 text-church-navy" viewBox="0 0 100 100" fill="none" aria-hidden="true">
              <rect width="100" height="100" rx="10" fill="currentColor" fillOpacity="0.1" />
              <path d="M50 15 L50 85 M30 35 L70 35" stroke="currentColor" strokeWidth="8" strokeLinecap="round" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-church-navy">Sacramental Records</h1>
          <p className="mt-1 text-gray-600">Sign in to your parish account</p>
        </div>

        <div className="rounded-lg bg-white p-6 shadow-md sm:p-8">
          {sessionMessage && !error && <WarningAlert className="mb-4">{sessionMessage}</WarningAlert>}
          <ErrorAlert error={error} className="mb-4" />

          <form onSubmit={handleSubmit} className="space-y-5">
            <Field id="login-email" label="Email address">
              <input
                id="login-email"
                type="email"
                required
                autoComplete="username"
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input"
                placeholder="you@your-parish.org"
              />
            </Field>

            <div>
              <Field id="login-password" label="Password">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input"
                />
              </Field>
              <label className="mt-2 inline-flex items-center gap-2 text-sm text-gray-600">
                <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} className="h-4 w-4" />
                Show password
              </label>
            </div>

            <button type="submit" disabled={loading} className="btn btn-primary w-full py-2.5 disabled:opacity-50">
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <div className="mt-6 space-y-2 text-center text-sm text-gray-600">
            <p>
              New to the app?{' '}
              <Link to="/register" className="font-medium text-church-navy hover:underline">
                Register your parish
              </Link>
            </p>
            <p className="text-xs text-gray-500">
              Joining a parish that already uses the app? Ask your parish administrator for an invitation link.
            </p>
            <p className="text-xs text-gray-500">
              Forgot your password? Ask your parish administrator for a reset link (Settings, Staff).
            </p>
          </div>
        </div>

        {IS_DEV && (
          <div className="mt-4 rounded-md border border-blue-200 bg-blue-50 p-3">
            <p className="text-center text-xs text-blue-800">
              <strong>Demo (development only):</strong> admin@parish-a.example.org / sacraments123
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
