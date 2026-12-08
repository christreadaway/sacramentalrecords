import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import api, { ApiError } from '../utils/api';
import { ErrorAlert, Field, LoadingState, WarningAlert } from '../components/ui';
import type { DomainCheck, InvitationInfo } from '../types';
import { ROLE_LABELS } from '../types';

const MIN_PASSWORD = 10;

function roleName(role?: string | null): string {
  if (!role) return 'a staff member';
  const label = ROLE_LABELS[role as keyof typeof ROLE_LABELS] || role;
  return /^[aeiou]/i.test(label) ? `an ${label.toLowerCase()}` : `a ${label.toLowerCase()}`;
}

function Logo() {
  return (
    <div className="mb-3 flex justify-center">
      <svg className="h-12 w-12 text-church-navy" viewBox="0 0 100 100" fill="none" aria-hidden="true">
        <rect width="100" height="100" rx="10" fill="currentColor" fillOpacity="0.1" />
        <path d="M50 15 L50 85 M30 35 L70 35" stroke="currentColor" strokeWidth="8" strokeLinecap="round" />
      </svg>
    </div>
  );
}

/** Someone opened an invitation link on a computer where another person is still signed in. */
function SignedInNotice({ token }: { token: string }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-100 px-4">
      <div className="card max-w-md">
        <h1 className="text-xl font-semibold text-gray-900">Accept an invitation</h1>
        <p className="mt-3 text-gray-700">
          This computer is signed in as{' '}
          <strong>
            {user?.firstName} {user?.lastName}
          </strong>
          . To accept the invitation and create a new account, sign out first.
        </p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              logout();
              navigate(`/register?invitation=${encodeURIComponent(token)}`, { replace: true });
            }}
          >
            Sign out and continue
          </button>
          <Link to="/" className="btn btn-secondary text-center">
            Stay signed in
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function Register() {
  const { isAuthenticated } = useAuth();
  const [searchParams] = useSearchParams();
  const invitationToken = searchParams.get('invitation');

  if (isAuthenticated) {
    return invitationToken ? <SignedInNotice token={invitationToken} /> : <Navigate to="/" replace />;
  }
  return <RegisterForm invitationToken={invitationToken} />;
}

function RegisterForm({ invitationToken }: { invitationToken: string | null }) {
  const navigate = useNavigate();
  const { register } = useAuth();
  const [, setSearchParams] = useSearchParams();

  const [form, setForm] = useState({
    email: '',
    password: '',
    confirmPassword: '',
    firstName: '',
    lastName: '',
    parishName: '',
    diocese: '',
    address: '',
    city: '',
    state: '',
    zipCode: '',
    phone: '',
  });
  const [error, setError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const [domainInfo, setDomainInfo] = useState<(DomainCheck & { domain: string }) | null>(null);
  const [invitation, setInvitation] = useState<InvitationInfo | null>(null);
  const [invitationState, setInvitationState] = useState<'none' | 'loading' | 'ok' | 'invalid' | 'error'>(
    invitationToken ? 'loading' : 'none'
  );
  const [invitationError, setInvitationError] = useState<unknown>(null);
  const [invitationAttempt, setInvitationAttempt] = useState(0);

  // Load the invitation behind ?invitation=<token>
  useEffect(() => {
    if (!invitationToken) {
      setInvitation(null);
      setInvitationState('none');
      return;
    }
    let cancelled = false;
    setInvitationState('loading');
    api
      .getInvitation(invitationToken)
      .then((data: InvitationInfo) => {
        if (cancelled) return;
        const info: InvitationInfo = { ...data, kind: data.kind === 'staff' ? 'staff' : 'parish' };
        setInvitation(info);
        setInvitationState('ok');
        setForm((prev) => ({
          ...prev,
          email: info.invitedEmail || prev.email,
          parishName: info.kind === 'parish' ? info.invitedParishName || prev.parishName : prev.parishName,
          city: info.kind === 'parish' ? info.invitedParishCity || prev.city : prev.city,
        }));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setInvitation(null);
        setInvitationError(err);
        setInvitationState(err instanceof ApiError && (err.status === 404 || err.status === 410 || err.status === 400) ? 'invalid' : 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [invitationToken, invitationAttempt]);

  const isStaffInvite = invitation?.kind === 'staff';
  // The server only accepts an invitation from the address it was sent to
  const emailLocked = invitationState === 'ok' && !!invitation?.invitedEmail;

  // Check the email domain: is this parish already on the app? Is it a free address like gmail.com?
  useEffect(() => {
    if (isStaffInvite) {
      setDomainInfo(null);
      return;
    }
    const domain = form.email.split('@')[1]?.trim().toLowerCase();
    if (!domain || !domain.includes('.') || domain.endsWith('.')) {
      setDomainInfo(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api
        .checkDomain(domain)
        .then((data: DomainCheck) => {
          if (!cancelled) setDomainInfo({ ...data, domain });
        })
        .catch(() => {
          if (!cancelled) setDomainInfo(null);
        });
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [form.email, isStaffInvite]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const parishAlreadyUsesApp = !isStaffInvite && !!domainInfo?.claimed;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (form.password.length < MIN_PASSWORD) {
      setError(`Your password must be at least ${MIN_PASSWORD} characters long.`);
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('The two passwords do not match. Please type the same password in both boxes.');
      return;
    }
    if (parishAlreadyUsesApp) {
      setError(`${domainInfo?.parishName || 'Your parish'} is already using this app. Ask your parish administrator for an invitation link.`);
      return;
    }
    if (!isStaffInvite && !form.parishName.trim()) {
      setError('Please enter the name of your parish.');
      return;
    }

    setSubmitting(true);
    try {
      const base = {
        email: form.email.trim(),
        password: form.password,
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        invitationToken: invitationState === 'ok' && invitationToken ? invitationToken : undefined,
      };
      await register(
        isStaffInvite
          ? base
          : {
              ...base,
              parishName: form.parishName.trim(),
              diocese: form.diocese.trim() || undefined,
              address: form.address.trim() || undefined,
              city: form.city.trim() || undefined,
              state: form.state.trim() || undefined,
              zipCode: form.zipCode.trim() || undefined,
              phone: form.phone.trim() || undefined,
            }
      );
      navigate('/', { replace: true });
    } catch (err) {
      setError(err);
      setSubmitting(false);
    }
  };

  if (invitationState === 'loading') {
    return (
      <div className="min-h-screen bg-gray-100">
        <LoadingState label="Checking your invitation..." />
      </div>
    );
  }

  const heading = isStaffInvite ? `Join ${invitation?.invitingParishName || 'your parish'}` : 'Register your parish';

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-100 px-4 py-8">
      <div className="w-full max-w-lg">
        <div className="mb-6 text-center">
          <Logo />
          <h1 className="text-2xl font-bold text-church-navy">{heading}</h1>
          {isStaffInvite && invitation && (
            <p className="mt-2 text-gray-700">
              You are joining <strong>{invitation.invitingParishName}</strong> as {roleName(invitation.role)}.
            </p>
          )}
          {invitation?.kind === 'parish' && (
            <p className="mt-2 text-gray-700">
              <strong>{invitation.invitingParishName}</strong> invited your parish to exchange sacramental records through this app.
            </p>
          )}
          {!invitation && invitationState === 'none' && (
            <p className="mt-2 text-gray-600">The first person to register a parish becomes its administrator and can invite coworkers.</p>
          )}
        </div>

        {(invitationState === 'invalid' || invitationState === 'error') && (
          <div className="mb-4">
            {invitationState === 'invalid' ? (
              <WarningAlert>
                <p className="font-medium">This invitation link is not valid any more.</p>
                <p className="mt-1">
                  It may have expired, been withdrawn, or been used already. Ask the person who invited you for a new link. If you
                  are registering a brand new parish, you can continue below.
                </p>
                <button type="button" className="mt-2 font-medium underline" onClick={() => setSearchParams({}, { replace: true })}>
                  Continue without the invitation
                </button>
              </WarningAlert>
            ) : (
              <ErrorAlert error={invitationError} onRetry={() => setInvitationAttempt((n) => n + 1)} />
            )}
          </div>
        )}

        <div className="rounded-lg bg-white p-6 shadow-md sm:p-8">
          {invitation?.kind === 'parish' && invitation.message && (
            <blockquote className="mb-4 border-l-4 border-church-gold bg-gray-50 p-3 text-sm italic text-gray-700">{invitation.message}</blockquote>
          )}
          <ErrorAlert error={error} className="mb-4" />

          <form onSubmit={handleSubmit} className="space-y-6">
            <fieldset className="space-y-4">
              <legend className="mb-1 text-sm font-semibold uppercase tracking-wide text-gray-900">Your account</legend>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field id="reg-firstName" label="First name" required>
                  <input id="reg-firstName" type="text" name="firstName" required autoComplete="given-name" value={form.firstName} onChange={handleChange} className="input" />
                </Field>
                <Field id="reg-lastName" label="Last name" required>
                  <input id="reg-lastName" type="text" name="lastName" required autoComplete="family-name" value={form.lastName} onChange={handleChange} className="input" />
                </Field>
              </div>

              <div>
                <Field
                  id="reg-email"
                  label="Email address"
                  required
                  hint={emailLocked ? 'This is the address the invitation was sent to. It cannot be changed here.' : undefined}
                >
                  <input
                    id="reg-email"
                    type="email"
                    name="email"
                    required
                    autoComplete="email"
                    value={form.email}
                    onChange={handleChange}
                    readOnly={emailLocked}
                    aria-readonly={emailLocked}
                    className={`input ${emailLocked ? 'cursor-not-allowed bg-gray-100 text-gray-700' : ''}`}
                    placeholder="you@your-parish.org"
                  />
                </Field>
                {invitation?.kind === 'parish' && emailLocked && (
                  <p className="mt-1 text-xs text-gray-500">
                    Want to use a different email address?{' '}
                    <button type="button" className="underline" onClick={() => setSearchParams({}, { replace: true })}>
                      Register without the invitation
                    </button>
                  </p>
                )}
                <div aria-live="polite">
                  {parishAlreadyUsesApp && (
                    <div className="mt-2 rounded-md border border-yellow-300 bg-yellow-50 p-3 text-sm text-yellow-900" role="status">
                      <p>
                        <strong>{domainInfo?.parishName || 'Your parish'}</strong> is already using this app. Ask your parish administrator
                        for an invitation link.
                      </p>
                      <p className="mt-1">
                        Already have an account?{' '}
                        <Link to="/login" className="font-medium underline">
                          Sign in
                        </Link>
                      </p>
                    </div>
                  )}
                  {!isStaffInvite && domainInfo?.publicDomain && (
                    <p className="mt-2 rounded-md bg-blue-50 p-3 text-sm text-blue-900">
                      A free email address (like {domainInfo.domain}) is fine to use, but it will not identify your parish. Other parishes will know
                      you by the parish name you enter below, and coworkers will join with an invitation link from you.
                    </p>
                  )}
                  {!isStaffInvite && domainInfo && !domainInfo.claimed && !domainInfo.publicDomain && (
                    <p className="mt-2 text-sm text-gray-600">
                      Nobody from @{domainInfo.domain} has registered yet. You will register a new parish and become its administrator.
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field id="reg-password" label="Password" required hint={`At least ${MIN_PASSWORD} characters. A short phrase you will remember works well.`}>
                  <input
                    id="reg-password"
                    type="password"
                    name="password"
                    required
                   
                    autoComplete="new-password"
                    value={form.password}
                    onChange={handleChange}
                    className="input"
                  />
                </Field>
                <Field id="reg-confirmPassword" label="Type the password again" required>
                  <input
                    id="reg-confirmPassword"
                    type="password"
                    name="confirmPassword"
                    required
                    autoComplete="new-password"
                    value={form.confirmPassword}
                    onChange={handleChange}
                    className="input"
                  />
                </Field>
              </div>
            </fieldset>

            {!isStaffInvite && !parishAlreadyUsesApp && (
              <div className="border-t pt-5">
              <fieldset className="space-y-4">
                <legend className="mb-1 text-sm font-semibold uppercase tracking-wide text-gray-900">Your parish</legend>
                <Field id="reg-parishName" label="Parish name" required>
                  <input
                    id="reg-parishName"
                    type="text"
                    name="parishName"
                    required
                    value={form.parishName}
                    onChange={handleChange}
                    className="input"
                    placeholder="St. Example Catholic Church"
                  />
                </Field>
                <Field id="reg-diocese" label="Diocese">
                  <input id="reg-diocese" type="text" name="diocese" value={form.diocese} onChange={handleChange} className="input" placeholder="Diocese of Example" />
                </Field>
                <Field id="reg-address" label="Street address">
                  <input id="reg-address" type="text" name="address" autoComplete="street-address" value={form.address} onChange={handleChange} className="input" />
                </Field>
                <div className="grid grid-cols-6 gap-4">
                  <div className="col-span-6 sm:col-span-3">
                    <Field id="reg-city" label="City">
                      <input id="reg-city" type="text" name="city" value={form.city} onChange={handleChange} className="input" />
                    </Field>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <Field id="reg-state" label="State">
                      <input id="reg-state" type="text" name="state" value={form.state} onChange={handleChange} className="input" maxLength={2} />
                    </Field>
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <Field id="reg-zipCode" label="ZIP code">
                      <input id="reg-zipCode" type="text" name="zipCode" inputMode="numeric" value={form.zipCode} onChange={handleChange} className="input" />
                    </Field>
                  </div>
                </div>
                <Field id="reg-phone" label="Parish phone">
                  <input id="reg-phone" type="tel" name="phone" value={form.phone} onChange={handleChange} className="input" />
                </Field>
              </fieldset>
              </div>
            )}

            <button type="submit" disabled={submitting || parishAlreadyUsesApp} className="btn btn-primary w-full py-2.5 disabled:cursor-not-allowed disabled:opacity-50">
              {submitting ? 'Creating your account...' : isStaffInvite ? 'Create my account' : 'Register parish'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-gray-600">
            Already have an account?{' '}
            <Link to="/login" className="font-medium text-church-navy hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
