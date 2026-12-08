// Parish Settings (route /settings; the old /setup address redirects here).
import { ReactNode, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import ParishDetailsSection from '../components/settings/ParishDetailsSection';
import StaffSection from '../components/settings/StaffSection';
import BackupSection from '../components/settings/BackupSection';
import PasswordSection from '../components/settings/PasswordSection';

const SECTIONS = [
  { id: 'details', label: 'Parish details' },
  { id: 'staff', label: 'Staff' },
  { id: 'backups', label: 'Backups' },
  { id: 'account', label: 'Your account' },
];

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="card scroll-mt-4" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="mb-4 text-lg font-semibold text-gray-900">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function ParishSetup() {
  const { parish, isAdmin, user } = useAuth();
  const location = useLocation();

  // /settings#backups (from the Help page) scrolls to that section
  useEffect(() => {
    if (!location.hash) return;
    const el = document.getElementById(location.hash.slice(1));
    el?.scrollIntoView({ block: 'start' });
  }, [location.hash]);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Parish Settings</h1>
        <p className="mt-1 text-gray-600">
          {parish?.name ? `${parish.name}. ` : ''}
          {isAdmin
            ? 'As an administrator you can change the parish details, manage staff, and download backups.'
            : 'Some settings can only be changed by a parish administrator.'}
        </p>
      </div>

      <nav aria-label="Settings sections" className="card py-4">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="text-church-navy hover:underline">
                {s.label}
              </a>
            </li>
          ))}
          {(isAdmin || user?.role === 'pastor') && (
            <li>
              <Link to="/history" className="text-church-navy hover:underline">
                Change history
              </Link>
            </li>
          )}
          <li>
            <Link to="/help" className="text-church-navy hover:underline">
              Help
            </Link>
          </li>
        </ul>
      </nav>

      <Section id="details" title="Parish details">
        <ParishDetailsSection />
      </Section>

      <Section id="staff" title="Staff">
        <StaffSection />
      </Section>

      <Section id="backups" title="Backups">
        <BackupSection />
      </Section>

      <Section id="account" title="Your account">
        <PasswordSection />
      </Section>

      <section className="card bg-blue-50" aria-labelledby="settings-help-title">
        <h2 id="settings-help-title" className="font-semibold text-blue-900">
          Need help?
        </h2>
        <p className="mt-1 text-sm text-blue-900">
          The <Link to="/help" className="font-medium underline">Help page</Link> explains each register, how notices to other parishes work,
          and how to report a problem.
        </p>
      </section>
    </div>
  );
}
