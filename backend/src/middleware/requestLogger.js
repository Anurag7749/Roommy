const crypto = require('crypto');
const logger = require('../lib/logger');

const SAFE_REQUEST_ID = /^[a-zA-Z0-9_-]{1,64}$/;

module.exports = function requestLogger(req, res, next) {
  const incomingId = req.get('x-request-id');
  const requestId = incomingId && SAFE_REQUEST_ID.test(incomingId) ? incomingId : crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startAt = Date.now();
  res.on('finish', () => {
    logger.info(
      {
        requestId,
        method: req.method,
        url: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Date.now() - startAt,
      },
      'http_request',
    );
  });
  next();
};
