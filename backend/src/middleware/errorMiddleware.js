const { AppError, sendError } = require('../utils/apiResponse');

/**
 * Catch-all middleware for unmatched API routes.
 */
const notFound = (req, res, next) => {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
};

/**
 * Global Express error-handling middleware producing { success, data, message }.
 */
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  if (err instanceof AppError) {
    return sendError(res, err.message, err.statusCode, err.data);
  }

  if (err.type === 'entity.parse.failed') {
    return sendError(res, 'Invalid JSON request body', 400);
  }

  if (err.name === 'JsonWebTokenError') {
    return sendError(res, 'Invalid authentication token', 401);
  }

  if (err.name === 'TokenExpiredError') {
    return sendError(res, 'Authentication token has expired', 401);
  }

  // MySQL / MariaDB constraint and trigger SIGNAL errors
  if (err.code === 'ER_DUP_ENTRY') {
    return sendError(res, 'Duplicate record violates a unique constraint', 409);
  }

  if (err.errno === 1644 || err.sqlState === '45000') {
    return sendError(res, err.sqlMessage || err.message, 400);
  }

  if (err.code === 'ER_NO_REFERENCED_ROW_2' || err.code === 'ER_ROW_IS_REFERENCED_2') {
    return sendError(res, 'Referenced record constraint violation', 400);
  }

  const statusCode = err.statusCode || 500;
  const message = statusCode >= 500 && process.env.NODE_ENV === 'production'
    ? 'Internal server error'
    : err.message || 'Internal server error';

  return sendError(res, message, statusCode);
};

module.exports = { notFound, errorHandler };
