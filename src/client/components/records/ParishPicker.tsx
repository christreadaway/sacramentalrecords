// Choose the parish where someone was baptized (when it is not our parish).
//
// Picking a parish from the directory links it (baptismParishId). That link is what lets
// a confirmation, marriage, or death notice reach the parish that keeps the baptismal
// record. A church that is not in the directory can be typed in by name, and optionally
// added to the directory so it can be linked.
import { useEffect, useRef, useState } from 'react';
import api, { request } from '../../utils/api';
import { ErrorAlert, Field } from '../ui';
import type { ParishListing } from '../../types/records';

export interface BaptismParishValue {
  baptismParishId: string;
  baptismChurch: string;
  baptismChurchCity: string;
}

interface ParishPickerProps {
  value: BaptismParishValue;
  onChange: (patch: Partial<BaptismParishValue>) => void;
  /** Our own parish is left out of the results: "baptized here" is chosen separately. */
  ourParishId?: string;
}

function place(p: ParishListing): string {
  return [p.city, p.state].filter(Boolean).join(', ');
}

export default function ParishPicker({ value, onChange, ourParishId }: ParishPickerProps) {
  const [linked, setLinked] = useState<ParishListing | null>(null);
  const [linkedError, setLinkedError] = useState(false);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ParishListing[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<unknown>(null);
  const requestNumber = useRef(0);

  const [adding, setAdding] = useState(false);
  const [newState, setNewState] = useState('');
  const [newDiocese, setNewDiocese] = useState('');
  const [addError, setAddError] = useState<unknown>(null);
  const [addSaving, setAddSaving] = useState(false);

  // Load the linked parish so we can say whether it is on the platform
  useEffect(() => {
    if (!value.baptismParishId) {
      setLinked(null);
      setLinkedError(false);
      return;
    }
    if (linked && linked.id === value.baptismParishId) return;
    let cancelled = false;
    request<ParishListing>('GET', `/parishes/${value.baptismParishId}`)
      .then((p) => {
        if (!cancelled) setLinked(p);
      })
      .catch(() => {
        if (!cancelled) setLinkedError(true);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.baptismParishId]);

  const trimmed = query.trim();
  useEffect(() => {
    if (trimmed.length < 2) {
      requestNumber.current += 1;
      setResults(null);
      setSearching(false);
      setSearchError(null);
      return;
    }
    const n = ++requestNumber.current;
    setSearching(true);
    const timer = setTimeout(() => {
      api
        .getParishes(trimmed)
        .then((list: ParishListing[]) => {
          if (n !== requestNumber.current) return;
          setResults((list || []).filter((p) => p.id !== ourParishId));
          setSearchError(null);
        })
        .catch((err) => {
          if (n !== requestNumber.current) return;
          setSearchError(err);
          setResults(null);
        })
        .finally(() => {
          if (n === requestNumber.current) setSearching(false);
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [trimmed, ourParishId]);

  const choose = (p: ParishListing) => {
    setLinked(p);
    setLinkedError(false);
    setQuery('');
    setResults(null);
    setAdding(false);
    onChange({ baptismParishId: p.id, baptismChurch: p.name, baptismChurchCity: p.city || '' });
  };

  const addToDirectory = async () => {
    setAddError(null);
    if (!value.baptismChurch.trim() || !value.baptismChurchCity.trim() || !newState.trim()) {
      setAddError('To add a church to the directory, fill in its name, city, and state.');
      return;
    }
    setAddSaving(true);
    try {
      const created: ParishListing = await api.createParish({
        name: value.baptismChurch.trim(),
        city: value.baptismChurchCity.trim(),
        state: newState.trim(),
        diocese: newDiocese.trim() || undefined,
      });
      choose(created);
    } catch (err) {
      setAddError(err);
    } finally {
      setAddSaving(false);
    }
  };

  if (value.baptismParishId) {
    const name = linked?.name || value.baptismChurch || 'Linked parish';
    const where = linked ? place(linked) : value.baptismChurchCity;
    return (
      <div className="rounded-md border border-green-200 bg-green-50 p-4">
        <p className="text-sm text-gray-600">Parish of baptism (from the directory)</p>
        <p className="mt-1 font-medium text-gray-900">
          {name}
          {where && <span className="font-normal text-gray-700">, {where}</span>}
        </p>
        {linked?.diocese && <p className="text-sm text-gray-600">{linked.diocese}</p>}
        {linked && (
          <p className="mt-2 text-sm text-gray-700">
            {linked.isOnPlatform
              ? 'This parish uses Sacramental Records, so notices about this person reach them directly.'
              : 'This parish is in the directory but does not use Sacramental Records yet. Notices to it are printed as letters to mail.'}
          </p>
        )}
        {linkedError && !linked && (
          <p className="mt-2 text-sm text-gray-700">The directory listing could not be loaded right now, but the link is saved.</p>
        )}
        <button
          type="button"
          className="mt-3 text-sm font-medium text-church-navy underline"
          onClick={() => {
            setLinked(null);
            onChange({ baptismParishId: '' });
          }}
        >
          Choose a different parish
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="baptism-parish-search" className="label">
          Find the parish in the directory
        </label>
        <input
          id="baptism-parish-search"
          type="search"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault();
          }}
          placeholder="Type part of the parish name or city"
          aria-describedby="baptism-parish-search-hint baptism-parish-search-status"
          className="input"
        />
        <p id="baptism-parish-search-hint" className="mt-1 text-xs text-gray-500">
          Linking the parish lets confirmation, marriage, and death notices reach the parish that keeps the baptismal record.
        </p>
        <div id="baptism-parish-search-status" aria-live="polite" className="mt-2 text-sm">
          {trimmed.length >= 2 && searching && <p className="text-gray-500">Searching the directory...</p>}
          {trimmed.length >= 2 && !searching && results && results.length === 0 && (
            <p className="text-gray-700">No parish in the directory matches "{trimmed}". Type the church name and city below instead.</p>
          )}
        </div>
        {!!searchError && <ErrorAlert error={searchError} className="mt-2" />}
        {results && results.length > 0 && (
          <ul className="mt-2 max-h-72 divide-y divide-gray-200 overflow-auto rounded-md border border-gray-300" aria-label="Parishes in the directory">
            {results.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => choose(p)}
                  className="block w-full px-4 py-3 text-left hover:bg-blue-50 focus:bg-blue-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-church-navy"
                >
                  <span className="block font-medium text-gray-900">{p.name}</span>
                  <span className="block text-sm text-gray-600">
                    {place(p) || 'Location not listed'}
                    {p.diocese && ` · ${p.diocese}`}
                    {p.isOnPlatform && ' · Uses Sacramental Records'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-md border border-gray-200 p-4">
        <p className="text-sm text-gray-700">Not in the directory? Type the church where the baptism took place.</p>
        <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field id="baptismChurch" label="Church of baptism">
            <input
              id="baptismChurch"
              type="text"
              value={value.baptismChurch}
              onChange={(e) => onChange({ baptismChurch: e.target.value })}
              className="input"
            />
          </Field>
          <Field id="baptismChurchCity" label="City of that church">
            <input
              id="baptismChurchCity"
              type="text"
              value={value.baptismChurchCity}
              onChange={(e) => onChange({ baptismChurchCity: e.target.value })}
              className="input"
            />
          </Field>
        </div>

        {value.baptismChurch.trim() && !adding && (
          <button type="button" className="mt-3 text-sm font-medium text-church-navy underline" onClick={() => setAdding(true)}>
            Add this church to the parish directory
          </button>
        )}

        {adding && (
          <div className="mt-4 space-y-3 rounded-md bg-gray-50 p-4">
            <p className="text-sm text-gray-700">
              Adding "{value.baptismChurch.trim()}" to the directory links it to this person, and lets other records use it too.
            </p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field id="newParishState" label="State" required>
                <input id="newParishState" type="text" value={newState} onChange={(e) => setNewState(e.target.value)} className="input" />
              </Field>
              <Field id="newParishDiocese" label="Diocese (if known)">
                <input id="newParishDiocese" type="text" value={newDiocese} onChange={(e) => setNewDiocese(e.target.value)} className="input" />
              </Field>
            </div>
            <ErrorAlert error={addError} />
            <div className="flex flex-wrap gap-3">
              <button type="button" className="btn btn-primary" onClick={addToDirectory} disabled={addSaving}>
                {addSaving ? 'Adding...' : 'Add to directory and link'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setAdding(false);
                  setAddError(null);
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
