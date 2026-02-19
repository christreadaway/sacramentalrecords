import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import api from '../utils/api';
import type { RegisterEntry, SacramentType } from '../types';
import { SACRAMENT_LABELS, MINISTER_LABELS } from '../types';

export default function RegisterView() {
  const { type } = useParams<{ type: string }>();
  const [entries, setEntries] = useState<RegisterEntry[]>([]);
  const [years, setYears] = useState<number[]>([]);
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!type) return;

    api.getRegisterYears(type)
      .then((yearList: number[]) => {
        setYears(yearList);
        if (yearList.length > 0 && !yearList.includes(selectedYear)) {
          setSelectedYear(yearList[0]);
        }
      })
      .catch(console.error);
  }, [type]);

  useEffect(() => {
    if (!type) return;

    setLoading(true);
    api.getRegister(type, selectedYear)
      .then((data: RegisterEntry[]) => {
        setEntries(data);
        setLoading(false);
      })
      .catch((err) => {
        console.error(err);
        setLoading(false);
      });
  }, [type, selectedYear]);

  const handleDownloadPdf = () => {
    if (type) {
      api.downloadRegisterPage(type, selectedYear);
    }
  };

  const registerTitle = SACRAMENT_LABELS[type as SacramentType] || type;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{registerTitle} Register</h1>
          <p className="text-gray-600">Official register view</p>
        </div>
        <div className="flex gap-4 items-center">
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(parseInt(e.target.value))}
            className="input w-32"
          >
            {years.length === 0 && <option value={selectedYear}>{selectedYear}</option>}
            {years.map((year) => (
              <option key={year} value={year}>{year}</option>
            ))}
          </select>
          <button onClick={handleDownloadPdf} className="btn btn-secondary">
            Download PDF
          </button>
          <Link to={`/sacraments/new`} className="btn btn-primary">
            + New Entry
          </Link>
        </div>
      </div>

      {/* Register table */}
      <div className="card overflow-hidden p-0">
        {loading ? (
          <div className="flex items-center justify-center h-48">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-church-navy"></div>
          </div>
        ) : entries.length === 0 ? (
          <div className="text-center py-12 text-gray-500">
            No entries for {selectedYear}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="table-header">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">Entry #</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">Name</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">Date</th>
                  {type === 'baptism' && (
                    <>
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">DOB</th>
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">Parents</th>
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">Sponsors</th>
                    </>
                  )}
                  {type === 'first_communion' && (
                    <>
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">Age</th>
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">Baptism</th>
                    </>
                  )}
                  {type === 'confirmation' && (
                    <>
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">Conf. Name</th>
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">Sponsor</th>
                    </>
                  )}
                  {type === 'marriage' && (
                    <>
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">Spouse</th>
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">Witnesses</th>
                    </>
                  )}
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">Minister</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">Remarks</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {entries.map((entry) => (
                  <tr key={entry.eventId} className="hover:bg-gray-50">
                    <td className="px-4 py-3 whitespace-nowrap text-sm font-medium text-gray-900">
                      {entry.entryNumber}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Link to={`/persons/${entry.personId}`} className="text-church-navy hover:underline">
                        {entry.personName}
                      </Link>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-600">
                      {new Date(entry.date).toLocaleDateString()}
                    </td>

                    {type === 'baptism' && (
                      <>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-600">
                          {entry.dateOfBirth && new Date(entry.dateOfBirth).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">
                          <div>{entry.fatherName}</div>
                          <div className="text-gray-400">{entry.motherMaidenName}</div>
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">
                          {entry.sponsors}
                        </td>
                      </>
                    )}

                    {type === 'first_communion' && (
                      <>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-600">
                          {entry.age}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">
                          {entry.baptismDate && (
                            <div>
                              <div>{new Date(entry.baptismDate).toLocaleDateString()}</div>
                              <div className="text-xs text-gray-400">{entry.baptismChurch}</div>
                            </div>
                          )}
                        </td>
                      </>
                    )}

                    {type === 'confirmation' && (
                      <>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-600">
                          {entry.confirmationName}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">
                          {entry.sponsor}
                        </td>
                      </>
                    )}

                    {type === 'marriage' && (
                      <>
                        <td className="px-4 py-3 text-sm text-gray-600">
                          {entry.spouseName}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">
                          {entry.witnesses}
                        </td>
                      </>
                    )}

                    <td className="px-4 py-3 text-sm text-gray-600">
                      <div>{entry.minister}</div>
                      <div className="text-xs text-gray-400">{MINISTER_LABELS[entry.ministerType]}</div>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600 max-w-xs">
                      {entry.remarks && (
                        <div className="truncate" title={entry.remarks}>
                          {entry.remarks}
                        </div>
                      )}
                      {type === 'baptism' && entry.subsequentSacraments && entry.subsequentSacraments.length > 0 && (
                        <div className="text-xs text-gray-400 mt-1">
                          {entry.subsequentSacraments.map((s, i) => (
                            <div key={i}>
                              {SACRAMENT_LABELS[s.type as SacramentType]}: {new Date(s.date).toLocaleDateString()}
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Register info */}
      <div className="card bg-gray-50">
        <h3 className="text-sm font-semibold text-gray-700 mb-2">About This Register</h3>
        <p className="text-sm text-gray-600">
          {type === 'baptism' && 'The Baptismal Register is the master record for each Catholic\'s sacramental life per Canon Law. All subsequent sacraments should be noted in the remarks column.'}
          {type === 'first_communion' && 'The First Communion Register records all First Holy Communions administered at this parish.'}
          {type === 'confirmation' && 'The Confirmation Register records all Confirmations administered at this parish, typically by the bishop.'}
          {type === 'marriage' && 'The Marriage Register records all marriages performed at this parish, including convalidations and marriages with dispensation.'}
          {type === 'death' && 'The Death Register records deaths of registered parishioners.'}
        </p>
      </div>
    </div>
  );
}
