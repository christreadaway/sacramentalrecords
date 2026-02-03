import { Routes, Route, Navigate } from 'react-router-dom';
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

function App() {
  return (
    <Routes>
      <Route path="/" element={<Layout />}>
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

        {/* Import route */}
        <Route path="import" element={<ImportPage />} />

        {/* Parish setup route */}
        <Route path="setup" element={<ParishSetup />} />

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default App;
