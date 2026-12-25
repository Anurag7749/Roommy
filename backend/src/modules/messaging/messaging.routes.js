const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { requireAuth } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const {
  listConversationsHandler,
  listMessagesHandler,
  sendMessageHandler,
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

router.use('/conversations', requireAuth);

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

module.exports = router;

