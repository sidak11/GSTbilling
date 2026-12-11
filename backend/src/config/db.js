const mysql = require('mysql2/promise');

// Create a MySQL connection pool using the promise-based mysql2 API.
// A pool reuses open database connections across requests instead of opening
// and closing a new TCP connection on every query, which is faster and safer.
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'gst_billing',
  timezone: '+05:30',
  dateStrings: ['DATE'],
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

/**
 * Bind the authenticated user ID to the MySQL session variable `@app_user_id`
 * on a dedicated transaction connection so audit triggers know who made the change.
 */
const withUser = async (conn, userId) => {
  const numericId = Number(userId);
  const safeId = Number.isInteger(numericId) && numericId > 0 ? numericId : null;
  await conn.query('SET @app_user_id = ?', [safeId]);
  return conn;
};

pool.withUser = withUser;

module.exports = pool;
