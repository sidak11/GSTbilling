const fs = require('fs');
const path = require('path');
const bcrypt = require('bcrypt');
const mysql = require('mysql2/promise');
const request = require('supertest');
const pool = require('../src/config/db');
const { clearUserAuthCache } = require('../src/middleware/authMiddleware');

const TEST_DB_NAME = (process.env.DB_NAME_TEST || 'gst_billing_test').trim();

/**
 * Hard safety check: never allow tests to execute against production/dev gst_billing.
 */
const assertUsingTestDatabase = async () => {
  if (
    !process.env.DB_NAME ||
    process.env.DB_NAME !== TEST_DB_NAME ||
    process.env.DB_NAME === 'gst_billing' ||
    !/test/i.test(process.env.DB_NAME)
  ) {
    throw new Error(
      `Refusing to run tests: DB_NAME ("${process.env.DB_NAME}") must equal DB_NAME_TEST ("${TEST_DB_NAME}") and contain "test".`,
    );
  }
};

/**
 * Parse a SQL script that uses `DELIMITER // ... DELIMITER ;` into executable SQL statements,
 * skipping database-creation/selection statements targeting `gst_billing`.
 */
const splitSqlStatements = (rawSql) => {
  const statements = [];
  let delimiter = ';';
  let buffer = '';

  const lines = rawSql.replace(/\r\n/g, '\n').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('--')) {
      continue;
    }

    const delimMatch = trimmed.match(/^DELIMITER\s+(\S+)$/i);
    if (delimMatch) {
      delimiter = delimMatch[1];
      continue;
    }

    // Remove inline `-- comment` only when safe? Triggers don't have inline `--` on END // lines,
    // and line-level `--` comments were skipped above.
    buffer += `${line}\n`;

    const trimmedEnd = buffer.trimEnd();
    if (trimmedEnd.endsWith(delimiter)) {
      const stmt = trimmedEnd.slice(0, trimmedEnd.length - delimiter.length).trim();
      buffer = '';
      if (stmt) {
        statements.push(stmt);
      }
    }
  }

  const tail = buffer.trim();
  if (tail) {
    statements.push(tail);
  }

  return statements.filter((stmt) => {
    if (/^CREATE\s+DATABASE\s+/i.test(stmt)) return false;
    if (/^USE\s+/i.test(stmt)) return false;
    return true;
  });
};

/**
 * Import database/schema.sql fresh into the isolated test database (`DB_NAME_TEST`)
 * and ensure minimal seed users (`admin` and `priya`) have valid bcrypt password hashes.
 */
const resetAndSeedTestDb = async () => {
  await assertUsingTestDatabase();

  const schemaPath = path.resolve(__dirname, '../../database/schema.sql');
  const rawSchema = fs.readFileSync(schemaPath, 'utf8');
  const statements = splitSqlStatements(rawSchema);

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    timezone: '+05:30',
    dateStrings: ['DATE'],
  });

  try {
    await conn.query(`DROP DATABASE IF EXISTS \`${TEST_DB_NAME}\``);
    await conn.query(
      `CREATE DATABASE \`${TEST_DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    await conn.query(`USE \`${TEST_DB_NAME}\``);

    for (const stmt of statements) {
      await conn.query(stmt);
    }

    // Replace schema.sql placeholder admin hash with real bcrypt hashes for deterministic tests
    const adminHash = await bcrypt.hash('Admin@123', 4);
    const staffHash = await bcrypt.hash('Staff@123', 4);

    await conn.query('UPDATE users SET password_hash = ?, is_active = 1 WHERE id = 1', [adminHash]);
    await conn.query('UPDATE users SET password_hash = ?, is_active = 1 WHERE id = 2', [staffHash]);
  } finally {
    await conn.end();
  }

  // Verify the application pool also resolves to the test DB
  const [dbRows] = await pool.query('SELECT DATABASE() AS db_name');
  if (dbRows[0]?.db_name !== TEST_DB_NAME) {
    throw new Error(
      `Pool connected to unexpected database "${dbRows[0]?.db_name}" instead of "${TEST_DB_NAME}".`,
    );
  }

  clearUserAuthCache(1);
  clearUserAuthCache(2);
};

/**
 * Helper to authenticate against the Express app and obtain a bearer JWT token.
 */
const loginUser = async (app, username, password, role) => {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ username, password, role });

  if (res.status !== 200 || !res.body?.data?.token) {
    throw new Error(`Test login failed for ${username}: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body.data.token;
};

beforeAll(async () => {
  await resetAndSeedTestDb();
});

afterAll(async () => {
  await pool.end();
});

module.exports = {
  TEST_DB_NAME,
  assertUsingTestDatabase,
  resetAndSeedTestDb,
  loginUser,
  pool,
};
