const path = require('path');
const dotenv = require('dotenv');

// Load local backend/.env if present (CI injects env vars directly)
dotenv.config({ path: path.resolve(__dirname, '../.env'), quiet: true });

const testDbName = (process.env.DB_NAME_TEST || 'gst_billing_test').trim();

// Refuse to run if DB_NAME_TEST targets a non-test database such as gst_billing
if (!testDbName || testDbName === 'gst_billing' || !/test/i.test(testDbName)) {
  throw new Error(
    `Refusing to run test suite: DB_NAME_TEST ("${testDbName}") must point to a dedicated test database (e.g. gst_billing_test).`,
  );
}

// Point DB_NAME to the dedicated test database before any application module loads db.js
process.env.DB_NAME_TEST = testDbName;
process.env.DB_NAME = testDbName;
process.env.NODE_ENV = 'test';

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  process.env.JWT_SECRET = 'gst_billing_test_jwt_secret_key_at_least_32_characters';
}
