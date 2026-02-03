import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../utils/api';
import type { Person, PaginatedResponse } from '../types';

export default function PersonList() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [persons, setPersons] = useState<Person[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(searchParams.get('search') || '');

  const page = parseInt(searchParams.get('page') || '1');
  const limit = 25;

  useEffect(() => {
    setLoading(true);
    api.getPersons({ search: searchParams.get('search') || undefined, page, limit })
      .then((response: PaginatedResponse<Person>) => {
        setPersons(response.data);
        setTotal(response.total);
        setLoading(false);
      })
      .catch((err) => {
        console.error(err);
        setLoading(false);
      });
  }, [searchParams, page]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchParams(search ? { search, page: '1' } : {});
  };

  const handlePageChange = (newPage: number) => {
    const params: any = { page: String(newPage) };
    if (search) params.search = search;
    setSearchParams(params);
  };

  const totalPages = Math.ceil(total / limit);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Persons</h1>
          <p className="text-gray-600">Manage individual records</p>
        </div>
        <Link to="/persons/new" className="btn btn-primary">
          + Add Person
        </Link>
      </div>

      {/* Search */}
      <form onSubmit={handleSearch} className="card">
        <div className="flex gap-4">
          <input
            type="text"
            placeholder="Search by name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input flex-1"
          />
          <button type="submit" className="btn btn-primary">
            Search
          </button>
          {searchParams.get('search') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setSearchParams({});
              }}
              className="btn btn-secondary"
            >
              Clear
            </button>
          )}
        </div>
      </form>

      {/* Results */}
      <div className="card overflow-hidden p-0">
        {loading ? (
          <div className="flex items-center justify-center h-48">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-church-navy"></div>
          </div>
        ) : persons.length === 0 ? (
          <div className="text-center py-12 text-gray-500">
            {searchParams.get('search') ? 'No persons found matching your search.' : 'No persons in the database yet.'}
          </div>
        ) : (
          <>
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="table-header">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider">Name</th>
                  <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider">Date of Birth</th>
                  <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider">Baptism</th>
                  <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider">Status</th>
                  <th className="px-6 py-3 text-right text-xs font-medium uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {persons.map((person) => (
                  <tr key={person.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <Link to={`/persons/${person.id}`} className="text-church-navy hover:underline font-medium">
                        {person.lastName}, {person.firstName} {person.middleName || ''}
                      </Link>
                      {person.confirmationName && (
                        <span className="text-gray-400 text-sm ml-1">({person.confirmationName})</span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                      {new Date(person.dateOfBirth).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                      {person.baptismDate ? (
                        <div>
                          <div>{new Date(person.baptismDate).toLocaleDateString()}</div>
                          <div className="text-xs text-gray-400">{person.baptismChurch}</div>
                        </div>
                      ) : person.otherDenomination ? (
                        <div className="text-xs">
                          <div>Convert from {person.otherDenomination}</div>
                          {person.professionOfFaithDate && (
                            <div className="text-gray-400">POF: {new Date(person.professionOfFaithDate).toLocaleDateString()}</div>
                          )}
                        </div>
                      ) : (
                        <span className="text-gray-400">Not recorded</span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {person.isBaptizedHere ? (
                        <span className="badge bg-green-100 text-green-800">Our Parishioner</span>
                      ) : (
                        <span className="badge bg-gray-100 text-gray-800">Baptized Elsewhere</span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm">
                      <Link to={`/persons/${person.id}`} className="text-church-navy hover:underline mr-4">
                        View
                      </Link>
                      <Link to={`/persons/${person.id}/edit`} className="text-gray-600 hover:underline">
                        Edit
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="bg-gray-50 px-6 py-3 flex items-center justify-between border-t">
                <div className="text-sm text-gray-600">
                  Showing {(page - 1) * limit + 1} to {Math.min(page * limit, total)} of {total} persons
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => handlePageChange(page - 1)}
                    disabled={page === 1}
                    className="btn btn-secondary text-sm disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <span className="px-4 py-2 text-sm text-gray-600">
                    Page {page} of {totalPages}
                  </span>
                  <button
                    onClick={() => handlePageChange(page + 1)}
                    disabled={page === totalPages}
                    className="btn btn-secondary text-sm disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
