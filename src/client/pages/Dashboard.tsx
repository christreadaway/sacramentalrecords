import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../utils/api';
import type { DashboardStats } from '../types';
import { SACRAMENT_LABELS, STATUS_LABELS } from '../types';

export default function Dashboard() {
  const navigate = useNavigate();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getDashboardStats()
      .then((data: DashboardStats) => {
        setStats(data);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-church-navy"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="card bg-red-50 border border-red-200">
        <h2 className="text-lg font-semibold text-red-700">Error Loading Dashboard</h2>
        <p className="text-red-600 mt-2">{error}</p>
        {error.includes('No parish configured') && (
          <Link to="/setup" className="btn btn-primary mt-4 inline-block">
            Set Up Parish
          </Link>
        )}
      </div>
    );
  }

  if (!stats?.parish) {
    return (
      <div className="card text-center py-12">
        <svg className="mx-auto h-16 w-16 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
        </svg>
        <h2 className="mt-4 text-xl font-semibold text-gray-900">Welcome to Sacramental Records</h2>
        <p className="mt-2 text-gray-600">Please set up your parish to get started.</p>
        <Link to="/setup" className="btn btn-primary mt-6 inline-block">
          Set Up Parish
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Parish header */}
      <div className="card bg-gradient-to-r from-church-navy to-blue-800 text-white">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">{stats.parish.name}</h1>
            <p className="text-blue-200">{stats.parish.diocese}</p>
          </div>
          <Link to="/setup" className="text-blue-200 hover:text-white text-sm">
            Edit Parish Info
          </Link>
        </div>
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <button
          onClick={() => navigate('/persons/new')}
          className="card hover:shadow-lg transition-shadow text-left group"
        >
          <div className="flex items-center">
            <div className="p-3 rounded-full bg-blue-100 text-blue-600 group-hover:bg-blue-200">
              <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
              </svg>
            </div>
            <span className="ml-3 font-medium text-gray-900">New Person</span>
          </div>
        </button>

        <button
          onClick={() => navigate('/sacraments/new')}
          className="card hover:shadow-lg transition-shadow text-left group"
        >
          <div className="flex items-center">
            <div className="p-3 rounded-full bg-green-100 text-green-600 group-hover:bg-green-200">
              <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <span className="ml-3 font-medium text-gray-900">Record Sacrament</span>
          </div>
        </button>

        <button
          onClick={() => navigate('/import')}
          className="card hover:shadow-lg transition-shadow text-left group"
        >
          <div className="flex items-center">
            <div className="p-3 rounded-full bg-purple-100 text-purple-600 group-hover:bg-purple-200">
              <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
              </svg>
            </div>
            <span className="ml-3 font-medium text-gray-900">Batch Import</span>
          </div>
        </button>

        <button
          onClick={() => navigate('/notifications')}
          className="card hover:shadow-lg transition-shadow text-left group"
        >
          <div className="flex items-center">
            <div className="p-3 rounded-full bg-yellow-100 text-yellow-600 group-hover:bg-yellow-200">
              <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
            </div>
            <span className="ml-3 font-medium text-gray-900">Notifications</span>
          </div>
        </button>
      </div>

      {/* Stats cards */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
        <div className="card text-center">
          <div className="text-3xl font-bold text-church-navy">{stats.totalPersons}</div>
          <div className="text-sm text-gray-500">Total Persons</div>
        </div>
        {Object.entries(stats.eventCounts).map(([type, count]) => (
          <div key={type} className="card text-center">
            <div className="text-3xl font-bold text-church-navy">{count}</div>
            <div className="text-sm text-gray-500">{SACRAMENT_LABELS[type as keyof typeof SACRAMENT_LABELS] || type}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent entries */}
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900">Recent Entries</h2>
            <span className="text-sm text-gray-500">Last 30 days</span>
          </div>
          {stats.recentEntries.length === 0 ? (
            <p className="text-gray-500 text-center py-8">No recent entries</p>
          ) : (
            <div className="space-y-3">
              {stats.recentEntries.map((entry) => (
                <Link
                  key={entry.id}
                  to={`/persons/${entry.personId}`}
                  className="block p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-medium text-gray-900">{entry.personName}</span>
                      <span className="mx-2 text-gray-300">|</span>
                      <span className="text-sm text-gray-600">
                        {SACRAMENT_LABELS[entry.sacramentType as keyof typeof SACRAMENT_LABELS]}
                      </span>
                    </div>
                    <span className="text-sm text-gray-500">
                      {new Date(entry.date).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="text-xs text-gray-400 mt-1">
                    Entry: {entry.entryNumber}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Pending notifications */}
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900">Pending Notifications</h2>
            <Link to="/notifications" className="text-sm text-church-navy hover:underline">
              View All
            </Link>
          </div>

          {stats.pendingOutgoingNotifications.length === 0 && stats.pendingIncomingNotifications.length === 0 ? (
            <p className="text-gray-500 text-center py-8">No pending notifications</p>
          ) : (
            <div className="space-y-4">
              {stats.pendingOutgoingNotifications.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium text-gray-700 mb-2">Outgoing</h3>
                  <div className="space-y-2">
                    {stats.pendingOutgoingNotifications.slice(0, 3).map((notification) => (
                      <Link
                        key={notification.id}
                        to={`/notifications/${notification.id}`}
                        className="block p-3 bg-yellow-50 rounded-lg hover:bg-yellow-100 transition-colors"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-gray-900">{notification.personName}</span>
                          <span className={`badge badge-${notification.status}`}>
                            {STATUS_LABELS[notification.status]}
                          </span>
                        </div>
                        <div className="text-sm text-gray-600 mt-1">
                          {SACRAMENT_LABELS[notification.sacramentType as keyof typeof SACRAMENT_LABELS]} &rarr;{' '}
                          {notification.receivingParishName}
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {stats.pendingIncomingNotifications.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium text-gray-700 mb-2">Incoming (to record)</h3>
                  <div className="space-y-2">
                    {stats.pendingIncomingNotifications.slice(0, 3).map((notification) => (
                      <Link
                        key={notification.id}
                        to={`/notifications/${notification.id}`}
                        className="block p-3 bg-purple-50 rounded-lg hover:bg-purple-100 transition-colors"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-gray-900">{notification.personName}</span>
                          <span className="badge badge-received">To Record</span>
                        </div>
                        <div className="text-sm text-gray-600 mt-1">
                          {SACRAMENT_LABELS[notification.sacramentType as keyof typeof SACRAMENT_LABELS]}
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Register quick access */}
      <div className="card">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Register Books</h2>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {['baptism', 'first_communion', 'confirmation', 'marriage', 'death'].map((type) => (
            <Link
              key={type}
              to={`/registers/${type}`}
              className="p-4 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors text-center"
            >
              <div className="text-2xl mb-2">
                {type === 'baptism' && '💧'}
                {type === 'first_communion' && '🍞'}
                {type === 'confirmation' && '🔥'}
                {type === 'marriage' && '💍'}
                {type === 'death' && '✝️'}
              </div>
              <div className="font-medium text-gray-900">
                {SACRAMENT_LABELS[type as keyof typeof SACRAMENT_LABELS]}
              </div>
              <div className="text-sm text-gray-500">
                {stats.eventCounts[type] || 0} entries
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
