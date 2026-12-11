/**
 * Operational error class carrying an HTTP status code for the global error handler.
 */
class AppError extends Error {
  constructor(message, statusCode = 500, data = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.data = data;
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Send a consistent JSON success response: { success: true, data, message }.
 */
const sendSuccess = (res, data = null, message = 'Success', statusCode = 200) => {
  return res.status(statusCode).json({
    success: true,
    data,
    message,
  });
};

/**
 * Send a consistent JSON error response: { success: false, data, message }.
 */
const sendError = (res, message = 'Internal server error', statusCode = 500, data = null) => {
  return res.status(statusCode).json({
    success: false,
    data,
    message,
  });
};

module.exports = { AppError, sendSuccess, sendError };
