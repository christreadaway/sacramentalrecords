import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../utils/api';
import type { Person, MinisterType } from '../types';

export default function PersonForm() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const isEditing = !!id;

  const [loading, setLoading] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [baptismType, setBaptismType] = useState<'catholic' | 'other' | 'none'>('none');

  const [form, setForm] = useState({
    firstName: '',
    middleName: '',
    lastName: '',
    maidenName: '',
    dateOfBirth: '',
    placeOfBirth: '',
    fatherName: '',
    motherMaidenName: '',
    currentAddress: '',
    city: '',
    state: '',
    zipCode: '',
    phone: '',
    email: '',
    baptismDate: '',
    baptismPlace: '',
    baptismChurch: '',
    baptismChurchCity: '',
    baptismMinister: '',
    baptismMinisterType: '' as MinisterType | '',
    baptismSponsors: '',
    otherDenomination: '',
    otherDenominationChurch: '',
    otherDenominationDate: '',
    professionOfFaithDate: '',
    isBaptizedHere: false,
    notes: '',
  });

  useEffect(() => {
    if (isEditing) {
      api.getPerson(id)
        .then((response: { person: Person }) => {
          const p = response.person;
          setForm({
            firstName: p.firstName,
            middleName: p.middleName || '',
            lastName: p.lastName,
            maidenName: p.maidenName || '',
            dateOfBirth: p.dateOfBirth,
            placeOfBirth: p.placeOfBirth,
            fatherName: p.fatherName,
            motherMaidenName: p.motherMaidenName,
            currentAddress: p.currentAddress || '',
            city: p.city || '',
            state: p.state || '',
            zipCode: p.zipCode || '',
            phone: p.phone || '',
            email: p.email || '',
            baptismDate: p.baptismDate || '',
            baptismPlace: p.baptismPlace || '',
            baptismChurch: p.baptismChurch || '',
            baptismChurchCity: p.baptismChurchCity || '',
            baptismMinister: p.baptismMinister || '',
            baptismMinisterType: p.baptismMinisterType || '',
            baptismSponsors: p.baptismSponsors || '',
            otherDenomination: p.otherDenomination || '',
            otherDenominationChurch: p.otherDenominationChurch || '',
            otherDenominationDate: p.otherDenominationDate || '',
            professionOfFaithDate: p.professionOfFaithDate || '',
            isBaptizedHere: p.isBaptizedHere,
            notes: p.notes || '',
          });

          if (p.otherDenomination) {
            setBaptismType('other');
          } else if (p.baptismDate) {
            setBaptismType('catholic');
          }

          setLoading(false);
        })
        .catch((err) => {
          setError(err.message);
          setLoading(false);
        });
    }
  }, [id, isEditing]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    setForm(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? (e.target as HTMLInputElement).checked : value,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    try {
      const data = {
        ...form,
        baptismMinisterType: form.baptismMinisterType || undefined,
      };

      if (isEditing) {
        await api.updatePerson(id, data);
        navigate(`/persons/${id}`);
      } else {
        const result = await api.createPerson(data) as Person;
        navigate(`/persons/${result.id}`);
      }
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
    <div className="max-w-3xl mx-auto">
      <div className="mb-6">
        <button onClick={() => navigate(-1)} className="text-church-navy hover:underline text-sm mb-2">
          &larr; Back
        </button>
        <h1 className="text-2xl font-bold text-gray-900">
          {isEditing ? 'Edit Person' : 'Add New Person'}
        </h1>
      </div>

      {error && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-md">
          <p className="text-red-700">{error}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Personal Information */}
        <div className="card">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Personal Information</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="firstName" className="label">First Name *</label>
              <input type="text" id="firstName" name="firstName" value={form.firstName} onChange={handleChange} required className="input" />
            </div>
            <div>
              <label htmlFor="middleName" className="label">Middle Name</label>
              <input type="text" id="middleName" name="middleName" value={form.middleName} onChange={handleChange} className="input" />
            </div>
            <div>
              <label htmlFor="lastName" className="label">Last Name *</label>
              <input type="text" id="lastName" name="lastName" value={form.lastName} onChange={handleChange} required className="input" />
            </div>
            <div>
              <label htmlFor="maidenName" className="label">Maiden Name</label>
              <input type="text" id="maidenName" name="maidenName" value={form.maidenName} onChange={handleChange} className="input" />
            </div>
            <div>
              <label htmlFor="dateOfBirth" className="label">Date of Birth *</label>
              <input type="date" id="dateOfBirth" name="dateOfBirth" value={form.dateOfBirth} onChange={handleChange} required className="input" />
            </div>
            <div>
              <label htmlFor="placeOfBirth" className="label">Place of Birth *</label>
              <input type="text" id="placeOfBirth" name="placeOfBirth" value={form.placeOfBirth} onChange={handleChange} required className="input" />
            </div>
            <div>
              <label htmlFor="fatherName" className="label">Father's Full Name *</label>
              <input type="text" id="fatherName" name="fatherName" value={form.fatherName} onChange={handleChange} required className="input" />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="motherMaidenName" className="label">Mother's Full Maiden Name *</label>
              <input type="text" id="motherMaidenName" name="motherMaidenName" value={form.motherMaidenName} onChange={handleChange} required className="input" />
            </div>
          </div>
        </div>

        {/* Contact Information */}
        <div className="card">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Contact Information</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label htmlFor="currentAddress" className="label">Street Address</label>
              <input type="text" id="currentAddress" name="currentAddress" value={form.currentAddress} onChange={handleChange} className="input" />
            </div>
            <div>
              <label htmlFor="city" className="label">City</label>
              <input type="text" id="city" name="city" value={form.city} onChange={handleChange} className="input" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="state" className="label">State</label>
                <input type="text" id="state" name="state" value={form.state} onChange={handleChange} className="input" />
              </div>
              <div>
                <label htmlFor="zipCode" className="label">ZIP Code</label>
                <input type="text" id="zipCode" name="zipCode" value={form.zipCode} onChange={handleChange} className="input" />
              </div>
            </div>
            <div>
              <label htmlFor="phone" className="label">Phone</label>
              <input type="tel" id="phone" name="phone" value={form.phone} onChange={handleChange} className="input" />
            </div>
            <div>
              <label htmlFor="email" className="label">Email</label>
              <input type="email" id="email" name="email" value={form.email} onChange={handleChange} className="input" />
            </div>
          </div>
        </div>

        {/* Baptism Information */}
        <div className="card">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Baptism Information</h2>

          <div className="mb-4">
            <label className="label">Baptism Type</label>
            <div className="flex gap-4">
              <label className="flex items-center">
                <input type="radio" checked={baptismType === 'catholic'} onChange={() => setBaptismType('catholic')} className="mr-2" />
                Catholic Baptism
              </label>
              <label className="flex items-center">
                <input type="radio" checked={baptismType === 'other'} onChange={() => setBaptismType('other')} className="mr-2" />
                Other Denomination
              </label>
              <label className="flex items-center">
                <input type="radio" checked={baptismType === 'none'} onChange={() => setBaptismType('none')} className="mr-2" />
                Not Yet Recorded
              </label>
            </div>
          </div>

          {baptismType === 'catholic' && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="baptismDate" className="label">Date of Baptism</label>
                  <input type="date" id="baptismDate" name="baptismDate" value={form.baptismDate} onChange={handleChange} className="input" />
                </div>
                <div>
                  <label htmlFor="baptismChurch" className="label">Church</label>
                  <input type="text" id="baptismChurch" name="baptismChurch" value={form.baptismChurch} onChange={handleChange} className="input" />
                </div>
                <div>
                  <label htmlFor="baptismChurchCity" className="label">Church City</label>
                  <input type="text" id="baptismChurchCity" name="baptismChurchCity" value={form.baptismChurchCity} onChange={handleChange} className="input" />
                </div>
                <div>
                  <label htmlFor="baptismMinister" className="label">Minister</label>
                  <input type="text" id="baptismMinister" name="baptismMinister" value={form.baptismMinister} onChange={handleChange} className="input" />
                </div>
                <div>
                  <label htmlFor="baptismMinisterType" className="label">Minister Type</label>
                  <select id="baptismMinisterType" name="baptismMinisterType" value={form.baptismMinisterType} onChange={handleChange} className="input">
                    <option value="">Select...</option>
                    <option value="priest">Priest</option>
                    <option value="deacon">Deacon</option>
                    <option value="bishop">Bishop</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="baptismSponsors" className="label">Godparents/Sponsors</label>
                  <input type="text" id="baptismSponsors" name="baptismSponsors" value={form.baptismSponsors} onChange={handleChange} className="input" />
                </div>
              </div>
              <div className="mt-4">
                <label className="flex items-center">
                  <input type="checkbox" name="isBaptizedHere" checked={form.isBaptizedHere} onChange={handleChange} className="mr-2" />
                  <span className="text-sm">This person was baptized at our parish (we maintain their baptismal record)</span>
                </label>
              </div>
            </>
          )}

          {baptismType === 'other' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="otherDenomination" className="label">Original Denomination</label>
                <input type="text" id="otherDenomination" name="otherDenomination" value={form.otherDenomination} onChange={handleChange} className="input" placeholder="e.g., Presbyterian, Baptist, Lutheran" />
              </div>
              <div>
                <label htmlFor="otherDenominationChurch" className="label">Original Church</label>
                <input type="text" id="otherDenominationChurch" name="otherDenominationChurch" value={form.otherDenominationChurch} onChange={handleChange} className="input" />
              </div>
              <div>
                <label htmlFor="otherDenominationDate" className="label">Original Baptism Date</label>
                <input type="date" id="otherDenominationDate" name="otherDenominationDate" value={form.otherDenominationDate} onChange={handleChange} className="input" />
              </div>
              <div>
                <label htmlFor="professionOfFaithDate" className="label">Profession of Faith Date</label>
                <input type="date" id="professionOfFaithDate" name="professionOfFaithDate" value={form.professionOfFaithDate} onChange={handleChange} className="input" />
              </div>
            </div>
          )}
        </div>

        {/* Notes */}
        <div className="card">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Notes</h2>
          <textarea
            id="notes"
            name="notes"
            value={form.notes}
            onChange={handleChange}
            rows={4}
            className="input"
            placeholder="Any additional notes..."
          />
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-4">
          <button type="button" onClick={() => navigate(-1)} className="btn btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="btn btn-primary">
            {saving ? 'Saving...' : (isEditing ? 'Save Changes' : 'Create Person')}
          </button>
        </div>
      </form>
    </div>
  );
}
