import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { clientLog } from '../utils/logger';

export default function NotFound() {
  const location = useLocation();

  useEffect(() => {
    clientLog.warn('Page not found');
  }, [location.pathname]);

  return (
    <div className="mx-auto max-w-xl py-12 text-center">
      <p className="text-sm font-semibold uppercase tracking-wide text-church-navy">Page not found</p>
      <h1 className="mt-2 text-2xl font-bold text-gray-900">We could not find that page</h1>
      <p className="mt-4 text-gray-700">
        The address may have been typed incorrectly, or the page may have moved. Nothing has been changed or lost.
      </p>
      <p className="mt-2 break-all text-sm text-gray-500">
        Address: <span className="font-mono">{location.pathname}</span>
      </p>
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        <Link to="/" className="btn btn-primary">
          Go to the dashboard
        </Link>
        <Link to="/persons" className="btn btn-secondary">
          Find a person
        </Link>
        <Link to="/help" className="btn btn-secondary">
          Help
        </Link>
      </div>
    </div>
  );
}
