import { Router } from 'express';
import { checkDatabaseConnection } from '../config/db.js';

const router = Router();

router.get('/', async (_req, res) => {
  let database = 'disconnected';

  try {
    await checkDatabaseConnection();
    database = 'connected';
    return res.status(200).json({
      success: true,
      message: 'GrantFlow API is running.',
      service: 'grantflow-api',
      database,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('[health] Database connection failed:', error.message);
    return res.status(503).json({
      success: false,
      message: 'API is running, but the database is unavailable.',
      service: 'grantflow-api',
      database,
      timestamp: new Date().toISOString()
    });
  }
});

export default router;
