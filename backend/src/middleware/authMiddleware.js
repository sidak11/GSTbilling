const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { AppError } = require('../utils/apiResponse');

const AUTH_CACHE_TTL_MS = 30 * 1000;
const userAuthCache = new Map();

/**
 * Invalidate a user's cached auth state (call after status or password changes).
 */
const clearUserAuthCache = (userId) => {
  const numericId = Number(userId);
  if (Number.isInteger(numericId) && numericId > 0) {
    userAuthCache.delete(numericId);
  }
};

/**
 * Verify JWT from `Authorization: Bearer <token>`, validate active user state
 * against the database (with a 30s TTL cache), and attach authoritative DB role to `req.user`.
 */
const verifyToken = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError('Authentication token is required', 401));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new AppError('Authentication token is required', 401));
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    return next(new AppError('JWT secret is not configured on the server', 500));
  }

  try {
    const decoded = jwt.verify(token, secret);
    const userId = Number(decoded.user_id);
    if (!Number.isInteger(userId) || userId <= 0) {
      return next(new AppError('Invalid authentication token', 401));
    }

    const now = Date.now();
    let cachedUser = userAuthCache.get(userId);

    if (!cachedUser || cachedUser.expiresAt <= now) {
      const [rows] = await pool.query(
        'SELECT id, username, role, is_active FROM users WHERE id = ? LIMIT 1',
        [userId],
      );

      if (rows.length === 0) {
        userAuthCache.delete(userId);
        return next(new AppError('Account deactivated', 401));
      }

      cachedUser = {
        id: rows[0].id,
        username: rows[0].username,
        role: rows[0].role,
        is_active: Number(rows[0].is_active) === 1,
        expiresAt: now + AUTH_CACHE_TTL_MS,
      };
      userAuthCache.set(userId, cachedUser);
    }

    if (!cachedUser.is_active) {
      return next(new AppError('Account deactivated', 401));
    }

    req.user = {
      user_id: cachedUser.id,
      username: cachedUser.username,
      role: cachedUser.role,
    };
    return next();
  } catch (err) {
    return next(err);
  }
};

/**
 * Authorize requests whose `req.user.role` matches any of the allowed roles (case-insensitive).
 */
const requireRole = (...allowedRoles) => {
  const normalizedRoles = allowedRoles
    .flat()
    .map((role) => String(role).trim().toLowerCase());

  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    const userRole = String(req.user.role || '').trim().toLowerCase();
    if (!normalizedRoles.includes(userRole)) {
      return next(new AppError('Forbidden: insufficient permissions', 403));
    }

    return next();
  };
};

module.exports = { verifyToken, requireRole, clearUserAuthCache };
