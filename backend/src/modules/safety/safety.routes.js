const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { requireAuth } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const {
  listBlocksHandler,
  blockUserHandler,
  unblockUserHandler,
  submitReportHandler,
  listMyReportsHandler,
} = require('./safety.controller');
const {
  blockUserSchema,
  blockedIdParamSchema,
  createReportSchema,
} = require('./safety.validation');

const router = Router();

const reportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.REPORT_RATE_LIMIT_MAX || 20),
  keyGenerator: (req) => req.userId || req.ip,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many reports submitted, please try again later',
      },
    });
  },
});

router.use('/blocks', requireAuth);
router.get('/blocks', listBlocksHandler);
router.post('/blocks', validate(blockUserSchema), blockUserHandler);
router.delete('/blocks/:blockedId', validate(blockedIdParamSchema, 'params'), unblockUserHandler);

router.use('/reports', requireAuth);
router.get('/reports/mine', listMyReportsHandler);
router.post('/reports', reportLimiter, validate(createReportSchema), submitReportHandler);

module.exports = router;
