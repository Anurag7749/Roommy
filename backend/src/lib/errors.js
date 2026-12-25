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
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function badRequest(message = 'Invalid request') {
  return new ApiError(400, ERROR_CODES.VALIDATION_ERROR, message);
}

function unauthorized(message = 'Authentication required') {
  return new ApiError(401, ERROR_CODES.AUTH_REQUIRED, message);
}

function forbidden(message = 'You do not have access to this resource') {
  return new ApiError(403, ERROR_CODES.FORBIDDEN, message);
}

function notFound(message = 'Resource not found') {
  return new ApiError(404, ERROR_CODES.RESOURCE_NOT_FOUND, message);
}

function conflict(message = 'Resource already exists') {
  return new ApiError(409, ERROR_CODES.CONFLICT, message);
}

function rateLimited(message = 'Too many requests') {
  return new ApiError(429, ERROR_CODES.RATE_LIMITED, message);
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
