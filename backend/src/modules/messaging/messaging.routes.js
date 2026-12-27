const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { requireAuth, requireOnboardingComplete } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const {
  listConversationsHandler,
  listMessagesHandler,
  sendMessageHandler,
  markReadHandler,
} = require('./messaging.controller');
const {
  conversationIdParamSchema,
  messagesQuerySchema,
  sendMessageSchema,
} = require('./messaging.validation');

const router = Router();

const messageLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: Number(process.env.MESSAGE_RATE_LIMIT_MAX || 30),
  keyGenerator: (req) => req.userId || req.ip,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many messages sent, please slow down',
      },
    });
  },
});

router.use('/conversations', requireAuth, requireOnboardingComplete);

router.get('/conversations', listConversationsHandler);
router.get(
  '/conversations/:id/messages',
  validate(conversationIdParamSchema, 'params'),
  validate(messagesQuerySchema, 'query'),
  listMessagesHandler,
);
router.post(
  '/conversations/:id/messages',
  messageLimiter,
  validate(conversationIdParamSchema, 'params'),
  validate(sendMessageSchema),
  sendMessageHandler,
);
router.post(
  '/conversations/:id/read',
  validate(conversationIdParamSchema, 'params'),
  markReadHandler,
);

module.exports = router;
