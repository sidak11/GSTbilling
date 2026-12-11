const pool = require('../config/db');
const { AppError, sendSuccess } = require('../utils/apiResponse');

/**
 * GET /api/health
 * Runs a lightweight "SELECT 1" query against MySQL to confirm that
 * the backend server can reach the database.
 */
const checkHealth = async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT 1 AS db_ok');
    const database = rows[0]?.db_ok === 1 ? 'connected' : 'unknown';

    return sendSuccess(
      res,
      { status: 'ok', database },
      'API and database are healthy',
    );
  } catch (err) {
    return next(
      new AppError(
        err.message || err.code || 'Database connection failed',
        500,
        { status: 'error', database: 'disconnected' },
      ),
    );
  }
};

module.exports = { checkHealth };
