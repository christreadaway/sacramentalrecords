import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import Layout from './components/Layout';
import { LoadingState } from './components/ui';
import Dashboard from './pages/Dashboard';
import PersonList from './pages/PersonList';
import PersonDetail from './pages/PersonDetail';
import PersonForm from './pages/PersonForm';
import RegisterView from './pages/RegisterView';
import SacramentForm from './pages/SacramentForm';
import NotificationList from './pages/NotificationList';
import NotificationDetail from './pages/NotificationDetail';
import ImportPage from './pages/ImportPage';
import ParishSetup from './pages/ParishSetup';
import Login from './pages/Login';
import Register from './pages/Register';
import ResetPassword from './pages/ResetPassword';
import RecordRequests from './pages/RecordRequests';
import DocumentUpload from './pages/DocumentUpload';
import ReviewQueue from './pages/ReviewQueue';
import Help from './pages/Help';
import ChangeHistory from './pages/ChangeHistory';
import NotFound from './pages/NotFound';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  return <>{children}</>;
}

/** Shown at startup when the saved session could not be checked because the server did not answer. */
function ConnectionProblem() {
  const { connectionError, retryConnection, logout } = useAuth();
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-100 px-4">
      <div className="card max-w-md text-center" role="alert">
        <h1 className="text-xl font-semibold text-gray-900">Cannot reach the server</h1>
        <p className="mt-3 text-gray-700">{connectionError}</p>
        <p className="mt-2 text-sm text-gray-500">You are still signed in. Nothing has been lost.</p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button type="button" className="btn btn-primary" onClick={retryConnection}>
            Try again
          </button>
          <button type="button" className="btn btn-secondary" onClick={logout}>
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

function App() {
  const { isAuthenticated, loading, connectionError } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-100">
        <LoadingState label="Opening Sacramental Records..." />
      </div>
    );
  }

  if (connectionError) {
    return <ConnectionProblem />;
  }

  return (
    <Routes>
      {/* Public routes */}
      <Route path="/login" element={isAuthenticated ? <Navigate to="/" replace /> : <Login />} />
      {/* Register handles the signed-in case itself (someone may open an invitation link on a shared computer) */}
      <Route path="/register" element={<Register />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      {/* Protected routes */}
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Dashboard />} />

        {/* Person routes */}
        <Route path="persons" element={<PersonList />} />
        <Route path="persons/new" element={<PersonForm />} />
        <Route path="persons/:id" element={<PersonDetail />} />
        <Route path="persons/:id/edit" element={<PersonForm />} />

        {/* Register routes */}
        <Route path="registers/:type" element={<RegisterView />} />

        {/* Sacrament entry routes */}
        <Route path="sacraments/new" element={<SacramentForm />} />
        <Route path="sacraments/new/:personId" element={<SacramentForm />} />
        <Route path="sacraments/batch/:personId" element={<SacramentForm batch />} />
        <Route path="sacraments/:eventId/edit" element={<SacramentForm />} />

        {/* Notification routes */}
        <Route path="notifications" element={<NotificationList />} />
        <Route path="notifications/:id" element={<NotificationDetail />} />

        {/* Record requests (multi-parish) */}
        <Route path="record-requests" element={<RecordRequests />} />

        {/* Import route */}
        <Route path="import" element={<ImportPage />} />

        {/* Document scanning/OCR routes */}
        <Route path="documents" element={<DocumentUpload />} />
        <Route path="documents/review" element={<ReviewQueue />} />

        {/* Parish settings (the old /setup address still works) */}
        <Route path="settings" element={<ParishSetup />} />
        <Route path="setup" element={<Navigate to="/settings" replace />} />

        {/* Help and problem reports */}
        <Route path="help" element={<Help />} />
        <Route path="history" element={<ChangeHistory />} />

        {/* Unknown addresses */}
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

export default App;
