import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../utils/api';
import { formatDate } from '../utils/dates';
import { useAuth } from '../contexts/AuthContext';
import { EmptyState, ErrorAlert, LoadingState, Pagination, SuccessAlert } from '../components/ui';
import { baptismSummary } from '../components/records/labels';
import type { PaginatedResponse } from '../types';
import type { PersonRecord } from '../types/records';

const PAGE_SIZE = 25;

export default function PersonList() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();

  // The committed search lives in the address bar; the box is only a draft until submitted
  const committedSearch = searchParams.get('search') || '';
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);

  const [draft, setDraft] = useState(committedSearch);
  const [persons, setPersons] = useState<PersonRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loadingFlag, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  // Which search and page the rows on screen belong to, so a stale count never flashes
  const currentKey = `${committedSearch}|${page}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const loading = loadingFlag || loadedKey !== currentKey;
  const [message, setMessage] = useState<string | null>(() => (location.state as { message?: string } | null)?.message || null);

  useEffect(() => {
    if ((location.state as { message?: string } | null)?.message) {
      navigate(location.pathname + location.search, { replace: true, state: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the box in step when the address changes (Back button, Clear)
  useEffect(() => {
    setDraft(committedSearch);
  }, [committedSearch]);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    api
      .getPersons({ search: committedSearch || undefined, page, limit: PAGE_SIZE })
      .then((response: PaginatedResponse<PersonRecord>) => {
        setPersons(response.data || []);
        setTotal(response.total || 0);
      })
      .catch((err) => setError(err))
      .finally(() => {
        setLoadedKey(`${committedSearch}|${page}`);
        setLoading(false);
      });
  }, [committedSearch, page]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const term = draft.trim();
    setSearchParams(term ? { search: term } : {});
  };

  const handlePageChange = (newPage: number) => {
    const params: Record<string, string> = { page: String(newPage) };
    if (committedSearch) params.search = committedSearch;
    setSearchParams(params);
    window.scrollTo({ top: 0 });
  };

  const clearSearch = () => {
    setDraft('');
    setSearchParams({});
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Persons</h1>
          <p className="text-gray-700">Everyone with a record at this parish.</p>
        </div>
        <Link to="/persons/new" className="btn btn-primary self-start sm:self-auto">
          Add a person
        </Link>
      </div>

      {message && (
        <SuccessAlert>
          <div className="flex items-start justify-between gap-4">
            <p>{message}</p>
            <button type="button" onClick={() => setMessage(null)} className="shrink-0 font-medium underline">
              Dismiss
            </button>
          </div>
        </SuccessAlert>
      )}

      <form onSubmit={handleSearch} className="card" role="search">
        <label htmlFor="person-search" className="label">
          Search by name
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            id="person-search"
            type="search"
            placeholder="First, middle, last, maiden, or confirmation name"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="input flex-1"
          />
          <div className="flex gap-3">
            <button type="submit" className="btn btn-primary">
              Search
            </button>
            {committedSearch && (
              <button type="button" onClick={clearSearch} className="btn btn-secondary">
                Show everyone
              </button>
            )}
          </div>
        </div>
        {committedSearch && !loading && !error && (
          <p className="mt-2 text-sm text-gray-700" aria-live="polite">
            {total === 1 ? '1 person matches' : `${total} people match`} "{committedSearch}".
          </p>
        )}
      </form>

      <div className="card overflow-hidden p-0">
        {loading ? (
          <LoadingState label="Loading persons..." />
        ) : error ? (
          <div className="p-4">
            <ErrorAlert error={error} onRetry={load} />
          </div>
        ) : persons.length === 0 ? (
          committedSearch ? (
            <EmptyState title={`No one matches "${committedSearch}".`}>
              Check the spelling or search for the last name only.{' '}
              <Link to="/persons/new" className="font-medium text-church-navy underline">
                Add a new person
              </Link>
            </EmptyState>
          ) : page > 1 ? (
            <EmptyState title="There is nothing on this page.">
              <button type="button" className="font-medium text-church-navy underline" onClick={() => handlePageChange(1)}>
                Go to the first page
              </button>
            </EmptyState>
          ) : (
            <EmptyState title="No persons have been added yet.">
              <Link to="/persons/new" className="font-medium text-church-navy underline">
                Add the first person
              </Link>{' '}
              or bring in records from a spreadsheet on the{' '}
              <Link to="/import" className="font-medium text-church-navy underline">
                Import
              </Link>{' '}
              page.
            </EmptyState>
          )
        ) : (
          <>
            {/* Phones: one card per person */}
            <ul className="divide-y divide-gray-200 sm:hidden" aria-label={`Persons, page ${page}`}>
              {persons.map((person) => {
                const summary = baptismSummary(person, user?.parishId);
                return (
                  <li key={person.id} className="p-4">
                    <Link to={`/persons/${person.id}`} className="font-medium text-church-navy underline">
                      {person.lastName}, {person.firstName} {person.middleName || ''}
                    </Link>
                    <p className="mt-1 text-sm text-gray-700">
                      {person.dateOfBirth ? `Born ${formatDate(person.dateOfBirth)}` : 'Date of birth not recorded'}
                    </p>
                    {person.confirmationName && <p className="text-sm text-gray-600">Confirmation name: {person.confirmationName}</p>}
                    <p className="mt-2">
                      <span className={`badge ${summary.tone}`}>{summary.label}</span>
                    </p>
                    {person.baptismDate && !person.otherDenomination && (
                      <p className="mt-1 text-sm text-gray-700">
                        {formatDate(person.baptismDate)}
                        {person.baptismChurch && <span className="text-gray-600"> at {person.baptismChurch}</span>}
                      </p>
                    )}
                    <p className="mt-2 text-sm">
                      <Link to={`/persons/${person.id}/edit`} className="font-medium text-gray-700 underline">
                        Edit details
                      </Link>
                    </p>
                  </li>
                );
              })}
            </ul>

            {/* Larger screens: a table */}
            <div className="relative hidden overflow-x-auto sm:block">
              <table className="min-w-full divide-y divide-gray-200">
                <caption className="sr-only">Persons, page {page}</caption>
                <thead className="table-header">
                  <tr>
                    <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">
                      Name
                    </th>
                    <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">
                      Date of birth
                    </th>
                    <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">
                      Baptism
                    </th>
                    <th scope="col" className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 bg-white">
                  {persons.map((person) => {
                    const summary = baptismSummary(person, user?.parishId);
                    return (
                      <tr key={person.id} className="hover:bg-gray-50">
                        <td className="whitespace-nowrap px-4 py-3">
                          <Link to={`/persons/${person.id}`} className="font-medium text-church-navy underline-offset-2 hover:underline focus:underline">
                            {person.lastName}, {person.firstName} {person.middleName || ''}
                          </Link>
                          {person.confirmationName && (
                            <span className="block text-sm text-gray-600">Confirmation name: {person.confirmationName}</span>
                          )}
                          {person.maidenName && <span className="block text-sm text-gray-600">Maiden name: {person.maidenName}</span>}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-sm text-gray-700">
                          {person.dateOfBirth ? formatDate(person.dateOfBirth) : <span className="text-gray-500">Not recorded</span>}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-700">
                          <span className={`badge ${summary.tone}`}>{summary.label}</span>
                          {person.baptismDate && !person.otherDenomination && (
                            <span className="mt-1 block whitespace-nowrap">
                              {formatDate(person.baptismDate)}
                              {person.baptismChurch && <span className="text-gray-600"> at {person.baptismChurch}</span>}
                            </span>
                          )}
                          {person.otherDenomination && (
                            <span className="mt-1 block text-gray-600">Baptized {person.otherDenomination}</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right text-sm">
                          <Link to={`/persons/${person.id}`} className="mr-4 font-medium text-church-navy underline">
                            Open
                          </Link>
                          <Link to={`/persons/${person.id}/edit`} className="font-medium text-gray-700 underline">
                            Edit
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination page={page} total={total} limit={PAGE_SIZE} onPageChange={handlePageChange} />
          </>
        )}
      </div>
    </div>
  );
}
