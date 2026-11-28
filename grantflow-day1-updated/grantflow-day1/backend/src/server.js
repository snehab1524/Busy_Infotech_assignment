import 'dotenv/config';
import app from './app.js';
import { pool } from './config/db.js';

const PORT = Number(process.env.PORT || 5000);

const server = app.listen(PORT, () => {
  console.log(`GrantFlow API listening on http://localhost:${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/api/health`);
});

async function shutdown(signal) {
  console.log(`\n${signal} received. Closing server...`);
  server.close(async () => {
    try {
      await pool.end();
      console.log('Database pool closed. Goodbye.');
      process.exit(0);
    } catch (error) {
      console.error('Error while closing database pool:', error.message);
      process.exit(1);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
