import { useState, useEffect } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import api from '../utils/api';
import { useAuth } from '../contexts/AuthContext';
import type { QuickSearchResult } from '../types';

const navigation = [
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
      { name: 'Document Scanning', href: '/documents' },
      { name: 'Review Queue', href: '/documents/review' },
    ],
  },
];

export default function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, parish, logout } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<QuickSearchResult[]>([]);
  const [showResults, setShowResults] = useState(false);
  const [pendingCount, setPendingCount] = useState({ outgoing: 0, incoming: 0 });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);

  useEffect(() => {
    api.getPendingNotificationCount().then(setPendingCount).catch(console.error);
  }, []);

  useEffect(() => {
    if (searchQuery.length >= 2) {
      api.quickSearch(searchQuery).then((results: QuickSearchResult[]) => {
        setSearchResults(results);
        setShowResults(true);
      }).catch(console.error);
    } else {
      setSearchResults([]);
      setShowResults(false);
    }
  }, [searchQuery]);

  const handleSelectPerson = (personId: string) => {
    setSearchQuery('');
    setShowResults(false);
    navigate(`/persons/${personId}`);
  };

  const isActive = (href: string) => {
    if (href === '/') return location.pathname === '/';
    return location.pathname.startsWith(href);
  };

  const totalPending = pendingCount.outgoing + pendingCount.incoming;

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-gray-100">
      {/* Navigation */}
      <nav className="bg-church-navy shadow-lg no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            {/* Logo and title */}
            <div className="flex items-center">
              <Link to="/" className="flex items-center">
                <svg className="h-8 w-8 text-church-gold" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <rect width="100" height="100" rx="10" fill="currentColor" fillOpacity="0.2"/>
                  <path d="M50 15 L50 85 M30 35 L70 35" stroke="currentColor" strokeWidth="8" strokeLinecap="round"/>
                </svg>
                <div className="ml-2 hidden sm:block">
                  <span className="text-white text-lg font-semibold block leading-tight">
                    Sacramental Records
                  </span>
                  {parish && (
                    <span className="text-blue-300 text-xs block leading-tight">
                      {parish.name}
                    </span>
                  )}
                </div>
              </Link>
            </div>

            {/* Desktop navigation */}
            <div className="hidden md:flex items-center space-x-1">
              {navigation.map((item) =>
                item.children ? (
                  <div key={item.name} className="relative group">
                    <button className={`nav-link nav-link-inactive flex items-center`}>
                      {item.name}
                      <svg className="ml-1 h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                      </svg>
                    </button>
                    <div className="absolute left-0 mt-2 w-48 bg-white rounded-md shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-50">
                      <div className="py-1">
                        {item.children.map((child) => (
                          <Link
                            key={child.href}
                            to={child.href}
                            className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                          >
                            {child.name}
                          </Link>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <Link
                    key={item.name}
                    to={item.href}
                    className={`nav-link ${
                      isActive(item.href) ? 'nav-link-active' : 'nav-link-inactive'
                    } ${item.name === 'Notifications' && totalPending > 0 ? 'relative' : ''}`}
                  >
                    {item.name}
                    {item.name === 'Notifications' && totalPending > 0 && (
                      <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs rounded-full h-5 w-5 flex items-center justify-center">
                        {totalPending}
                      </span>
                    )}
                  </Link>
                )
              )}
            </div>

            {/* Right side: search + user menu */}
            <div className="hidden md:flex items-center gap-3">
              {/* Search */}
              <div className="relative">
                <input
                  type="text"
                  placeholder="Search persons..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onFocus={() => searchQuery.length >= 2 && setShowResults(true)}
                  onBlur={() => setTimeout(() => setShowResults(false), 200)}
                  className="w-48 px-3 py-1.5 rounded-md bg-blue-800 text-white placeholder-gray-300 border border-blue-700 focus:outline-none focus:ring-2 focus:ring-church-gold text-sm"
                />
                {showResults && searchResults.length > 0 && (
                  <div className="absolute right-0 mt-1 w-80 bg-white rounded-md shadow-lg z-50">
                    <ul className="py-1 max-h-64 overflow-auto">
                      {searchResults.map((result) => (
                        <li
                          key={result.id}
                          onClick={() => handleSelectPerson(result.id)}
                          className="px-4 py-2 hover:bg-gray-100 cursor-pointer"
                        >
                          <div className="font-medium text-gray-900">{result.name}</div>
                          <div className="text-sm text-gray-500">
                            DOB: {new Date(result.dateOfBirth).toLocaleDateString()}
                            {result.baptismChurch && ` | Baptized: ${result.baptismChurch}`}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* User menu */}
              <div className="relative">
                <button
                  onClick={() => setShowUserMenu(!showUserMenu)}
                  onBlur={() => setTimeout(() => setShowUserMenu(false), 200)}
                  className="flex items-center gap-2 text-sm text-gray-200 hover:text-white px-2 py-1 rounded-md hover:bg-blue-800"
                >
                  <div className="h-7 w-7 bg-church-gold rounded-full flex items-center justify-center text-church-navy font-bold text-xs">
                    {user?.firstName?.[0]}{user?.lastName?.[0]}
                  </div>
                  <span className="hidden lg:inline">{user?.firstName}</span>
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                {showUserMenu && (
                  <div className="absolute right-0 mt-1 w-56 bg-white rounded-md shadow-lg z-50">
                    <div className="px-4 py-3 border-b">
                      <p className="text-sm font-medium text-gray-900">{user?.firstName} {user?.lastName}</p>
                      <p className="text-xs text-gray-500">{user?.email}</p>
                      <p className="text-xs text-gray-400 mt-0.5">{parish?.name}</p>
                    </div>
                    <div className="py-1">
                      <Link to="/setup" className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100">
                        Parish Settings
                      </Link>
                      <button onClick={handleLogout}
                        className="block w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-gray-100">
                        Sign Out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Mobile menu button */}
            <div className="md:hidden">
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="text-gray-300 hover:text-white p-2"
              >
                <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  {mobileMenuOpen ? (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  ) : (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                  )}
                </svg>
              </button>
            </div>
          </div>
        </div>

        {/* Mobile menu */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-blue-800">
            <div className="px-2 pt-2 pb-3 space-y-1">
              {navigation.map((item) =>
                item.children ? (
                  <div key={item.name}>
                    <div className="text-gray-400 px-3 py-2 text-sm font-medium">{item.name}</div>
                    {item.children.map((child) => (
                      <Link
                        key={child.href}
                        to={child.href}
                        onClick={() => setMobileMenuOpen(false)}
                        className="block px-6 py-2 text-base text-gray-300 hover:bg-blue-700"
                      >
                        {child.name}
                      </Link>
                    ))}
                  </div>
                ) : (
                  <Link
                    key={item.name}
                    to={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`block px-3 py-2 text-base font-medium ${
                      isActive(item.href)
                        ? 'text-church-gold bg-blue-900'
                        : 'text-gray-300 hover:bg-blue-700'
                    }`}
                  >
                    {item.name}
                  </Link>
                )
              )}
              {/* Mobile user info + logout */}
              <div className="border-t border-blue-700 mt-3 pt-3">
                <div className="px-3 py-2">
                  <p className="text-sm text-gray-300">{user?.firstName} {user?.lastName}</p>
                  <p className="text-xs text-gray-400">{user?.email}</p>
                </div>
                <button onClick={handleLogout}
                  className="block w-full text-left px-3 py-2 text-base text-red-300 hover:bg-blue-700">
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        )}
      </nav>

      {/* Main content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Outlet />
      </main>

      {/* Footer */}
      <footer className="bg-white border-t mt-auto no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <p className="text-center text-sm text-gray-500">
            Sacramental Records Management System &copy; {new Date().getFullYear()}
          </p>
        </div>
      </footer>
    </div>
  );
}
