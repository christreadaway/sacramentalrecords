import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import api from '../utils/api';

export default function Register() {
  const navigate = useNavigate();
  const { register } = useAuth();
  const [searchParams] = useSearchParams();
  const invitationToken = searchParams.get('invitation');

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

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [domainInfo, setDomainInfo] = useState<{ claimed: boolean; parishName?: string } | null>(null);
  const [invitationInfo, setInvitationInfo] = useState<any>(null);

  // Load invitation details if token present
  useEffect(() => {
    if (invitationToken) {
      api.getInvitation(invitationToken)
        .then((data: any) => {
          setInvitationInfo(data);
          setForm(prev => ({
            ...prev,
            email: data.invitedEmail || '',
            parishName: data.invitedParishName || '',
          }));
        })
        .catch(() => setError('Invalid or expired invitation link'));
    }
  }, [invitationToken]);

  // Check domain when email changes
  useEffect(() => {
    const domain = form.email.split('@')[1];
    if (domain && domain.includes('.')) {
      const timer = setTimeout(() => {
        api.checkDomain(domain)
          .then((data: any) => setDomainInfo(data))
          .catch(() => setDomainInfo(null));
      }, 500);
      return () => clearTimeout(timer);
    } else {
      setDomainInfo(null);
    }
  }, [form.email]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    if (form.password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }

    if (!domainInfo?.claimed && !form.parishName) {
      setError('Parish name is required for new registrations');
      return;
    }

    setLoading(true);
    try {
      await register({
        email: form.email,
        password: form.password,
        firstName: form.firstName,
        lastName: form.lastName,
        parishName: form.parishName || undefined,
        diocese: form.diocese || undefined,
        address: form.address || undefined,
        city: form.city || undefined,
        state: form.state || undefined,
        zipCode: form.zipCode || undefined,
        phone: form.phone || undefined,
        invitationToken: invitationToken || undefined,
      });
      navigate('/');
    } catch (err: any) {
      setError(err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const isJoiningExisting = domainInfo?.claimed;

  return (
    <div className="min-h-screen bg-gray-100 flex items-center justify-center px-4 py-8">
      <div className="max-w-lg w-full">
        <div className="text-center mb-6">
          <div className="flex justify-center mb-3">
            <svg className="h-12 w-12 text-church-navy" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect width="100" height="100" rx="10" fill="currentColor" fillOpacity="0.1"/>
              <path d="M50 15 L50 85 M30 35 L70 35" stroke="currentColor" strokeWidth="8" strokeLinecap="round"/>
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-church-navy">
            {invitationInfo ? 'Accept Invitation' : 'Register Your Parish'}
          </h1>
          {invitationInfo && (
            <p className="text-gray-500 mt-1">
              Invited by <strong>{invitationInfo.invitingParishName}</strong>
            </p>
          )}
        </div>

        <div className="bg-white rounded-lg shadow-md p-8">
          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-md text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Account info */}
            <div className="border-b pb-4">
              <h3 className="text-sm font-semibold text-gray-900 uppercase tracking-wide mb-3">Your Account</h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">First Name</label>
                  <input type="text" name="firstName" required value={form.firstName} onChange={handleChange}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-church-navy" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Last Name</label>
                  <input type="text" name="lastName" required value={form.lastName} onChange={handleChange}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-church-navy" />
                </div>
              </div>

              <div className="mt-3">
                <label className="block text-sm font-medium text-gray-700 mb-1">Parish Email</label>
                <input type="email" name="email" required value={form.email} onChange={handleChange}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-church-navy"
                  placeholder="secretary@your-parish.org" />
                {domainInfo?.claimed && (
                  <p className="mt-1 text-xs text-green-600">
                    This domain is registered to <strong>{domainInfo.parishName}</strong>. You'll be added to this parish.
                  </p>
                )}
                {domainInfo && !domainInfo.claimed && (
                  <p className="mt-1 text-xs text-blue-600">
                    New domain - you'll register a new parish below.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 mt-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
                  <input type="password" name="password" required value={form.password} onChange={handleChange}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-church-navy" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Confirm Password</label>
                  <input type="password" name="confirmPassword" required value={form.confirmPassword} onChange={handleChange}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-church-navy" />
                </div>
              </div>
            </div>

            {/* Parish info - only shown for new parishes */}
            {!isJoiningExisting && (
              <div>
                <h3 className="text-sm font-semibold text-gray-900 uppercase tracking-wide mb-3">Parish Information</h3>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Parish Name *</label>
                  <input type="text" name="parishName" value={form.parishName} onChange={handleChange}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-church-navy"
                    placeholder="St. Theresa Catholic Church" />
                </div>
                <div className="mt-3">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Diocese</label>
                  <input type="text" name="diocese" value={form.diocese} onChange={handleChange}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-church-navy"
                    placeholder="Diocese of Austin" />
                </div>
                <div className="mt-3">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Address</label>
                  <input type="text" name="address" value={form.address} onChange={handleChange}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-church-navy" />
                </div>
                <div className="grid grid-cols-3 gap-3 mt-3">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">City</label>
                    <input type="text" name="city" value={form.city} onChange={handleChange}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-church-navy" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">State</label>
                    <input type="text" name="state" value={form.state} onChange={handleChange}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-church-navy" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">ZIP</label>
                    <input type="text" name="zipCode" value={form.zipCode} onChange={handleChange}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-church-navy" />
                  </div>
                </div>
                <div className="mt-3">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
                  <input type="text" name="phone" value={form.phone} onChange={handleChange}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-church-navy" />
                </div>
              </div>
            )}

            <button type="submit" disabled={loading}
              className="w-full bg-church-navy text-white py-2.5 px-4 rounded-md font-medium hover:bg-blue-800 disabled:opacity-50">
              {loading ? 'Creating account...' : isJoiningExisting ? 'Join Parish' : 'Register Parish'}
            </button>
          </form>

          <div className="mt-6 text-center">
            <p className="text-sm text-gray-600">
              Already have an account?{' '}
              <Link to="/login" className="text-church-navy font-medium hover:underline">Sign in</Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
