const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { requireAuth, requireOnboardingComplete } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const { listMatchesHandler, getMatchDetailHandler } = require('./matching.controller');
const { matchesQuerySchema, matchIdParamSchema } = require('./matching.validation');

const router = Router();

const discoveryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.DISCOVERY_RATE_LIMIT_MAX || 60),
  keyGenerator: (req) => req.userId || req.ip,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many discovery requests, please try again later',
      },
    });
  },
});

router.use('/matches', requireAuth, requireOnboardingComplete, discoveryLimiter);

router.get('/matches', validate(matchesQuerySchema, 'query'), listMatchesHandler);
router.get('/matches/:id', validate(matchIdParamSchema, 'params'), getMatchDetailHandler);

module.exports = router;

