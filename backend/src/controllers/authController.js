const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { AppError, sendSuccess } = require('../utils/apiResponse');

/**
 * Map client role selections ('admin', 'staff', 'cashier') to database roles ('admin', 'cashier').
 */
const normalizeLoginRole = (rawRole) => {
  if (typeof rawRole !== 'string' || !rawRole.trim()) {
    throw new AppError('Please select a role (Admin or Staff)', 400);
  }
  const lowered = rawRole.trim().toLowerCase();
  if (lowered === 'admin') return 'admin';
  if (lowered === 'cashier' || lowered === 'staff') return 'cashier';
  throw new AppError('Invalid role selected', 400);
};

/**
 * POST /api/auth/login
 * Authenticate a user by username, password, and selected role, returning a signed JWT with DB user_id and role.
 */
const login = async (req, res, next) => {
  try {
    const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const expectedDbRole = normalizeLoginRole(req.body?.role);

    if (!rawUsername || !password) {
      throw new AppError('Username and password are required', 400);
    }
    if (rawUsername.length > 150 || password.length > 200) {
      throw new AppError('Invalid username or password length', 400);
    }

    const [rows] = await pool.query(
      `SELECT id, username, full_name, email, password_hash, role, is_active
         FROM users
        WHERE username = ? OR email = ?
        LIMIT 1`,
      [rawUsername, rawUsername],
    );

    const user = rows[0];
    if (!user) {
      throw new AppError('Invalid username or password', 401);
    }

    if (!user.is_active) {
      throw new AppError('Account deactivated. Contact the admin.', 403);
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      throw new AppError('Invalid username or password', 401);
    }

    // Ensure selected role matches the authoritative role stored in the database
    const actualDbRole = String(user.role || '').toLowerCase();
    if (actualDbRole !== expectedDbRole) {
      throw new AppError(
        expectedDbRole === 'admin'
          ? 'This account is not an Admin account'
          : 'This account is not a Staff account',
        403,
      );
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      throw new AppError('JWT secret is not configured on the server', 500);
    }

    // Always sign JWT with the authoritative role from the database, never from req.body
    const payload = {
      user_id: user.id,
      username: user.username,
      role: user.role,
    };

    const token = jwt.sign(payload, secret, {
      expiresIn: process.env.JWT_EXPIRES_IN || '8h',
    });

    return sendSuccess(
      res,
      {
        token,
        user: {
          user_id: user.id,
          username: user.username,
          full_name: user.full_name,
          email: user.email,
          role: user.role,
        },
      },
      'Login successful',
    );
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/auth/me
 * Return the currently authenticated user's profile.
 */
const getMe = async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT id AS user_id, username, full_name, email, role, is_active, created_at
         FROM users
        WHERE id = ?
        LIMIT 1`,
      [req.user.user_id],
    );

    const user = rows[0];
    if (!user) {
      throw new AppError('Authenticated user no longer exists', 401);
    }

    if (!user.is_active) {
      throw new AppError('Account deactivated. Contact the admin.', 403);
    }

    return sendSuccess(res, { user }, 'Authenticated user fetched');
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/auth/admin-check
 * Lightweight endpoint to verify admin-only role authorization.
 */
const adminCheck = (req, res) => {
  return sendSuccess(res, { user: req.user }, 'Admin access verified');
};

module.exports = { login, getMe, adminCheck };
