import express from 'express';
import cors from 'cors';
import healthRoutes from './routes/health.routes.js';

const app = express();

app.use(cors({
  origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173'
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/api', (_req, res) => {
  res.json({
    success: true,
    name: 'GrantFlow API',
    version: '1.0.0',
    message: 'Welcome to the GrantFlow API.'
  });
});

app.use('/api/health', healthRoutes);

app.use((_req, res) => {
  res.status(404).json({ success: false, message: 'The requested API route was not found.' });
});

app.use((error, _req, res, _next) => {
  console.error('[server] Unhandled error:', error);
  res.status(500).json({ success: false, message: 'An unexpected server error occurred.' });
});

export default app;
