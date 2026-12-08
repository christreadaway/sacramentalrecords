// Find a person in this parish by name. Results are real buttons, so they work with
// the keyboard (Tab, or the arrow keys from the search box) and with screen readers.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../utils/api';
import { formatDate } from '../../utils/dates';
import { ErrorAlert } from '../ui';
import type { QuickSearchResult } from '../../types';

interface PersonSearchProps {
  id: string;
  label: string;
  hint?: string;
  onSelect: (person: QuickSearchResult) => void;
  /** Leave this person out of the results (e.g. the person themself when choosing a spouse). */
  excludeId?: string;
  /** Show an "Add a new person" link when nothing matches. */
  showAddLink?: boolean;
  autoFocus?: boolean;
}

export default function PersonSearch({ id, label, hint, onSelect, excludeId, showAddLink, autoFocus }: PersonSearchProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<QuickSearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [retryKey, setRetryKey] = useState(0);
  const requestNumber = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const trimmed = query.trim();

  useEffect(() => {
    if (trimmed.length < 2) {
      requestNumber.current += 1;
      setResults(null);
      setError(null);
      setSearching(false);
      return;
    }
    const n = ++requestNumber.current;
    setSearching(true);
    const timer = setTimeout(() => {
      api
        .quickSearch(trimmed)
        .then((found: QuickSearchResult[]) => {
          if (n !== requestNumber.current) return;
          setResults((found || []).filter((r) => r.id !== excludeId));
          setError(null);
        })
        .catch((err) => {
          if (n !== requestNumber.current) return;
          setResults(null);
          setError(err);
        })
        .finally(() => {
          if (n === requestNumber.current) setSearching(false);
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [trimmed, excludeId, retryKey]);

  const choose = (person: QuickSearchResult) => {
    setQuery('');
    setResults(null);
    onSelect(person);
  };

  const focusResult = (index: number) => {
    const buttons = buttonRefs.current.filter(Boolean) as HTMLButtonElement[];
    if (buttons.length === 0) return;
    if (index < 0) {
      inputRef.current?.focus();
      return;
    }
    buttons[Math.min(index, buttons.length - 1)]?.focus();
  };

  const hintId = hint ? `${id}-hint` : undefined;
  const statusId = `${id}-status`;

  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        type="search"
        autoComplete="off"
        autoFocus={autoFocus}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            // Never submit the surrounding form from the search box
            e.preventDefault();
            if (results && results.length === 1) choose(results[0]);
            else focusResult(0);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            focusResult(0);
          }
        }}
        placeholder="Type at least 2 letters of the name"
        aria-describedby={[hintId, statusId].filter(Boolean).join(' ')}
        className="input"
      />
      {hint && (
        <p id={hintId} className="mt-1 text-xs text-gray-500">
          {hint}
        </p>
      )}

      <div id={statusId} aria-live="polite" className="mt-2 text-sm">
        {trimmed.length >= 2 && searching && <p className="text-gray-500">Searching...</p>}
        {trimmed.length >= 2 && !searching && results && results.length === 0 && (
          <p className="text-gray-700">
            No matches for "{trimmed}". Check the spelling, or try the last name only.
            {showAddLink && (
              <>
                {' '}
                <Link to="/persons/new" className="font-medium text-church-navy underline">
                  Add a new person
                </Link>
              </>
            )}
          </p>
        )}
        {trimmed.length >= 2 && !searching && results && results.length > 0 && (
          <p className="text-gray-500">
            {results.length === 1 ? '1 match' : `${results.length} matches`}. Choose the right person below.
          </p>
        )}
      </div>

      {!!error && <ErrorAlert error={error} onRetry={() => setRetryKey((k) => k + 1)} className="mt-2" />}

      {results && results.length > 0 && (
        <ul className="mt-2 max-h-80 divide-y divide-gray-200 overflow-auto rounded-md border border-gray-300" aria-label="Matching people">
          {results.map((r, index) => (
            <li key={r.id}>
              <button
                ref={(el) => (buttonRefs.current[index] = el)}
                type="button"
                onClick={() => choose(r)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    focusResult(index + 1);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    focusResult(index - 1);
                  }
                }}
                className="block w-full px-4 py-3 text-left hover:bg-blue-50 focus:bg-blue-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-church-navy"
              >
                <span className="block font-medium text-gray-900">{r.name}</span>
                <span className="block text-sm text-gray-600">
                  {r.dateOfBirth ? `Born ${formatDate(r.dateOfBirth)}` : 'Date of birth not recorded'}
                  {r.baptismDate && ` · Baptized ${formatDate(r.baptismDate)}`}
                  {r.baptismChurch && ` at ${r.baptismChurch}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
