const jwt = require('jsonwebtoken');
const { AppError } = require('../utils/apiResponse');

/**
 * Verify JWT from `Authorization: Bearer <token>` and attach decoded claims to `req.user`.
 */
const verifyToken = (req, res, next) => {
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
    req.user = {
      user_id: decoded.user_id,
      username: decoded.username,
      role: decoded.role,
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

module.exports = { verifyToken, requireRole };
