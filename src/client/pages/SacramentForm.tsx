import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../utils/api';
import type { Person, SacramentType, MinisterType, MarriageType, QuickSearchResult } from '../types';
import { SACRAMENT_LABELS, MINISTER_LABELS } from '../types';

interface SacramentFormProps {
  batch?: boolean;
}

export default function SacramentForm({ batch = false }: SacramentFormProps) {
  const { personId } = useParams<{ personId: string }>();
  const navigate = useNavigate();

  const [person, setPerson] = useState<Person | null>(null);
  const [loading, setLoading] = useState(!!personId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Person search (if no personId)
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<QuickSearchResult[]>([]);
  const [showResults, setShowResults] = useState(false);

  // Sacrament form
  const [sacramentType, setSacramentType] = useState<SacramentType>('baptism');
  const [form, setForm] = useState({
    date: '',
    church: '',
    churchCity: '',
    minister: '',
    ministerType: 'priest' as MinisterType,
    // Details
    sponsors: '',
    sponsor: '',
    confirmationName: '',
    residence: '',
    spouseName: '',
    marriageType: 'standard' as MarriageType,
    witnesses: '',
    dispensationDetails: '',
    includedMass: true,
    deathDate: '',
    burialDate: '',
    burialPlace: '',
    remarks: '',
  });

  // Batch mode (RCIA)
  const [batchEvents, setBatchEvents] = useState({
    professionOfFaith: false,
    baptism: false,
    firstCommunion: true,
    confirmation: true,
  });

  useEffect(() => {
    if (personId) {
      api.getPerson(personId)
        .then((response: { person: Person }) => {
          setPerson(response.person);
          setLoading(false);
        })
        .catch((err) => {
          setError(err.message);
          setLoading(false);
        });
    }
  }, [personId]);

  useEffect(() => {
    if (searchQuery.length >= 2) {
      api.quickSearch(searchQuery)
        .then((results: QuickSearchResult[]) => {
          setSearchResults(results);
          setShowResults(true);
        })
        .catch(console.error);
    } else {
      setSearchResults([]);
      setShowResults(false);
    }
  }, [searchQuery]);

  const handleSelectPerson = (result: QuickSearchResult) => {
    setSearchQuery('');
    setShowResults(false);
    api.getPerson(result.id)
      .then((response: { person: Person }) => {
        setPerson(response.person);
      })
      .catch(console.error);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    setForm(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? (e.target as HTMLInputElement).checked : value,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!person) return;

    setSaving(true);
    setError(null);

    try {
      if (batch) {
        // Create multiple events for RCIA
        const events: any[] = [];
        const commonData = {
          date: form.date,
          church: form.church,
          churchCity: form.churchCity,
          minister: form.minister,
          ministerType: form.ministerType,
        };

        if (batchEvents.professionOfFaith) {
          events.push({
            ...commonData,
            sacramentType: 'profession_of_faith',
            details: {},
          });
        }

        if (batchEvents.baptism) {
          events.push({
            ...commonData,
            sacramentType: 'baptism',
            details: { sponsors: form.sponsors },
          });
        }

        if (batchEvents.firstCommunion) {
          events.push({
            ...commonData,
            sacramentType: 'first_communion',
            details: { residence: form.residence },
          });
        }

        if (batchEvents.confirmation) {
          events.push({
            ...commonData,
            sacramentType: 'confirmation',
            ministerType: 'bishop',
            details: {
              confirmationName: form.confirmationName,
              sponsor: form.sponsor,
              bishopName: form.minister,
            },
          });
        }

        await api.createBatchSacraments(person.id, events);
      } else {
        // Create single event
        const details: any = {};

        switch (sacramentType) {
          case 'baptism':
            details.sponsors = form.sponsors;
            break;
          case 'first_communion':
            details.residence = form.residence;
            break;
          case 'confirmation':
            details.confirmationName = form.confirmationName;
            details.sponsor = form.sponsor;
            details.bishopName = form.ministerType === 'bishop' ? form.minister : undefined;
            break;
          case 'marriage':
            details.spouseName = form.spouseName;
            details.marriageType = form.marriageType;
            details.witnesses = form.witnesses;
            details.dispensationDetails = form.dispensationDetails;
            details.includedMass = form.includedMass;
            break;
          case 'death':
            details.deathDate = form.deathDate;
            details.burialDate = form.burialDate;
            details.burialPlace = form.burialPlace;
            break;
        }

        await api.createSacrament({
          personId: person.id,
          sacramentType,
          date: form.date,
          church: form.church,
          churchCity: form.churchCity,
          minister: form.minister,
          ministerType: form.ministerType,
          details,
          remarks: form.remarks,
        });
      }

      navigate(`/persons/${person.id}`);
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
          {batch ? 'RCIA / Easter Vigil Entry' : 'Record Sacrament'}
        </h1>
        {batch && (
          <p className="text-gray-600">Record multiple sacraments for a single person</p>
        )}
      </div>

      {error && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-md">
          <p className="text-red-700">{error}</p>
        </div>
      )}

      {/* Person selection */}
      {!person ? (
        <div className="card mb-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Select Person</h2>
          <div className="relative">
            <input
              type="text"
              placeholder="Search by name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input"
            />
            {showResults && searchResults.length > 0 && (
              <div className="absolute z-10 w-full mt-1 bg-white rounded-md shadow-lg">
                <ul className="max-h-64 overflow-auto py-1">
                  {searchResults.map((result) => (
                    <li
                      key={result.id}
                      onClick={() => handleSelectPerson(result)}
                      className="px-4 py-2 hover:bg-gray-100 cursor-pointer"
                    >
                      <div className="font-medium">{result.name}</div>
                      <div className="text-sm text-gray-500">
                        DOB: {new Date(result.dateOfBirth).toLocaleDateString()}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="card mb-6 bg-blue-50">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-gray-900">
                {person.firstName} {person.middleName || ''} {person.lastName}
              </h2>
              <p className="text-sm text-gray-600">
                DOB: {new Date(person.dateOfBirth).toLocaleDateString()}
                {person.baptismChurch && ` | Baptized: ${person.baptismChurch}`}
              </p>
            </div>
            {!personId && (
              <button
                onClick={() => setPerson(null)}
                className="text-sm text-church-navy hover:underline"
              >
                Change
              </button>
            )}
          </div>
          {!person.isBaptizedHere && person.baptismChurch && (
            <div className="mt-2 p-2 bg-yellow-100 rounded text-sm text-yellow-800">
              Note: This person was baptized elsewhere. A notification will be sent to their baptismal parish.
            </div>
          )}
        </div>
      )}

      {person && (
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Sacrament type selection (non-batch mode) */}
          {!batch && (
            <div className="card">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Sacrament Type</h2>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {(['baptism', 'first_communion', 'confirmation', 'marriage', 'death', 'profession_of_faith'] as SacramentType[]).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setSacramentType(type)}
                    className={`p-3 rounded-lg border-2 text-left transition-colors ${
                      sacramentType === type
                        ? 'border-church-navy bg-blue-50'
                        : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <div className="font-medium">{SACRAMENT_LABELS[type]}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Batch mode checkboxes */}
          {batch && (
            <div className="card">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Sacraments to Record</h2>
              <div className="space-y-3">
                <label className="flex items-center">
                  <input
                    type="checkbox"
                    checked={batchEvents.professionOfFaith}
                    onChange={(e) => setBatchEvents(prev => ({ ...prev, professionOfFaith: e.target.checked }))}
                    className="mr-3"
                  />
                  <span>Profession of Faith (for converts from other denominations)</span>
                </label>
                <label className="flex items-center">
                  <input
                    type="checkbox"
                    checked={batchEvents.baptism}
                    onChange={(e) => setBatchEvents(prev => ({ ...prev, baptism: e.target.checked }))}
                    className="mr-3"
                  />
                  <span>Baptism (for catechumens)</span>
                </label>
                <label className="flex items-center">
                  <input
                    type="checkbox"
                    checked={batchEvents.firstCommunion}
                    onChange={(e) => setBatchEvents(prev => ({ ...prev, firstCommunion: e.target.checked }))}
                    className="mr-3"
                  />
                  <span>First Communion</span>
                </label>
                <label className="flex items-center">
                  <input
                    type="checkbox"
                    checked={batchEvents.confirmation}
                    onChange={(e) => setBatchEvents(prev => ({ ...prev, confirmation: e.target.checked }))}
                    className="mr-3"
                  />
                  <span>Confirmation</span>
                </label>
              </div>
            </div>
          )}

          {/* Common fields */}
          <div className="card">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Event Details</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="date" className="label">Date *</label>
                <input type="date" id="date" name="date" value={form.date} onChange={handleChange} required className="input" />
              </div>
              <div>
                <label htmlFor="church" className="label">Church *</label>
                <input type="text" id="church" name="church" value={form.church} onChange={handleChange} required className="input" />
              </div>
              <div>
                <label htmlFor="churchCity" className="label">City</label>
                <input type="text" id="churchCity" name="churchCity" value={form.churchCity} onChange={handleChange} className="input" />
              </div>
              <div>
                <label htmlFor="minister" className="label">Minister *</label>
                <input type="text" id="minister" name="minister" value={form.minister} onChange={handleChange} required className="input" placeholder="e.g., Fr. John Smith" />
              </div>
              <div>
                <label htmlFor="ministerType" className="label">Minister Type *</label>
                <select id="ministerType" name="ministerType" value={form.ministerType} onChange={handleChange} required className="input">
                  <option value="priest">Priest</option>
                  <option value="deacon">Deacon</option>
                  <option value="bishop">Bishop</option>
                </select>
              </div>
            </div>
          </div>

          {/* Type-specific fields */}
          {(sacramentType === 'baptism' || (batch && batchEvents.baptism)) && (
            <div className="card">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Baptism Details</h2>
              <div>
                <label htmlFor="sponsors" className="label">Godparents/Sponsors</label>
                <input type="text" id="sponsors" name="sponsors" value={form.sponsors} onChange={handleChange} className="input" placeholder="e.g., John and Mary Smith" />
              </div>
            </div>
          )}

          {(sacramentType === 'first_communion' || (batch && batchEvents.firstCommunion)) && (
            <div className="card">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">First Communion Details</h2>
              <div>
                <label htmlFor="residence" className="label">Residence at time of reception</label>
                <input type="text" id="residence" name="residence" value={form.residence} onChange={handleChange} className="input" />
              </div>
            </div>
          )}

          {(sacramentType === 'confirmation' || (batch && batchEvents.confirmation)) && (
            <div className="card">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Confirmation Details</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="confirmationName" className="label">Confirmation Name</label>
                  <input type="text" id="confirmationName" name="confirmationName" value={form.confirmationName} onChange={handleChange} className="input" placeholder="e.g., Theresa" />
                </div>
                <div>
                  <label htmlFor="sponsor" className="label">Sponsor</label>
                  <input type="text" id="sponsor" name="sponsor" value={form.sponsor} onChange={handleChange} className="input" />
                </div>
              </div>
            </div>
          )}

          {sacramentType === 'marriage' && !batch && (
            <div className="card">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Marriage Details</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="spouseName" className="label">Spouse Name *</label>
                  <input type="text" id="spouseName" name="spouseName" value={form.spouseName} onChange={handleChange} required className="input" />
                </div>
                <div>
                  <label htmlFor="marriageType" className="label">Marriage Type</label>
                  <select id="marriageType" name="marriageType" value={form.marriageType} onChange={handleChange} className="input">
                    <option value="standard">Standard (Both Catholic)</option>
                    <option value="with_dispensation">With Dispensation</option>
                    <option value="convalidation">Convalidation</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label htmlFor="witnesses" className="label">Witnesses</label>
                  <input type="text" id="witnesses" name="witnesses" value={form.witnesses} onChange={handleChange} className="input" />
                </div>
                {form.marriageType === 'with_dispensation' && (
                  <div className="md:col-span-2">
                    <label htmlFor="dispensationDetails" className="label">Dispensation Details</label>
                    <input type="text" id="dispensationDetails" name="dispensationDetails" value={form.dispensationDetails} onChange={handleChange} className="input" />
                  </div>
                )}
                <div>
                  <label className="flex items-center">
                    <input type="checkbox" name="includedMass" checked={form.includedMass} onChange={handleChange} className="mr-2" />
                    <span className="text-sm">Included Nuptial Mass</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {sacramentType === 'death' && !batch && (
            <div className="card">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Death Details</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="deathDate" className="label">Date of Death</label>
                  <input type="date" id="deathDate" name="deathDate" value={form.deathDate} onChange={handleChange} className="input" />
                </div>
                <div>
                  <label htmlFor="burialDate" className="label">Date of Burial</label>
                  <input type="date" id="burialDate" name="burialDate" value={form.burialDate} onChange={handleChange} className="input" />
                </div>
                <div className="md:col-span-2">
                  <label htmlFor="burialPlace" className="label">Place of Burial</label>
                  <input type="text" id="burialPlace" name="burialPlace" value={form.burialPlace} onChange={handleChange} className="input" />
                </div>
              </div>
            </div>
          )}

          {/* Remarks */}
          {!batch && (
            <div className="card">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Remarks</h2>
              <textarea
                id="remarks"
                name="remarks"
                value={form.remarks}
                onChange={handleChange}
                rows={3}
                className="input"
                placeholder="Any additional notes..."
              />
            </div>
          )}

          {/* Actions */}
          <div className="flex justify-end gap-4">
            <button type="button" onClick={() => navigate(-1)} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving || !person} className="btn btn-primary">
              {saving ? 'Saving...' : (batch ? 'Record All Sacraments' : 'Record Sacrament')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
