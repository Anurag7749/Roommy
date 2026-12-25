const pino = require('pino');

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  base: { service: 'roommate-api' },
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      'password',
      'newPassword',
      'token',
      'tokenHash',
      'email',
      'phone',
      '*.password',
      '*.token',
      '*.tokenHash',
      '*.email',
      '*.phone',
    ],
    censor: '[REDACTED]',
  },
});

module.exports = logger;
