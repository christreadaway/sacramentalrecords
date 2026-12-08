// "Log a notice that arrived by mail": a paper letter from another parish telling us about a
// confirmation, marriage, declaration of nullity or death of someone baptized here.
import { useEffect, useState } from 'react';
import api from '../../utils/api';
import { todayIso } from '../../utils/dates';
import { ErrorAlert, Field, sacramentLabel } from '../ui';
import PersonPicker from './PersonPicker';
import type { Notification, Parish, QuickSearchResult } from '../../types';

const NOTICE_TYPES = ['confirmation', 'marriage', 'death', 'annulment'];

export default function IncomingNoticeForm({ onCreated, onCancel }: { onCreated: (n: Notification) => void; onCancel: () => void }) {
  const [form, setForm] = useState({
    sendingParishName: '',
    sacramentType: 'confirmation',
    eventDate: '',
    personName: '',
    church: '',
    minister: '',
    entryNumber: '',
    spouseName: '',
    notes: '',
  });
  const [localPerson, setLocalPerson] = useState<QuickSearchResult | null>(null);
  const [parishNames, setParishNames] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // Suggest parish names from the directory (optional; typing any name is fine)
  useEffect(() => {
    api
      .getParishes()
      .then((data: Parish[]) => setParishNames(Array.isArray(data) ? data.map((p) => p.name).filter(Boolean) : []))
      .catch(() => {});
  }, []);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.sendingParishName.trim()) return setError('Please enter the parish that sent the notice.');
    if (!form.eventDate) return setError('Please enter the date of the sacrament (or death) given in the notice.');
    if (form.eventDate > todayIso()) return setError('That date is in the future. Please check the date on the notice.');
    if (!form.personName.trim() && !localPerson) return setError('Please enter the name of the person the notice is about.');

    setSaving(true);
    try {
      const details: Record<string, string> = {};
      if (form.church.trim()) details.church = form.church.trim();
      if (form.minister.trim()) details.minister = form.minister.trim();
      if (form.entryNumber.trim()) details.entryNumber = form.entryNumber.trim();
      if (form.sacramentType === 'marriage' && form.spouseName.trim()) details.spouseName = form.spouseName.trim();
      const created: Notification = await api.createIncomingNotification({
        sendingParishName: form.sendingParishName.trim(),
        sacramentType: form.sacramentType,
        eventDate: form.eventDate,
        personName: form.personName.trim() || localPerson?.name,
        localPersonId: localPerson?.id,
        eventDetails: Object.keys(details).length ? details : undefined,
        notes: form.notes.trim() || undefined,
      });
      onCreated(created);
    } catch (err) {
      setError(err);
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="text-sm text-gray-600">
        Copy the details from the letter. Afterwards you can record it in your baptismal register from the notice's page.
      </p>
      <ErrorAlert error={error} />
      <Field id="in-sending" label="Parish that sent the notice" required>
        <input
          id="in-sending"
          type="text"
          list="in-sending-options"
          required
          value={form.sendingParishName}
          onChange={set('sendingParishName')}
          className="input"
          placeholder="St. Example Catholic Church"
        />
        <datalist id="in-sending-options">
          {parishNames.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id="in-type" label="What the notice is about" required>
          <select id="in-type" value={form.sacramentType} onChange={set('sacramentType')} className="input">
            {NOTICE_TYPES.map((t) => (
              <option key={t} value={t}>
                {sacramentLabel(t)}
              </option>
            ))}
          </select>
        </Field>
        <Field id="in-date" label={form.sacramentType === 'death' ? 'Date of death' : 'Date'} required>
          <input id="in-date" type="date" required max={todayIso()} value={form.eventDate} onChange={set('eventDate')} className="input" />
        </Field>
      </div>
      <Field id="in-person" label="Name of the person (as written on the notice)" required={!localPerson}>
        <input id="in-person" type="text" value={form.personName} onChange={set('personName')} className="input" />
      </Field>
      {form.sacramentType === 'marriage' && (
        <Field id="in-spouse" label="Name of the spouse">
          <input id="in-spouse" type="text" value={form.spouseName} onChange={set('spouseName')} className="input" />
        </Field>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field id="in-church" label="Church">
          <input id="in-church" type="text" value={form.church} onChange={set('church')} className="input" />
        </Field>
        <Field id="in-minister" label="Minister">
          <input id="in-minister" type="text" value={form.minister} onChange={set('minister')} className="input" />
        </Field>
        <Field id="in-entry" label="Their entry number">
          <input id="in-entry" type="text" value={form.entryNumber} onChange={set('entryNumber')} className="input" />
        </Field>
      </div>
      <PersonPicker
        label="Who is this in our records? (optional, you can do this later)"
        hint="Search our parish's people to find the baptism this notice belongs to."
        selected={localPerson}
        onSelect={setLocalPerson}
      />
      <Field id="in-notes" label="Notes">
        <textarea id="in-notes" rows={2} value={form.notes} onChange={set('notes')} className="input" />
      </Field>
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} className="btn btn-secondary">
          Cancel
        </button>
        <button type="submit" disabled={saving} className="btn btn-primary disabled:opacity-50">
          {saving ? 'Saving...' : 'Save notice'}
        </button>
      </div>
    </form>
  );
}
