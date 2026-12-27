const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { requireAuth } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const {
  statusHandler,
  startChallengeHandler,
  submitChallengeHandler,
} = require('./liveness.controller');
const { startChallengeSchema, submitChallengeSchema } = require('./liveness.validation');

const router = Router();

const startLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.LIVENESS_START_RATE_LIMIT_MAX || 10),
  keyGenerator: (req) => req.userId || req.ip,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many camera challenges started. Please wait before trying again.',
      },
    });
  },
});

const submitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.LIVENESS_SUBMIT_RATE_LIMIT_MAX || 20),
  keyGenerator: (req) => req.userId || req.ip,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many challenge attempts. Please wait before trying again.',
      },
    });
  },
});

router.use('/liveness', requireAuth);

router.get('/liveness/status', statusHandler);
router.post('/liveness/challenges', startLimiter, validate(startChallengeSchema), startChallengeHandler);
router.post('/liveness/challenges/submit', submitLimiter, validate(submitChallengeSchema), submitChallengeHandler);

module.exports = router;
