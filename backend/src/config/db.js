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
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

module.exports = pool;
