import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import Layout from './components/Layout';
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
import RecordRequests from './pages/RecordRequests';
import DocumentUpload from './pages/DocumentUpload';
import ReviewQueue from './pages/ReviewQueue';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100">
        <div className="text-gray-500">Loading...</div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

function App() {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100">
        <div className="text-gray-500">Loading...</div>
      </div>
    );
  }

  return (
    <Routes>
      {/* Public routes */}
      <Route path="/login" element={
        isAuthenticated ? <Navigate to="/" replace /> : <Login />
      } />
      <Route path="/register" element={
        isAuthenticated ? <Navigate to="/" replace /> : <Register />
      } />

      {/* Protected routes */}
      <Route path="/" element={
        <ProtectedRoute>
          <Layout />
        </ProtectedRoute>
      }>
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

        {/* Parish setup route */}
        <Route path="setup" element={<ParishSetup />} />

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default App;
