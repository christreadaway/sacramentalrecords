import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../utils/api';
import type { Parish } from '../types';

export default function ParishSetup() {
  const navigate = useNavigate();
  const [existingParish, setExistingParish] = useState<Parish | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const [form, setForm] = useState({
    name: '',
    diocese: '',
    address: '',
    city: '',
    state: '',
    zipCode: '',
    phone: '',
    email: '',
  });

  useEffect(() => {
    api.getOurParish()
      .then((parish: Parish) => {
        setExistingParish(parish);
        setForm({
          name: parish.name,
          diocese: parish.diocese,
          address: parish.address,
          city: parish.city,
          state: parish.state,
          zipCode: parish.zipCode,
          phone: parish.phone || '',
          email: parish.email || '',
        });
        setLoading(false);
      })
      .catch(() => {
        // No parish configured yet
        setLoading(false);
      });
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setForm(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(false);

    try {
      if (existingParish) {
        await api.updateParish(existingParish.id, { ...form, isOnPlatform: true });
      } else {
        await api.setupParish(form);
      }
      setSuccess(true);
      setTimeout(() => navigate('/'), 1500);
    } catch (err: any) {
      setError(err.message);
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-church-navy"></div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">
          {existingParish ? 'Edit Parish Information' : 'Parish Setup'}
        </h1>
        <p className="text-gray-600">
          {existingParish
            ? 'Update your parish information'
            : 'Configure your parish to start using the Sacramental Records Management System'}
        </p>
      </div>

      {error && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-md">
          <p className="text-red-700">{error}</p>
        </div>
      )}

      {success && (
        <div className="mb-6 p-4 bg-green-50 border border-green-200 rounded-md">
          <p className="text-green-700">Parish information saved successfully! Redirecting...</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="card">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Parish Information</h2>

          <div className="space-y-4">
            <div>
              <label htmlFor="name" className="label">Parish Name *</label>
              <input
                type="text"
                id="name"
                name="name"
                value={form.name}
                onChange={handleChange}
                required
                className="input"
                placeholder="e.g., St. Michael the Archangel Catholic Church"
              />
            </div>

            <div>
              <label htmlFor="diocese" className="label">Diocese *</label>
              <input
                type="text"
                id="diocese"
                name="diocese"
                value={form.diocese}
                onChange={handleChange}
                required
                className="input"
                placeholder="e.g., Diocese of Austin"
              />
            </div>

            <div>
              <label htmlFor="address" className="label">Street Address *</label>
              <input
                type="text"
                id="address"
                name="address"
                value={form.address}
                onChange={handleChange}
                required
                className="input"
                placeholder="e.g., 1500 University Ave"
              />
            </div>

            <div className="grid grid-cols-6 gap-4">
              <div className="col-span-3">
                <label htmlFor="city" className="label">City *</label>
                <input
                  type="text"
                  id="city"
                  name="city"
                  value={form.city}
                  onChange={handleChange}
                  required
                  className="input"
                />
              </div>
              <div className="col-span-1">
                <label htmlFor="state" className="label">State *</label>
                <input
                  type="text"
                  id="state"
                  name="state"
                  value={form.state}
                  onChange={handleChange}
                  required
                  className="input"
                  maxLength={2}
                  placeholder="TX"
                />
              </div>
              <div className="col-span-2">
                <label htmlFor="zipCode" className="label">ZIP Code *</label>
                <input
                  type="text"
                  id="zipCode"
                  name="zipCode"
                  value={form.zipCode}
                  onChange={handleChange}
                  required
                  className="input"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="card">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Contact Information</h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="phone" className="label">Phone</label>
              <input
                type="tel"
                id="phone"
                name="phone"
                value={form.phone}
                onChange={handleChange}
                className="input"
                placeholder="(512) 555-0100"
              />
            </div>
            <div>
              <label htmlFor="email" className="label">Email</label>
              <input
                type="email"
                id="email"
                name="email"
                value={form.email}
                onChange={handleChange}
                className="input"
                placeholder="office@parish.org"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-4">
          <button type="button" onClick={() => navigate(-1)} className="btn btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="btn btn-primary">
            {saving ? 'Saving...' : (existingParish ? 'Save Changes' : 'Set Up Parish')}
          </button>
        </div>
      </form>

      {/* Info box */}
      <div className="mt-8 card bg-blue-50">
        <h3 className="font-semibold text-blue-900 mb-2">About Parish Setup</h3>
        <p className="text-sm text-blue-800">
          This information will be used on certificates, notification letters, and other official documents
          generated by the system. Make sure it matches your official parish information.
        </p>
      </div>
    </div>
  );
}
