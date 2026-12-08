// What the secretary sees right after recording one or more register entries:
// the entry numbers, any warnings from the server, and the notices that were created.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../utils/api';
import { SuccessAlert, WarningAlert, sacramentLabel } from '../ui';
import { REGISTER_TITLES } from './labels';
import type { Notification } from '../../types';

export interface SavedEntrySummary {
  id: string;
  sacramentType: string;
  entryNumber: string;
}

interface EntrySavedPanelProps {
  personId: string;
  personName: string;
  entries: SavedEntrySummary[];
  warnings: string[];
  notificationIds: string[];
  /** Where the notices go, for the explanation (e.g. the church of baptism). */
  noticeRecipient?: string | null;
  onRecordAnother: () => void;
}

function registerFor(type: string): string {
  return type === 'profession_of_faith' ? REGISTER_TITLES.baptism : REGISTER_TITLES[type] || 'register';
}

export default function EntrySavedPanel({
  personId,
  personName,
  entries,
  warnings,
  notificationIds,
  noticeRecipient,
  onRecordAnother,
}: EntrySavedPanelProps) {
  // Look up where each notice goes, so the message can name the parishes
  const [notices, setNotices] = useState<Notification[] | null>(null);
  const idsKey = notificationIds.join(',');
  useEffect(() => {
    if (notificationIds.length === 0) return;
    let cancelled = false;
    Promise.all(notificationIds.map((id) => api.getNotification(id) as Promise<Notification>))
      .then((list) => {
        if (!cancelled) setNotices(list);
      })
      .catch(() => {
        if (!cancelled) setNotices(null);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey]);

  const several = notificationIds.length > 1;

  return (
    <div className="space-y-4">
      <SuccessAlert>
        <p className="text-base font-medium">
          {entries.length === 1 ? 'The entry was recorded.' : `${entries.length} entries were recorded.`}
        </p>
        <ul className="mt-2 space-y-1">
          {entries.map((e) => (
            <li key={e.id}>
              {sacramentLabel(e.sacramentType)} for {personName} is entry <span className="font-semibold">{e.entryNumber}</span> in the{' '}
              {registerFor(e.sacramentType)}.
            </li>
          ))}
        </ul>
      </SuccessAlert>

      {notificationIds.length > 0 && (
        <div role="status" className="rounded-md border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
          <p className="font-medium">
            {several
              ? `${notificationIds.length} notices were created, one for each parish of baptism.`
              : `A notice was created for the parish of baptism${!notices && noticeRecipient ? ` (${noticeRecipient})` : ''}.`}
          </p>
          {notices && notices.length > 0 && (
            <ul className="mt-1 list-disc pl-5">
              {notices.map((n) => (
                <li key={n.id}>
                  <Link to={`/notifications/${n.id}`} className="underline">
                    To {n.receivingParishName || 'the parish of baptism'}
                  </Link>
                  {n.personName && ` (about ${n.personName})`}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1">
            The parish that keeps the baptismal record needs {several ? 'these notices' : 'it'} to note this in its register.{' '}
            {several ? 'They are' : 'It is'} waiting in Notifications until you send {several ? 'them' : 'it'}.
          </p>
          <p className="mt-2">
            {!several ? (
              <Link to={`/notifications/${notificationIds[0]}`} className="font-medium underline">
                Open the notice
              </Link>
            ) : (
              <Link to="/notifications" className="font-medium underline">
                Open Notifications
              </Link>
            )}
          </p>
        </div>
      )}

      {warnings.map((w, i) => (
        <WarningAlert key={i}>{w}</WarningAlert>
      ))}

      <div className="flex flex-col gap-3 sm:flex-row">
        <Link to={`/persons/${personId}`} className="btn btn-primary text-center">
          Go to {personName}'s record
        </Link>
        <button type="button" onClick={onRecordAnother} className="btn btn-secondary">
          Record another sacrament
        </button>
      </div>
    </div>
  );
}
