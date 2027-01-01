const ERROR_CODES = {
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  FORBIDDEN: 'FORBIDDEN',
  RATE_LIMITED: 'RATE_LIMITED',
  RESOURCE_NOT_FOUND: 'RESOURCE_NOT_FOUND',
  CONFLICT: 'CONFLICT',
};

class ApiError extends Error {
  constructor(status, code, message, reason = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    if (reason) {
      this.reason = reason;
    }
  }
}

function badRequest(message = 'Invalid request', reason) {
  return new ApiError(400, ERROR_CODES.VALIDATION_ERROR, message, reason);
}

function unauthorized(message = 'Authentication required', reason) {
  return new ApiError(401, ERROR_CODES.AUTH_REQUIRED, message, reason);
}

function forbidden(message = 'You do not have access to this resource', reason) {
  return new ApiError(403, ERROR_CODES.FORBIDDEN, message, reason);
}

function notFound(message = 'Resource not found', reason) {
  return new ApiError(404, ERROR_CODES.RESOURCE_NOT_FOUND, message, reason);
}

function conflict(message = 'Resource already exists', reason) {
  return new ApiError(409, ERROR_CODES.CONFLICT, message, reason);
}

function rateLimited(message = 'Too many requests', reason) {
  return new ApiError(429, ERROR_CODES.RATE_LIMITED, message, reason);
}

module.exports = {
  ApiError,
  ERROR_CODES,
  badRequest,
  unauthorized,
  forbidden,
  notFound,
  conflict,
  rateLimited,
};
