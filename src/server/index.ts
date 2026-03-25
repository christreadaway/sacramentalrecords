import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';

// Import routes
import personsRouter from './routes/persons.js';
import sacramentsRouter from './routes/sacraments.js';
import notificationsRouter from './routes/notifications.js';
import parishesRouter from './routes/parishes.js';
import importRouter from './routes/import.js';
import exportRouter from './routes/export.js';
import dashboardRouter from './routes/dashboard.js';
import authRouter from './routes/auth.js';
import recordRequestsRouter from './routes/record-requests.js';
import documentIngestionRouter from './routes/document-ingestion.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// API Routes
app.use('/api/auth', authRouter);
app.use('/api/persons', personsRouter);
app.use('/api/sacraments', sacramentsRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/parishes', parishesRouter);
app.use('/api/import', importRouter);
app.use('/api/export', exportRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/record-requests', recordRequestsRouter);
app.use('/api/documents', documentIngestionRouter);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Serve static files in production
if (process.env.NODE_ENV === 'production') {
  const clientPath = path.join(__dirname, '../../client');
  app.use(express.static(clientPath));

  app.get('*', (req, res) => {
    res.sendFile(path.join(clientPath, 'index.html'));
  });
}

// Error handling middleware
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Error:', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal Server Error',
  });
});

app.listen(PORT, () => {
  console.log(`
╔═══════════════════════════════════════════════════════════════╗
║     Sacramental Records Management System                     ║
║     Server running on http://localhost:${PORT}                   ║
╚═══════════════════════════════════════════════════════════════╝
  `);
});

export default app;
