const path = require('path');
const bcrypt = require('bcrypt');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
const pool = require('../config/db');

/**
 * One-time admin bootstrap script.
 * Inserts an admin user with a bcrypt-hashed password, or replaces the placeholder
 * seed admin user in-place so existing invoice/payment foreign keys stay intact.
 *
 * Usage:
 *   node src/scripts/createAdmin.js [username] [password] [email] [full_name]
 */
const createAdmin = async () => {
  const username = (process.argv[2] || process.env.ADMIN_USERNAME || 'admin').trim();
  const password = process.argv[3] || process.env.ADMIN_PASSWORD || 'Admin@123';
  const email = (process.argv[4] || process.env.ADMIN_EMAIL || 'admin@gstbilling.in').trim();
  const fullName = (process.argv[5] || process.env.ADMIN_FULL_NAME || 'Aarav Sharma').trim();

  if (!username || !password || password.length < 6) {
    console.error('Error: Provide a valid username and a password of at least 6 characters.');
    process.exitCode = 1;
    await pool.end();
    return;
  }

  try {
    const passwordHash = await bcrypt.hash(password, 10);

    const [existing] = await pool.query(
      `SELECT id, username, email
         FROM users
        WHERE username = ? OR email = ?
        LIMIT 1`,
      [username, email],
    );

    if (existing.length > 0) {
      const targetId = existing[0].id;
      await pool.query(
        `UPDATE users
            SET username = ?,
                full_name = ?,
                email = ?,
                password_hash = ?,
                role = 'admin',
                is_active = 1
          WHERE id = ?`,
        [username, fullName, email, passwordHash, targetId],
      );
      console.log(`Replaced admin user (id=${targetId}, username=${username}, email=${email}).`);
    } else {
      const [result] = await pool.query(
        `INSERT INTO users (username, full_name, email, password_hash, role, is_active)
         VALUES (?, ?, ?, ?, 'admin', 1)`,
        [username, fullName, email, passwordHash],
      );
      console.log(`Created admin user (id=${result.insertId}, username=${username}, email=${email}).`);
    }
  } catch (err) {
    console.error('Failed to create admin user:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
};

createAdmin();
