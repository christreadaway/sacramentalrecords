import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import api from '../utils/api';
import { formatDate, yearsBetween } from '../utils/dates';
import { EmptyState, ErrorAlert, LoadingState, sacramentLabel } from '../components/ui';
import { MARRIAGE_TYPE_LABELS, MINISTER_TYPE_LABELS, REGISTER_TITLES } from '../components/records/labels';
import { REGISTER_TYPES, isRegisterType, type RegisterRow } from '../types/records';

const ABOUT: Record<string, string> = {
  baptism:
    "The Baptismal Register is the permanent record of each person's baptism. Later sacraments (confirmation, marriage, declarations of nullity) and death are noted beside the entry. People received into full communion by a profession of faith are entered here too.",
  first_communion: 'The First Communion Register records every First Holy Communion celebrated at this parish.',
  confirmation: 'The Confirmation Register records every confirmation celebrated at this parish, whether by the bishop or by a priest (for example at the Easter Vigil).',
  marriage: 'The Marriage Register records every marriage celebrated at this parish, including convalidations and marriages with a dispensation.',
  death: 'The Death Register records the deaths and funerals of parishioners.',
};

const th = 'px-3 py-3 text-left text-xs font-medium uppercase tracking-wider';
const td = 'px-3 py-3 align-top text-sm text-gray-700';

export default function RegisterView() {
  const { type } = useParams<{ type: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const yearParam = parseInt(searchParams.get('year') || '', 10);

  const [years, setYears] = useState<number[] | null>(null);
  const [yearsError, setYearsError] = useState<unknown>(null);
  const [entries, setEntries] = useState<RegisterRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState<unknown>(null);

  const validType = isRegisterType(type) ? type : null;
  const currentYear = new Date().getFullYear();

  const loadYears = useCallback(() => {
    if (!validType) return;
    setYears(null);
    setYearsError(null);
    setEntries([]);
    setLoading(true);
    api
      .getRegisterYears(validType)
      .then((list: number[]) => setYears([...(list || [])].sort((a, b) => b - a)))
      .catch((err) => setYearsError(err));
  }, [validType]);

  useEffect(() => {
    loadYears();
  }, [loadYears]);

  // The year shown: the one in the address, else this year if it has entries, else the latest year with entries
  const selectedYear: number | null = !years
    ? null
    : Number.isFinite(yearParam)
      ? yearParam
      : years.includes(currentYear) || years.length === 0
        ? currentYear
        : years[0];

  const loadEntries = useCallback(() => {
    if (!validType || selectedYear === null) return;
    setLoading(true);
    setError(null);
    api
      .getRegister(validType, selectedYear)
      .then((rows: RegisterRow[]) => setEntries(rows || []))
      .catch((err) => setError(err))
      .finally(() => setLoading(false));
  }, [validType, selectedYear]);

  useEffect(() => {
    loadEntries();
  }, [loadEntries]);

  if (!validType) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-gray-900">Register not found</h1>
        <p className="text-gray-700">There is no register at this address. Choose one of the registers:</p>
        <ul className="flex flex-wrap gap-3">
          {REGISTER_TYPES.map((t) => (
            <li key={t}>
              <Link to={`/registers/${t}`} className="btn btn-secondary inline-block">
                {REGISTER_TITLES[t]}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const title = REGISTER_TITLES[validType];
  const yearOptions = years ? Array.from(new Set([...(selectedYear !== null ? [selectedYear] : []), ...years])).sort((a, b) => b - a) : [];

  const downloadPdf = async () => {
    if (selectedYear === null) return;
    setPdfError(null);
    setPdfBusy(true);
    try {
      await api.downloadRegisterPage(validType, selectedYear);
    } catch (err) {
      setPdfError(err);
    } finally {
      setPdfBusy(false);
    }
  };

  const minister = (e: RegisterRow) =>
    e.minister ? (
      <>
        <span className="block">{e.minister}</span>
        {e.ministerType && <span className="block text-xs text-gray-500">{MINISTER_TYPE_LABELS[e.ministerType] || e.ministerType}</span>}
      </>
    ) : null;

  const remarks = (e: RegisterRow) => {
    // The server's notations are full sentences; older servers only send subsequentSacraments
    const sentences = validType === 'baptism' && Array.isArray(e.notations) ? e.notations : null;
    const notations = validType === 'baptism' && !sentences ? e.subsequentSacraments || [] : [];
    const annulled = validType === 'marriage' && (e.annulmentDate || e.details?.annulmentDate);
    if (!e.remarks && notations.length === 0 && !(sentences && sentences.length) && !annulled) return null;
    return (
      <div className="min-w-[12rem] max-w-md space-y-1">
        {annulled && <p className="font-medium text-gray-900">Declared null {formatDate((e.annulmentDate || e.details?.annulmentDate) as string)}</p>}
        {sentences?.map((text, i) => (
          <p key={`n${i}`} className="text-gray-900">
            {text}
          </p>
        ))}
        {notations.map((s, i) => (
          <p key={i} className="text-gray-700">
            {sacramentLabel(s.type)}: {formatDate(s.date)}
            {s.church && `, ${s.church}`}
          </p>
        ))}
        {e.remarks && <p className="whitespace-pre-wrap">{e.remarks}</p>}
      </div>
    );
  };

  const baptismInfo = (e: RegisterRow) =>
    e.baptismDate || e.baptismChurch ? (
      <>
        {e.baptismDate && <span className="block whitespace-nowrap">{formatDate(e.baptismDate)}</span>}
        {e.baptismChurch && <span className="block text-xs text-gray-500">{e.baptismChurch}</span>}
      </>
    ) : (
      <span className="text-gray-400">Not recorded</span>
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
          <p className="text-gray-700">
            {selectedYear !== null && !loading && !error
              ? `${entries.length === 1 ? '1 entry' : `${entries.length} entries`} in ${selectedYear}`
              : 'The parish register, one year at a time.'}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="register-year" className="label">
              Year
            </label>
            <select
              id="register-year"
              value={selectedYear ?? ''}
              disabled={!years}
              onChange={(e) => setSearchParams({ year: e.target.value })}
              className="input w-32"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <button type="button" onClick={downloadPdf} disabled={pdfBusy || loading || entries.length === 0} className="btn btn-secondary">
            {pdfBusy ? 'Preparing PDF...' : 'Download PDF'}
          </button>
          <Link to={`/sacraments/new?type=${validType}`} className="btn btn-primary">
            New entry
          </Link>
        </div>
      </div>

      <ErrorAlert error={pdfError} />
      {!!yearsError && <ErrorAlert error={yearsError} onRetry={loadYears} />}

      {years && years.length === 0 && !loading && !error && entries.length === 0 ? (
        <div className="card">
          <EmptyState title={`The ${title} has no entries yet.`}>
            <Link to={`/sacraments/new?type=${validType}`} className="font-medium text-church-navy underline">
              Record the first entry
            </Link>
            , or bring in older entries on the{' '}
            <Link to="/import" className="font-medium text-church-navy underline">
              Import
            </Link>{' '}
            page.
          </EmptyState>
        </div>
      ) : (
        <div className="card overflow-hidden p-0">
          {yearsError ? null : loading || selectedYear === null ? (
            <LoadingState label="Loading the register..." />
          ) : error ? (
            <div className="p-4">
              <ErrorAlert error={error} onRetry={loadEntries} />
            </div>
          ) : entries.length === 0 ? (
            <EmptyState title={`No entries in ${selectedYear}.`}>Choose another year above.</EmptyState>
          ) : (
            <>
            <p className="px-4 pt-3 text-sm text-gray-600 sm:hidden">Swipe the table sideways to see every column.</p>
            <div className="relative overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <caption className="sr-only">
                  {title}, {selectedYear}
                </caption>
                <thead className="table-header">
                  <tr>
                    <th scope="col" className={th}>
                      Entry
                    </th>
                    <th scope="col" className={th}>
                      Name
                    </th>
                    <th scope="col" className={th}>
                      {validType === 'death' ? 'Date of death' : 'Date'}
                    </th>
                    {validType === 'baptism' && (
                      <>
                        <th scope="col" className={th}>
                          Born
                        </th>
                        <th scope="col" className={th}>
                          Parents
                        </th>
                        <th scope="col" className={th}>
                          Godparents
                        </th>
                      </>
                    )}
                    {validType === 'first_communion' && (
                      <>
                        <th scope="col" className={th}>
                          Age
                        </th>
                        <th scope="col" className={th}>
                          Baptism
                        </th>
                      </>
                    )}
                    {validType === 'confirmation' && (
                      <>
                        <th scope="col" className={th}>
                          Confirmation name
                        </th>
                        <th scope="col" className={th}>
                          Sponsor
                        </th>
                        <th scope="col" className={th}>
                          Baptism
                        </th>
                      </>
                    )}
                    {validType === 'marriage' && (
                      <>
                        <th scope="col" className={th}>
                          Spouse
                        </th>
                        <th scope="col" className={th}>
                          Type
                        </th>
                        <th scope="col" className={th}>
                          Witnesses
                        </th>
                      </>
                    )}
                    {validType === 'death' && (
                      <>
                        <th scope="col" className={th}>
                          Age
                        </th>
                        <th scope="col" className={th}>
                          Funeral
                        </th>
                        <th scope="col" className={th}>
                          Burial
                        </th>
                      </>
                    )}
                    <th scope="col" className={th}>
                      {validType === 'death' ? 'Celebrant' : 'Minister'}
                    </th>
                    <th scope="col" className={th}>
                      {validType === 'baptism' ? 'Notations and remarks' : 'Remarks'}
                    </th>
                    <th scope="col" className={th}>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 bg-white">
                  {entries.map((e) => {
                    const isProfession = e.sacramentType === 'profession_of_faith';
                    const deathDate = e.deathDate || e.date;
                    const funeralDate = (e.details?.funeralDate as string | undefined) || null;
                    return (
                      <tr key={e.eventId} className={isProfession ? 'bg-purple-50' : undefined}>
                        <td className={`${td} whitespace-nowrap font-medium text-gray-900`}>{e.entryNumber}</td>
                        <td className={`${td} min-w-[10rem]`}>
                          <Link to={`/persons/${e.personId}`} className="font-medium text-church-navy underline-offset-2 hover:underline focus:underline">
                            {e.personName}
                          </Link>
                          {isProfession && (
                            <span className="mt-1 block text-xs font-medium text-purple-900">
                              Profession of Faith (received into full communion, not a baptism)
                            </span>
                          )}
                        </td>
                        <td className={`${td} whitespace-nowrap`}>{formatDate(validType === 'death' ? deathDate : e.date)}</td>

                        {validType === 'baptism' && (
                          <>
                            <td className={td}>
                              {e.dateOfBirth ? <span className="block whitespace-nowrap">{formatDate(e.dateOfBirth)}</span> : <span className="text-gray-400">Not recorded</span>}
                              {e.placeOfBirth && <span className="block text-xs text-gray-500">{e.placeOfBirth}</span>}
                            </td>
                            <td className={`${td} min-w-[10rem]`}>
                              {e.fatherName && (
                                <span className="block">
                                  <span className="text-xs text-gray-500">Father: </span>
                                  {e.fatherName}
                                </span>
                              )}
                              {e.motherMaidenName && (
                                <span className="block">
                                  <span className="text-xs text-gray-500">Mother: </span>
                                  {e.motherMaidenName}
                                </span>
                              )}
                            </td>
                            <td className={`${td} min-w-[8rem]`}>{isProfession ? <span className="text-gray-400">Not applicable</span> : e.sponsors}</td>
                          </>
                        )}

                        {validType === 'first_communion' && (
                          <>
                            <td className={td}>{e.age ?? yearsBetween(e.dateOfBirth, e.date) ?? ''}</td>
                            <td className={td}>{baptismInfo(e)}</td>
                          </>
                        )}

                        {validType === 'confirmation' && (
                          <>
                            <td className={td}>{e.confirmationName}</td>
                            <td className={td}>{e.sponsor}</td>
                            <td className={td}>{baptismInfo(e)}</td>
                          </>
                        )}

                        {validType === 'marriage' && (
                          <>
                            <td className={`${td} min-w-[10rem]`}>
                              {e.spousePersonId ? (
                                <Link to={`/persons/${e.spousePersonId}`} className="text-church-navy underline">
                                  {e.spouseName || 'Open spouse record'}
                                </Link>
                              ) : (
                                e.spouseName
                              )}
                            </td>
                            <td className={`${td} min-w-[10rem]`}>{e.marriageType ? MARRIAGE_TYPE_LABELS[e.marriageType] || e.marriageType : ''}</td>
                            <td className={`${td} min-w-[10rem]`}>{e.witnesses}</td>
                          </>
                        )}

                        {validType === 'death' && (
                          <>
                            <td className={td}>{yearsBetween(e.dateOfBirth, deathDate) ?? ''}</td>
                            <td className={`${td} min-w-[10rem]`}>
                              {funeralDate && <span className="block whitespace-nowrap">{formatDate(funeralDate)}</span>}
                              {e.church && <span className="block text-xs text-gray-500">{e.church}</span>}
                            </td>
                            <td className={`${td} min-w-[10rem]`}>
                              {e.burialDate && <span className="block whitespace-nowrap">{formatDate(e.burialDate)}</span>}
                              {e.burialPlace && <span className="block text-xs text-gray-500">{e.burialPlace}</span>}
                              {!e.burialDate && !e.burialPlace && <span className="text-gray-400">Not recorded</span>}
                            </td>
                          </>
                        )}

                        <td className={`${td} min-w-[8rem]`}>{minister(e)}</td>
                        <td className={td}>{remarks(e)}</td>
                        <td className={`${td} whitespace-nowrap`}>
                          <Link to={`/sacraments/${e.eventId}/edit`} className="font-medium text-church-navy underline">
                            Correct
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </>
          )}
        </div>
      )}

      <section className="card bg-gray-50" aria-labelledby="about-register">
        <h2 id="about-register" className="mb-2 text-sm font-semibold text-gray-700">
          About this register
        </h2>
        <p className="text-sm text-gray-700">{ABOUT[validType]}</p>
      </section>
    </div>
  );
}
