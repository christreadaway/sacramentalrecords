// Parish details: administrators edit them; everyone else sees them read-only.
import { useCallback, useEffect, useState } from 'react';
import api from '../../utils/api';
import { useAuth } from '../../contexts/AuthContext';
import { ErrorAlert, Field, LoadingState, SuccessAlert } from '../ui';
import type { Parish } from '../../types';

type ParishForm = {
  name: string;
  diocese: string;
  address: string;
  city: string;
  state: string;
  zipCode: string;
  phone: string;
  email: string;
};

const EMPTY: ParishForm = { name: '', diocese: '', address: '', city: '', state: '', zipCode: '', phone: '', email: '' };

function toForm(p: Partial<Parish>): ParishForm {
  return {
    name: p.name || '',
    diocese: p.diocese || '',
    address: p.address || '',
    city: p.city || '',
    state: p.state || '',
    zipCode: p.zipCode || '',
    phone: p.phone || '',
    email: p.email || '',
  };
}

export default function ParishDetailsSection() {
  const { isAdmin, refreshSession } = useAuth();
  const [parish, setParish] = useState<Parish | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [form, setForm] = useState<ParishForm>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    api
      .getOurParish()
      .then((p: Parish) => {
        setParish(p);
        setForm(toForm(p));
      })
      .catch(setLoadError)
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSaved(false);
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setSaved(false);
    if (!form.name.trim()) {
      setSaveError('The parish name cannot be empty.');
      return;
    }
    setSaving(true);
    try {
      const updated: Parish = await api.updateOurParish({
        name: form.name.trim(),
        diocese: form.diocese.trim(),
        address: form.address.trim(),
        city: form.city.trim(),
        state: form.state.trim(),
        zipCode: form.zipCode.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
      });
      setParish(updated);
      setForm(toForm(updated));
      setSaved(true);
      // The header shows the parish name: refresh it (a failure here is harmless)
      refreshSession().catch(() => {});
    } catch (err) {
      setSaveError(err);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Loading parish details..." />;
  if (loadError) return <ErrorAlert error={loadError} onRetry={load} />;
  if (!parish) return null;

  if (!isAdmin) {
    const rows: [string, string | undefined][] = [
      ['Parish name', parish.name],
      ['Diocese', parish.diocese],
      ['Address', [parish.address, [parish.city, parish.state].filter(Boolean).join(', '), parish.zipCode].filter(Boolean).join(' ')],
      ['Phone', parish.phone],
      ['Email', parish.email],
    ];
    return (
      <div>
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-gray-500">{label}</dt>
              <dd className="font-medium text-gray-900">{value || <span className="font-normal text-gray-400">Not recorded</span>}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-sm text-gray-600">Only a parish administrator can change these details.</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="text-sm text-gray-600">
        These details are printed on certificates and on letters to other parishes. Make sure they match your official parish information.
      </p>
      <ErrorAlert error={saveError} />
      {saved && <SuccessAlert>Parish details saved.</SuccessAlert>}
      <Field id="parish-name" label="Parish name" required>
        <input id="parish-name" name="name" type="text" required value={form.name} onChange={handleChange} className="input" />
      </Field>
      <Field id="parish-diocese" label="Diocese">
        <input id="parish-diocese" name="diocese" type="text" value={form.diocese} onChange={handleChange} className="input" placeholder="Diocese of Example" />
      </Field>
      <Field id="parish-address" label="Street address">
        <input id="parish-address" name="address" type="text" value={form.address} onChange={handleChange} className="input" />
      </Field>
      <div className="grid grid-cols-6 gap-4">
        <div className="col-span-6 sm:col-span-3">
          <Field id="parish-city" label="City">
            <input id="parish-city" name="city" type="text" value={form.city} onChange={handleChange} className="input" />
          </Field>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <Field id="parish-state" label="State">
            <input id="parish-state" name="state" type="text" maxLength={2} value={form.state} onChange={handleChange} className="input" />
          </Field>
        </div>
        <div className="col-span-4 sm:col-span-2">
          <Field id="parish-zip" label="ZIP code">
            <input id="parish-zip" name="zipCode" type="text" inputMode="numeric" value={form.zipCode} onChange={handleChange} className="input" />
          </Field>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id="parish-phone" label="Phone">
          <input id="parish-phone" name="phone" type="tel" value={form.phone} onChange={handleChange} className="input" />
        </Field>
        <Field id="parish-email" label="Parish office email">
          <input id="parish-email" name="email" type="email" value={form.email} onChange={handleChange} className="input" />
        </Field>
      </div>
      <div className="flex justify-end">
        <button type="submit" disabled={saving} className="btn btn-primary disabled:opacity-50">
          {saving ? 'Saving...' : 'Save parish details'}
        </button>
      </div>
    </form>
  );
}
