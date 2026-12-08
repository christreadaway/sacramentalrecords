import { KeyboardEvent as ReactKeyboardEvent, RefObject, useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import api from '../utils/api';
import { formatDate } from '../utils/dates';
import { useAuth } from '../contexts/AuthContext';
import ErrorBoundary from './ErrorBoundary';
import { NOTIFICATIONS_CHANGED_EVENT } from './notifications/status';
import type { PendingNotificationCounts, QuickSearchResult } from '../types';
import { ROLE_LABELS } from '../types';

interface NavLinkItem {
  name: string;
  href: string;
}
interface NavGroup {
  name: string;
  children: NavLinkItem[];
}
type NavItem = NavLinkItem | NavGroup;

const navigation: NavItem[] = [
  { name: 'Dashboard', href: '/' },
  { name: 'Persons', href: '/persons' },
  {
    name: 'Registers',
    children: [
      { name: 'Baptismal', href: '/registers/baptism' },
      { name: 'First Communion', href: '/registers/first_communion' },
      { name: 'Confirmation', href: '/registers/confirmation' },
      { name: 'Marriage', href: '/registers/marriage' },
      { name: 'Death', href: '/registers/death' },
    ],
  },
  { name: 'Notifications', href: '/notifications' },
  { name: 'Record Requests', href: '/record-requests' },
  {
    name: 'Import',
    children: [
      { name: 'CSV/Excel Import', href: '/import' },
      { name: 'Scan Register Books', href: '/documents' },
      { name: 'Review Scanned Entries', href: '/documents/review' },
    ],
  },
];

const isGroup = (item: NavItem): item is NavGroup => 'children' in item;

function matches(pathname: string, href: string) {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(href + '/');
}

/** The most specific child that matches (so /documents/review does not also light up /documents). */
function activeChildHref(pathname: string, children: NavLinkItem[]): string | null {
  const hits = children.filter((c) => matches(pathname, c.href)).sort((a, b) => b.href.length - a.href.length);
  return hits[0]?.href ?? null;
}

/** Close a pop-up when the user clicks or taps anywhere outside it. */
function useOutsideClose(ref: RefObject<HTMLElement>, open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const handle = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', handle);
    document.addEventListener('touchstart', handle);
    return () => {
      document.removeEventListener('mousedown', handle);
      document.removeEventListener('touchstart', handle);
    };
  }, [ref, open, onClose]);
}

/** Close when keyboard focus moves out of the element (Tab past the last item). */
function closeOnFocusOut(e: React.FocusEvent<HTMLElement>, onClose: () => void) {
  const next = e.relatedTarget as Node | null;
  // relatedTarget is null for mouse clicks in some browsers; outside clicks are handled by useOutsideClose
  if (next && !e.currentTarget.contains(next)) onClose();
}

// ---------------------------------------------------------------------------- dropdown menu

function NavDropdown({
  group,
  open,
  onToggle,
  onClose,
}: {
  group: NavGroup;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const location = useLocation();
  const menuId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const activeHref = activeChildHref(location.pathname, group.children);
  useOutsideClose(wrapperRef, open, onClose);

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key === 'Escape' && open) {
      e.stopPropagation();
      onClose();
      buttonRef.current?.focus();
    }
    if (e.key === 'ArrowDown' && e.target === buttonRef.current && open) {
      e.preventDefault();
      wrapperRef.current?.querySelector<HTMLElement>('a')?.focus();
    }
  };

  return (
    <div ref={wrapperRef} className="relative" onKeyDown={onKeyDown} onBlur={(e) => closeOnFocusOut(e, onClose)}>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={onToggle}
        className={`nav-link flex items-center ${activeHref ? 'nav-link-active' : 'nav-link-inactive'}`}
      >
        {group.name}
        <svg className={`ml-1 h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <ul id={menuId} className="absolute left-0 z-50 mt-2 w-56 rounded-md bg-white py-1 shadow-lg ring-1 ring-black/5">
          {group.children.map((child) => (
            <li key={child.href}>
              <Link
                to={child.href}
                onClick={onClose}
                aria-current={activeHref === child.href ? 'page' : undefined}
                className={`block px-4 py-2 text-sm hover:bg-gray-100 focus:bg-gray-100 focus:outline-none ${
                  activeHref === child.href ? 'font-semibold text-church-navy' : 'text-gray-700'
                }`}
              >
                {child.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------- quick search

function QuickSearch({ variant }: { variant: 'desktop' | 'mobile' }) {
  const navigate = useNavigate();
  const listId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestSeq = useRef(0);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<QuickSearchResult[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  useOutsideClose(wrapperRef, open, close);

  const trimmed = query.trim();

  useEffect(() => {
    if (trimmed.length < 2) {
      setResults([]);
      setStatus('idle');
      return;
    }
    const seq = ++requestSeq.current;
    setStatus('loading');
    const timer = window.setTimeout(() => {
      api
        .quickSearch(trimmed)
        .then((data: QuickSearchResult[]) => {
          if (seq !== requestSeq.current) return;
          setResults(Array.isArray(data) ? data : []);
          setStatus('done');
        })
        .catch(() => {
          if (seq !== requestSeq.current) return;
          setResults([]);
          setStatus('error');
        });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [trimmed]);

  const reset = () => {
    setQuery('');
    setResults([]);
    setOpen(false);
  };

  const goToPerson = (id: string) => {
    reset();
    navigate(`/persons/${id}`);
  };

  const seeAll = () => {
    const q = trimmed;
    reset();
    navigate(`/persons?search=${encodeURIComponent(q)}`);
  };

  const focusables = () => Array.from(wrapperRef.current?.querySelectorAll<HTMLElement>('[data-result]') || []);

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key === 'Escape') {
      if (open) {
        e.stopPropagation();
        setOpen(false);
        inputRef.current?.focus();
      }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const items = focusables();
      if (!items.length) return;
      e.preventDefault();
      setOpen(true);
      const index = items.indexOf(document.activeElement as HTMLElement);
      if (e.key === 'ArrowDown') items[Math.min(items.length - 1, index + 1)]?.focus();
      else if (index <= 0) inputRef.current?.focus();
      else items[index - 1]?.focus();
    }
  };

  const showPanel = open && trimmed.length >= 2;
  const desktop = variant === 'desktop';

  return (
    <div ref={wrapperRef} className={`relative ${desktop ? '' : 'w-full'}`} onKeyDown={onKeyDown} onBlur={(e) => closeOnFocusOut(e, close)}>
      <input
        ref={inputRef}
        type="search"
        autoComplete="off"
        placeholder="Search people..."
        aria-label="Search people by name"
        aria-controls={listId}
        aria-expanded={showPanel}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && trimmed.length >= 2) {
            e.preventDefault();
            if (results.length === 1) goToPerson(results[0].id);
            else seeAll();
          }
        }}
        className={`rounded-md border border-blue-700 bg-blue-900/60 px-3 py-1.5 text-sm text-white placeholder-gray-300 focus:outline-none focus:ring-2 focus:ring-church-gold ${
          desktop ? 'w-48 lg:w-64' : 'w-full py-2 text-base'
        }`}
      />
      {showPanel && (
        <div
          id={listId}
          className={`z-50 mt-1 rounded-md bg-white shadow-lg ring-1 ring-black/5 ${desktop ? 'absolute right-0 w-80' : 'relative w-full'}`}
        >
          <div className="sr-only" role="status" aria-live="polite">
            {status === 'done' ? (results.length ? `${results.length} people found` : 'No matches') : ''}
          </div>
          {status === 'loading' && <p className="px-4 py-3 text-sm text-gray-500">Searching...</p>}
          {status === 'error' && <p className="px-4 py-3 text-sm text-red-700">Search is not working right now. Please try again in a moment.</p>}
          {status === 'done' && results.length === 0 && (
            <div className="px-4 py-3 text-sm text-gray-600">
              <p className="font-medium text-gray-800">No matches</p>
              <p className="mt-1">Check the spelling, or try just the last name.</p>
            </div>
          )}
          {status === 'done' && results.length > 0 && (
            <ul className="max-h-72 overflow-auto py-1">
              {results.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    data-result
                    onClick={() => goToPerson(r.id)}
                    className="block w-full px-4 py-2 text-left hover:bg-gray-100 focus:bg-gray-100 focus:outline-none"
                  >
                    <span className="block font-medium text-gray-900">{r.name}</span>
                    <span className="block text-sm text-gray-500">
                      {[r.dateOfBirth && `Born ${formatDate(r.dateOfBirth)}`, r.baptismDate && `Baptized ${formatDate(r.baptismDate)}`, r.baptismChurch]
                        .filter(Boolean)
                        .join(' · ') || 'No dates recorded'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {(status === 'done' || status === 'error') && (
            <div className="border-t border-gray-100 py-1">
              <button
                type="button"
                data-result
                onClick={seeAll}
                className="block w-full px-4 py-2 text-left text-sm font-medium text-church-navy hover:bg-gray-100 focus:bg-gray-100 focus:outline-none"
              >
                See all matching people
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------- user menu

function UserMenu({ open, onToggle, onClose }: { open: boolean; onToggle: () => void; onClose: () => void }) {
  const { user, parish, logout } = useAuth();
  const menuId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useOutsideClose(wrapperRef, open, onClose);
  const roleLabel = user ? ROLE_LABELS[user.role] || user.role : '';

  return (
    <div
      ref={wrapperRef}
      className="relative"
      onBlur={(e) => closeOnFocusOut(e, onClose)}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          onClose();
          buttonRef.current?.focus();
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={onToggle}
        className="flex items-center gap-2 rounded-md px-2 py-1 text-sm text-gray-200 hover:bg-blue-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-church-gold"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-church-gold text-xs font-bold text-church-navy" aria-hidden="true">
          {user?.firstName?.[0]}
          {user?.lastName?.[0]}
        </span>
        <span className="hidden text-left leading-tight lg:block">
          <span className="block font-medium text-white">
            {user?.firstName} {user?.lastName}
          </span>
          <span className="block text-xs text-blue-200">{roleLabel}</span>
        </span>
        <span className="sr-only lg:hidden">
          Account menu for {user?.firstName} {user?.lastName}
        </span>
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <div id={menuId} className="absolute right-0 z-50 mt-1 w-64 rounded-md bg-white shadow-lg ring-1 ring-black/5">
          <div className="border-b px-4 py-3">
            <p className="text-sm font-medium text-gray-900">
              {user?.firstName} {user?.lastName}
            </p>
            <p className="truncate text-xs text-gray-500">{user?.email}</p>
            <p className="mt-1 text-xs text-gray-500">
              {roleLabel}
              {parish?.name ? `, ${parish.name}` : ''}
            </p>
          </div>
          <ul className="py-1">
            <li>
              <Link to="/settings" onClick={onClose} className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 focus:bg-gray-100 focus:outline-none">
                Parish Settings
              </Link>
            </li>
            <li>
              <Link to="/help" onClick={onClose} className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 focus:bg-gray-100 focus:outline-none">
                Help
              </Link>
            </li>
            <li>
              <button
                type="button"
                onClick={logout}
                className="block w-full px-4 py-2 text-left text-sm font-medium text-red-700 hover:bg-gray-100 focus:bg-gray-100 focus:outline-none"
              >
                Sign out
              </button>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------- layout

export default function Layout() {
  const location = useLocation();
  const { user, parish, logout, idleSecondsLeft } = useAuth();
  const [pendingCount, setPendingCount] = useState<PendingNotificationCounts>({ outgoing: 0, incoming: 0 });
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuId = useId();
  const closeMenus = useCallback(() => setOpenMenu(null), []);
  const closeUserMenu = useCallback(() => setOpenMenu((m) => (m === 'user' ? null : m)), []);

  // Pending notice counts for the badge: on every page change, every minute, and after notice actions
  const refreshCounts = useCallback(() => {
    api
      .getPendingNotificationCount()
      .then((data: PendingNotificationCounts) => setPendingCount({ outgoing: Number(data?.outgoing) || 0, incoming: Number(data?.incoming) || 0 }))
      .catch(() => {
        // a missed badge update is not worth interrupting anyone; the next one will try again
      });
  }, []);

  useEffect(() => {
    refreshCounts();
  }, [location.pathname, refreshCounts]);

  useEffect(() => {
    const timer = window.setInterval(refreshCounts, 60_000);
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, refreshCounts);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, refreshCounts);
    };
  }, [refreshCounts]);

  // Every navigation closes open menus
  useEffect(() => {
    setOpenMenu(null);
    setMobileMenuOpen(false);
  }, [location.pathname, location.search]);

  const totalPending = pendingCount.outgoing + pendingCount.incoming;
  const roleLabel = user ? ROLE_LABELS[user.role] || user.role : '';

  const badge = () =>
    totalPending > 0 ? (
      <>
        <span
          className="ml-1.5 inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white"
          aria-hidden="true"
        >
          {totalPending}
        </span>
        <span className="sr-only"> ({totalPending} need attention)</span>
      </>
    ) : null;

  return (
    <div className="flex min-h-screen flex-col bg-gray-100">
      <a
        href="#main-content"
        className="sr-only z-50 rounded bg-white px-4 py-2 text-church-navy focus:not-sr-only focus:absolute focus:left-2 focus:top-2"
      >
        Skip to main content
      </a>

      <header className="bg-church-navy shadow-lg no-print">
        {/* Top row: name of the app and parish, search, account */}
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-16 items-center justify-between gap-4">
            <Link to="/" className="flex min-w-0 items-center rounded focus:outline-none focus:ring-2 focus:ring-church-gold">
              <svg className="h-8 w-8 flex-shrink-0 text-church-gold" viewBox="0 0 100 100" fill="none" aria-hidden="true">
                <rect width="100" height="100" rx="10" fill="currentColor" fillOpacity="0.2" />
                <path d="M50 15 L50 85 M30 35 L70 35" stroke="currentColor" strokeWidth="8" strokeLinecap="round" />
              </svg>
              <span className="ml-2 min-w-0">
                <span className="block text-base font-semibold leading-tight text-white sm:text-lg">Sacramental Records</span>
                {parish?.name && <span className="block truncate text-xs leading-tight text-blue-200">{parish.name}</span>}
              </span>
            </Link>

            <div className="hidden items-center gap-3 md:flex">
              <QuickSearch variant="desktop" />
              <Link
                to="/help"
                className="rounded-md px-2 py-1 text-sm text-gray-200 hover:bg-blue-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-church-gold"
              >
                Help
              </Link>
              <UserMenu
                open={openMenu === 'user'}
                onToggle={() => setOpenMenu((m) => (m === 'user' ? null : 'user'))}
                onClose={closeUserMenu}
              />
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((o) => !o)}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls={mobileMenuId}
              className="relative rounded-md p-2 text-gray-200 hover:text-white focus:outline-none focus:ring-2 focus:ring-church-gold md:hidden"
            >
              <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                {mobileMenuOpen ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                )}
              </svg>
              {totalPending > 0 && !mobileMenuOpen && (
                <span className="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-red-500" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Second row: main navigation (tablet and desktop) */}
        <nav aria-label="Main" className="hidden border-t border-white/10 md:block">
          <div className="mx-auto flex h-12 max-w-7xl items-center gap-1 px-4 sm:px-6 lg:px-8">
            {navigation.map((item) =>
              isGroup(item) ? (
                <NavDropdown
                  key={item.name}
                  group={item}
                  open={openMenu === item.name}
                  onToggle={() => setOpenMenu((m) => (m === item.name ? null : item.name))}
                  onClose={closeMenus}
                />
              ) : (
                <Link
                  key={item.name}
                  to={item.href}
                  aria-current={matches(location.pathname, item.href) ? 'page' : undefined}
                  className={`nav-link inline-flex items-center ${matches(location.pathname, item.href) ? 'nav-link-active' : 'nav-link-inactive'}`}
                >
                  {item.name}
                  {item.href === '/notifications' && badge()}
                </Link>
              )
            )}
          </div>
        </nav>

        {/* Phone menu */}
        {mobileMenuOpen && (
          <div id={mobileMenuId} className="border-t border-white/10 bg-blue-900 md:hidden">
            <div className="space-y-1 px-3 pb-4 pt-3">
              <QuickSearch variant="mobile" />
              <nav aria-label="Main" className="pt-2">
                {navigation.map((item) =>
                  isGroup(item) ? (
                    <div key={item.name} className="pt-2">
                      <p className="px-3 py-1 text-xs font-semibold uppercase tracking-wide text-blue-300">{item.name}</p>
                      {item.children.map((child) => {
                        const active = activeChildHref(location.pathname, item.children) === child.href;
                        return (
                          <Link
                            key={child.href}
                            to={child.href}
                            aria-current={active ? 'page' : undefined}
                            className={`block rounded px-6 py-2 text-base ${active ? 'bg-blue-950 text-church-gold' : 'text-gray-200 hover:bg-blue-800'}`}
                          >
                            {child.name}
                          </Link>
                        );
                      })}
                    </div>
                  ) : (
                    <Link
                      key={item.name}
                      to={item.href}
                      aria-current={matches(location.pathname, item.href) ? 'page' : undefined}
                      className={`flex items-center rounded px-3 py-2 text-base font-medium ${
                        matches(location.pathname, item.href) ? 'bg-blue-950 text-church-gold' : 'text-gray-200 hover:bg-blue-800'
                      }`}
                    >
                      {item.name}
                      {item.href === '/notifications' && badge()}
                    </Link>
                  )
                )}
              </nav>
              <div className="mt-3 border-t border-white/10 pt-3">
                <div className="px-3 py-2">
                  <p className="text-sm font-medium text-white">
                    {user?.firstName} {user?.lastName}
                  </p>
                  <p className="text-xs text-blue-200">
                    {roleLabel}
                    {parish?.name ? `, ${parish.name}` : ''}
                  </p>
                </div>
                <Link to="/settings" className="block rounded px-3 py-2 text-base text-gray-200 hover:bg-blue-800">
                  Parish Settings
                </Link>
                <Link to="/help" className="block rounded px-3 py-2 text-base text-gray-200 hover:bg-blue-800">
                  Help
                </Link>
                <button type="button" onClick={logout} className="block w-full rounded px-3 py-2 text-left text-base font-medium text-red-200 hover:bg-blue-800">
                  Sign out
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {idleSecondsLeft !== null && (
        <div role="alert" className="border-b border-yellow-300 bg-yellow-50 no-print">
          <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-3 text-sm text-yellow-900 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
            <p>
              For privacy, you will be signed out in about {Math.max(1, Math.ceil(idleSecondsLeft / 60))} minute
              {Math.ceil(idleSecondsLeft / 60) > 1 ? 's' : ''} because the app has not been used. Anything you have not saved will be lost.
            </p>
            <button type="button" className="btn btn-primary whitespace-nowrap py-1.5">
              Stay signed in
            </button>
          </div>
        </div>
      )}

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 focus:outline-none sm:px-6 lg:px-8">
        <ErrorBoundary variant="page" resetKey={location.pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>

      <footer className="mt-auto border-t bg-white no-print">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-4 text-sm text-gray-500 sm:flex-row sm:px-6 lg:px-8">
          <p>Sacramental Records &copy; {new Date().getFullYear()}</p>
          <p>
            <Link to="/help" className="text-church-navy hover:underline">
              Help and reporting a problem
            </Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
