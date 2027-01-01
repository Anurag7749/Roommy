const logger = require('../lib/logger');
const { ApiError, ERROR_CODES } = require('../lib/errors');

function errorHandler(err, req, res, next) {
  let status = 500;
  let code = ERROR_CODES.INTERNAL_ERROR;
  let message = 'Internal server error';

  if (err instanceof ApiError) {
    status = err.status;
    code = err.code;
    message = err.message;
  } else if (err && err.type === 'entity.parse.failed') {
    status = 400;
    code = ERROR_CODES.VALIDATION_ERROR;
    message = 'Invalid JSON payload';
  } else if (err && err.code === 'P2002') {
    status = 409;
    code = ERROR_CODES.CONFLICT;
    const target = Array.isArray(err.meta?.target) ? err.meta.target.join(',') : String(err.meta?.target || '');
    message = target.toLowerCase().includes('email')
      ? 'An account with this email already exists. Please log in.'
      : 'A record with these details already exists';
  } else if (err && err.code === 'P2025') {
    status = 404;
    code = ERROR_CODES.RESOURCE_NOT_FOUND;
    message = 'Resource not found';
  }

  if (status >= 500) {
    logger.error(
      { requestId: req.requestId, err: { name: err?.name, message: err?.message, code: err?.code }, method: req.method, url: req.originalUrl },
      'unhandled_error',
    );
  }

  const errorPayload = {
    code,
    message,
  };
  if (err instanceof ApiError && err.reason) {
    errorPayload.reason = err.reason;
  }

  return res.status(status).json({
    error: errorPayload,
  });
}

module.exports = errorHandler;
