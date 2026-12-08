// Find one of OUR parish's people by name (quick search) and pick them.
// Used to link an incoming notice to the baptismal record it belongs to.
import { useEffect, useId, useRef, useState } from 'react';
import api from '../../utils/api';
import { formatDate } from '../../utils/dates';
import type { QuickSearchResult } from '../../types';

export default function PersonPicker({
  label,
  hint,
  initialQuery = '',
  selected,
  onSelect,
}: {
  label: string;
  hint?: string;
  initialQuery?: string;
  selected: QuickSearchResult | null;
  onSelect: (person: QuickSearchResult | null) => void;
}) {
  const inputId = useId();
  const listId = useId();
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<QuickSearchResult[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const seq = useRef(0);
  const trimmed = query.trim();

  useEffect(() => {
    if (selected) return;
    if (trimmed.length < 2) {
      setResults([]);
      setStatus('idle');
      return;
    }
    const mine = ++seq.current;
    setStatus('loading');
    const timer = window.setTimeout(() => {
      api
        .quickSearch(trimmed)
        .then((data: QuickSearchResult[]) => {
          if (mine !== seq.current) return;
          setResults(Array.isArray(data) ? data : []);
          setStatus('done');
        })
        .catch(() => {
          if (mine !== seq.current) return;
          setResults([]);
          setStatus('error');
        });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [trimmed, selected]);

  if (selected) {
    return (
      <div>
        <p className="label">{label}</p>
        <div className="flex flex-col gap-2 rounded-md border border-green-300 bg-green-50 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium text-gray-900">{selected.name}</p>
            <p className="text-sm text-gray-600">
              {[selected.dateOfBirth && `Born ${formatDate(selected.dateOfBirth)}`, selected.baptismDate && `Baptized ${formatDate(selected.baptismDate)}`, selected.baptismChurch]
                .filter(Boolean)
                .join(' · ') || 'No dates recorded'}
            </p>
          </div>
          <button type="button" className="btn btn-secondary" onClick={() => onSelect(null)}>
            Choose someone else
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <label htmlFor={inputId} className="label">
        {label}
      </label>
      <input
        id={inputId}
        type="search"
        autoComplete="off"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-controls={listId}
        placeholder="Type at least 2 letters of the name"
        className="input"
      />
      {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
      <div id={listId} className="mt-2" aria-live="polite">
        {status === 'loading' && <p className="text-sm text-gray-500">Searching...</p>}
        {status === 'error' && <p className="text-sm text-red-700">Search is not working right now. Please try again in a moment.</p>}
        {status === 'done' && results.length === 0 && (
          <p className="text-sm text-gray-600">No matches. Try the last name only, or a maiden name.</p>
        )}
        {status === 'done' && results.length > 0 && (
          <ul className="max-h-60 divide-y divide-gray-100 overflow-auto rounded-md border border-gray-200">
            {results.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => onSelect(r)}
                  className="block w-full px-3 py-2 text-left hover:bg-gray-50 focus:bg-gray-100 focus:outline-none"
                >
                  <span className="block font-medium text-gray-900">{r.name}</span>
                  <span className="block text-sm text-gray-600">
                    {[r.dateOfBirth && `Born ${formatDate(r.dateOfBirth)}`, r.baptismDate && `Baptized ${formatDate(r.baptismDate)}`, r.baptismChurch]
                      .filter(Boolean)
                      .join(' · ') || 'No dates recorded'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
