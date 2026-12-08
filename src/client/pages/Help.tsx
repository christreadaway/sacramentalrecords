import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../utils/api';
import { buildDebugReport, clientLog } from '../utils/logger';
import { useAuth } from '../contexts/AuthContext';
import { CopyableText, copyToClipboard } from '../components/settings/CopyText';
import type { ServerInfo } from '../types';

const REGISTERS: { name: string; href: string; text: string }[] = [
  {
    name: 'Baptismal register',
    href: '/registers/baptism',
    text:
      'The most important book. Every baptism celebrated here, and receptions into full communion. Later sacraments (confirmation, marriage, declarations of nullity, death) are written in the margin of the baptism entry as notations, so this register is where other parishes and marriage preparation look first.',
  },
  {
    name: 'First Communion register',
    href: '/registers/first_communion',
    text: 'Children (and adults) who received First Holy Communion here, with where they were baptized.',
  },
  {
    name: 'Confirmation register',
    href: '/registers/confirmation',
    text: 'Confirmations celebrated here, with the confirmation name, sponsor and minister. If the person was baptized elsewhere, the app prepares a notice for their parish of baptism.',
  },
  {
    name: 'Marriage register',
    href: '/registers/marriage',
    text: 'Marriages celebrated here, with witnesses and any dispensation. Notices go to the parish of baptism of each Catholic spouse.',
  },
  {
    name: 'Death register',
    href: '/registers/death',
    text: 'Funerals and deaths of parishioners, with burial details. A notice goes to the parish of baptism so their baptismal entry can be closed.',
  },
];

const SECTIONS = [
  { id: 'registers', label: 'The registers' },
  { id: 'notices', label: 'Notices to other parishes' },
  { id: 'requests', label: 'Record requests' },
  { id: 'safety', label: 'Keeping records safe' },
  { id: 'problems', label: 'Reporting a problem' },
];

export default function Help() {
  const { isAdmin } = useAuth();
  const [building, setBuilding] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [missing, setMissing] = useState<string[]>([]);

  const handleDebugReport = async () => {
    setBuilding(true);
    setCopyStatus('idle');
    const problems: string[] = [];
    let serverInfo: ServerInfo | undefined;
    let serverEntries: unknown[] = [];
    try {
      serverInfo = await api.getServerInfo();
    } catch {
      problems.push('Server details could not be read (the server may not be running).');
    }
    if (isAdmin) {
      try {
        const recent = await api.getRecentServerLogs(100);
        serverEntries = Array.isArray(recent?.entries) ? recent.entries : [];
      } catch {
        problems.push('The server log could not be read.');
      }
    }
    const text = buildDebugReport({ appVersion: serverInfo?.appVersion, serverInfo, serverEntries });
    clientLog.info('Debug report built', { context: { serverEntries: serverEntries.length } });
    setReport(text);
    setMissing(problems);
    const ok = await copyToClipboard(text);
    setCopyStatus(ok ? 'copied' : 'failed');
    setBuilding(false);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Help</h1>
        <p className="mt-1 text-gray-600">A short guide to the app, and what to do when something goes wrong.</p>
      </div>

      <nav aria-label="On this page" className="card py-4">
        <p className="text-sm font-medium text-gray-700">On this page</p>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="text-church-navy underline-offset-2 hover:underline">
                {s.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <section id="registers" className="card scroll-mt-4" aria-labelledby="registers-title">
        <h2 id="registers-title" className="text-lg font-semibold text-gray-900">
          The registers
        </h2>
        <p className="mt-2 text-gray-700">
          The app keeps the same five books your parish has always kept. Each entry gets an entry number (for example
          2025-BAP-012) just like a line in the paper book. Every person has one record that gathers all their
          sacraments, so you can see a person's whole sacramental life on one page.
        </p>
        <dl className="mt-4 space-y-4">
          {REGISTERS.map((r) => (
            <div key={r.href}>
              <dt className="font-medium text-gray-900">
                <Link to={r.href} className="text-church-navy hover:underline">
                  {r.name}
                </Link>
              </dt>
              <dd className="mt-1 text-sm text-gray-700">{r.text}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-sm text-gray-700">
          To add an entry, open the person (or add them under <Link to="/persons" className="text-church-navy underline">Persons</Link>), then
          choose the sacrament to record. Mistakes can be corrected later; every change is kept in a history.
        </p>
      </section>

      <section id="notices" className="card scroll-mt-4" aria-labelledby="notices-title">
        <h2 id="notices-title" className="text-lg font-semibold text-gray-900">
          Notices to other parishes
        </h2>
        <p className="mt-2 text-gray-700">
          Church law asks that the parish of baptism be told about a later confirmation, marriage, declaration of
          nullity or death, so it can write a notation next to the baptism entry. The app prepares these notices for
          you whenever you record one of these for someone baptized somewhere else.
        </p>
        <h3 className="mt-4 font-medium text-gray-900">Notices you send (Outgoing)</h3>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-gray-700">
          <li>
            Open <Link to="/notifications" className="text-church-navy underline">Notifications</Link>. Notices marked
            "Waiting to be sent" need your attention.
          </li>
          <li>If the other parish does not use this app, print the letter and mail it, then click "Mark as sent".</li>
          <li>If the other parish also uses this app, click "Mark as sent" and it appears in their Incoming list.</li>
          <li>When a paper-mail parish writes back to confirm, open the notice and record their confirmation.</li>
        </ol>
        <h3 className="mt-4 font-medium text-gray-900">Notices you receive (Incoming)</h3>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-gray-700">
          <li>Notices from parishes that use this app appear under Incoming. For a letter that came by mail, click "Log a notice that arrived by mail".</li>
          <li>Find the person's baptism entry (the notice shows their name, birth date, parents and baptism date).</li>
          <li>Click "Record in our baptismal register" and pick the person. The app writes a dated notation on their record.</li>
          <li>If the baptism is only in your old paper book, write the notation there and mark the notice as recorded.</li>
        </ol>
      </section>

      <section id="requests" className="card scroll-mt-4" aria-labelledby="requests-title">
        <h2 id="requests-title" className="text-lg font-semibold text-gray-900">
          Record requests
        </h2>
        <p className="mt-2 text-gray-700">
          Use <Link to="/record-requests" className="text-church-navy underline">Record Requests</Link> to ask another
          parish for a copy of a record (for example a baptism certificate for marriage preparation), or to answer a
          request another parish sent you. If a parish is not using the app yet, you can invite them and send them the
          invitation link.
        </p>
      </section>

      <section id="safety" className="card scroll-mt-4" aria-labelledby="safety-title">
        <h2 id="safety-title" className="text-lg font-semibold text-gray-900">
          Keeping records safe
        </h2>
        <ul className="mt-2 list-disc space-y-2 pl-5 text-gray-700">
          <li>
            <strong>Back up often.</strong> A parish administrator can download a backup in{' '}
            <Link to="/settings#backups" className="text-church-navy underline">Parish Settings</Link>. Keep the file somewhere
            other than this computer (a USB drive kept in the safe, or the diocese's storage). If this computer fails, the
            backup is what saves your registers.
          </li>
          <li>
            <strong>Sign out when you leave.</strong> For privacy the app signs out by itself after 30 minutes without use.
            Anything not yet saved is lost, so save before stepping away.
          </li>
          <li>
            <strong>Everyone gets their own account.</strong> An administrator can invite staff in Parish Settings. Please
            do not share a password.
          </li>
        </ul>
      </section>

      <section id="problems" className="card scroll-mt-4" aria-labelledby="problems-title">
        <h2 id="problems-title" className="text-lg font-semibold text-gray-900">
          Reporting a problem
        </h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-gray-700">
          <li>Write down what you were doing and what you expected to happen.</li>
          <li>If an error message showed a reference code, include it.</li>
          <li>Click "Copy debug report" below and paste it into your message.</li>
          <li>Send it to whoever looks after this app for your parish. The report can also be pasted straight into Claude Code.</li>
        </ol>
        <p className="mt-3 text-sm text-gray-700">
          The debug report lists the pages that were used, error messages, and technical facts about this computer and
          the server. It contains no names, dates of birth or other details from your records.
          {isAdmin
            ? ' Because you are an administrator, it also includes the most recent entries from the server log.'
            : ' A parish administrator can make a fuller report that includes the server log.'}
        </p>
        <p className="mt-2 text-sm text-gray-700">
          The server also keeps detailed logs in the <span className="font-mono">logs/</span> folder of the app on the
          computer that runs it. Whoever supports you may ask for those files.
        </p>

        <div className="mt-4">
          <button type="button" className="btn btn-primary" onClick={handleDebugReport} disabled={building}>
            {building ? 'Preparing report...' : 'Copy debug report'}
          </button>
          <p className="mt-2 min-h-[1.25rem] text-sm" role="status" aria-live="polite">
            {copyStatus === 'copied' && <span className="text-green-700">The debug report was copied. Paste it into your message.</span>}
            {copyStatus === 'failed' && (
              <span className="text-gray-700">This computer would not let the app copy automatically. Use the Copy button below, or select the text and copy it.</span>
            )}
          </p>
          {missing.length > 0 && (
            <ul className="mt-1 list-disc pl-5 text-sm text-yellow-900">
              {missing.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
          {report && (
            <div className="mt-3">
              <CopyableText label="Debug report" value={report} multiline copyLabel="Copy again" />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
