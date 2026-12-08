// One register entry in a person's sacramental history, with the actions a secretary
// needs: print a certificate, correct the entry, add a dated note, and (for marriages)
// record a declaration of nullity.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../utils/api';
import { formatDateLong, todayIso } from '../../utils/dates';
import { ErrorAlert, Field, sacramentLabel } from '../ui';
import { hasCertificate, type AnnulmentResponse, type EntryRecord } from '../../types/records';
import { MARRIAGE_TYPE_LABELS, MINISTER_TYPE_LABELS, REGISTER_TITLES } from './labels';

interface EntryCardProps {
  entry: EntryRecord;
  /** The person whose page this is. */
  personId: string;
  /** 'spouse': a marriage recorded under the other spouse's name that names this person. */
  relation?: 'own' | 'spouse';
  /** Called after a change so the page can reload and show a message. */
  onChanged: (message: string) => void;
}

function registerName(type: string): string {
  if (type === 'profession_of_faith') return REGISTER_TITLES.baptism;
  return REGISTER_TITLES[type] || 'register';
}

function Detail({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="text-gray-600">{label}</dt>
      <dd className="text-gray-900">{children}</dd>
    </div>
  );
}

export default function EntryCard({ entry, personId, relation = 'own', onChanged }: EntryCardProps) {
  const [panel, setPanel] = useState<'none' | 'note' | 'nullity'>('none');
  const [note, setNote] = useState('');
  const [annulmentDate, setAnnulmentDate] = useState('');
  const [tribunalReference, setTribunalReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [certificateBusy, setCertificateBusy] = useState(false);

  const details = entry.details || {};
  const type = entry.sacramentType;
  const idBase = `entry-${entry.id}`;
  const annulled = !!details.annulmentDate;

  const openPanel = (next: 'note' | 'nullity') => {
    setError(null);
    setPanel((current) => (current === next ? 'none' : next));
  };

  const downloadCertificate = async () => {
    setError(null);
    setCertificateBusy(true);
    try {
      // A marriage recorded under the spouse's name is printed from the spouse's record
      await api.downloadCertificate(type, relation === 'spouse' ? entry.personId : personId, entry.id);
    } catch (err) {
      setError(err);
    } finally {
      setCertificateBusy(false);
    }
  };

  const saveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) {
      setError('Type the note you want to add.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.annotateSacrament(entry.id, note.trim());
      setNote('');
      setPanel('none');
      onChanged(`Note added to the ${sacramentLabel(type)} entry.`);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const saveNullity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annulmentDate) {
      setError('Enter the date of the declaration of nullity.');
      return;
    }
    if (annulmentDate <= entry.date) {
      setError('The declaration must be dated after the marriage.');
      return;
    }
    if (!window.confirm('Record the declaration of nullity on this marriage entry? Notices will be created for the baptismal parishes.')) return;
    setBusy(true);
    setError(null);
    try {
      const result: AnnulmentResponse = await api.recordAnnulment(entry.id, annulmentDate, tribunalReference.trim());
      const count = result?.notificationIds?.length || 0;
      setPanel('none');
      onChanged(
        count > 0
          ? `Declaration of nullity recorded. ${count === 1 ? 'A notice was' : `${count} notices were`} created for the baptismal ${count === 1 ? 'parish' : 'parishes'}; send ${count === 1 ? 'it' : 'them'} from Notifications.`
          : 'Declaration of nullity recorded. No notice was needed (the baptismal records are kept here, or the parish of baptism is not on file).'
      );
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="rounded-lg border border-gray-200 p-4" aria-labelledby={`${idBase}-title`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id={`${idBase}-title`} className="font-semibold text-gray-900">
            {sacramentLabel(type)}
          </h3>
          <p className="text-sm text-gray-700">
            {formatDateLong(entry.date)}
            {entry.church && ` at ${entry.church}`}
            {entry.churchCity && `, ${entry.churchCity}`}
          </p>
          {relation === 'spouse' && (
            <p className="mt-1 text-sm text-gray-600">
              Recorded under the name of{' '}
              <Link to={`/persons/${entry.personId}`} className="font-medium text-church-navy underline">
                {entry.personName || 'the other spouse'}
              </Link>
            </p>
          )}
        </div>
        <p className="text-sm text-gray-600">
          {registerName(type)}
          <br />
          Entry <span className="font-medium text-gray-900">{entry.entryNumber}</span>
        </p>
      </div>

      <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
        {entry.minister && (
          <Detail label={type === 'death' ? 'Funeral celebrated by' : 'Minister'}>
            {entry.minister}
            {entry.ministerType && ` (${MINISTER_TYPE_LABELS[entry.ministerType] || entry.ministerType})`}
          </Detail>
        )}
        {details.sponsors && <Detail label="Godparents">{details.sponsors}</Detail>}
        {details.sponsor && <Detail label="Sponsor">{details.sponsor}</Detail>}
        {details.confirmationName && <Detail label="Confirmation name">{details.confirmationName}</Detail>}
        {details.residence && <Detail label="Residence at the time">{details.residence}</Detail>}
        {type === 'marriage' && relation === 'own' && (details.spouseName || details.spousePersonId) && (
          <Detail label="Spouse">
            {details.spousePersonId ? (
              <Link to={`/persons/${details.spousePersonId}`} className="text-church-navy underline">
                {details.spouseName || 'Open spouse record'}
              </Link>
            ) : (
              details.spouseName
            )}
          </Detail>
        )}
        {type === 'marriage' && details.marriageType && (
          <Detail label="Type of marriage">{MARRIAGE_TYPE_LABELS[details.marriageType] || details.marriageType}</Detail>
        )}
        {details.dispensationDetails && <Detail label="Dispensation" wide>{details.dispensationDetails}</Detail>}
        {details.witnesses && <Detail label="Witnesses" wide>{details.witnesses}</Detail>}
        {type === 'death' && details.funeralDate && <Detail label="Funeral">{formatDateLong(details.funeralDate as string)}</Detail>}
        {type === 'death' && (details.burialDate || details.burialPlace) && (
          <Detail label="Burial">
            {[details.burialDate ? formatDateLong(details.burialDate) : '', details.burialPlace].filter(Boolean).join(', ')}
          </Detail>
        )}
      </dl>

      {annulled && (
        <p className="mt-3 rounded-md bg-gray-100 p-2 text-sm text-gray-800">
          Declared null on {formatDateLong(details.annulmentDate)}
          {details.tribunalReference && ` (tribunal reference ${details.tribunalReference})`}.
        </p>
      )}

      {entry.remarks && (
        <div className="mt-3 rounded-md bg-gray-50 p-2 text-sm text-gray-700">
          <span className="font-medium">Remarks and notes:</span>
          <p className="whitespace-pre-wrap">{entry.remarks}</p>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
        {hasCertificate(type) && (
          <button type="button" onClick={downloadCertificate} disabled={certificateBusy} className="font-medium text-church-navy underline disabled:text-gray-400">
            {certificateBusy ? 'Preparing certificate...' : 'Download certificate'}
          </button>
        )}
        <Link to={`/sacraments/${entry.id}/edit`} className="font-medium text-church-navy underline">
          Correct this entry
        </Link>
        <button type="button" onClick={() => openPanel('note')} aria-expanded={panel === 'note'} className="font-medium text-church-navy underline">
          Add a note
        </button>
        {type === 'marriage' && !annulled && (
          <button type="button" onClick={() => openPanel('nullity')} aria-expanded={panel === 'nullity'} className="font-medium text-church-navy underline">
            Record declaration of nullity
          </button>
        )}
      </div>

      {panel === 'note' && (
        <form onSubmit={saveNote} className="mt-3 space-y-3 rounded-md border border-gray-200 bg-gray-50 p-3">
          <Field id={`${idBase}-note`} label="Note to add to this entry" hint="It is added to the entry's remarks with today's date. Earlier remarks are kept.">
            <textarea id={`${idBase}-note`} rows={3} value={note} onChange={(e) => setNote(e.target.value)} className="input" autoFocus />
          </Field>
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving...' : 'Save note'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setPanel('none')}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {panel === 'nullity' && (
        <form onSubmit={saveNullity} className="mt-3 space-y-3 rounded-md border border-gray-200 bg-gray-50 p-3">
          <p className="text-sm text-gray-700">
            Use this after the tribunal has issued its decree. The declaration is written on this marriage entry, and a notice is
            created for the baptismal parish of each spouse so they can note it in their baptismal register.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field id={`${idBase}-nullity-date`} label="Date of the decree" required>
              <input
                id={`${idBase}-nullity-date`}
                type="date"
                value={annulmentDate}
                min={entry.date}
                max={todayIso()}
                onChange={(e) => setAnnulmentDate(e.target.value)}
                className="input"
                required
              />
            </Field>
            <Field id={`${idBase}-nullity-ref`} label="Tribunal reference (if known)" hint="The protocol number printed on the decree.">
              <input
                id={`${idBase}-nullity-ref`}
                type="text"
                value={tribunalReference}
                onChange={(e) => setTribunalReference(e.target.value)}
                className="input"
              />
            </Field>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving...' : 'Save declaration of nullity'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setPanel('none')}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <ErrorAlert error={error} className="mt-3" />
    </article>
  );
}
