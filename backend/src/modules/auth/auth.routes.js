const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { requireAuth } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const {
  register,
  login,
  logout,
  recovery,
  confirmRecovery,
  me,
  listSessions,
  revokeSession,
  revokeOthers,
  changePassword,
  verificationStatus,
} = require('./auth.controller');
const {
  registerSchema,
  loginSchema,
  recoverySchema,
  confirmRecoverySchema,
  sessionIdParamSchema,
  changePasswordSchema,
} = require('./auth.validation');

const router = Router();

const windowMinutes = Number(process.env.RATE_LIMIT_WINDOW_MINUTES || 15);
const authLimiter = rateLimit({
  windowMs: windowMinutes * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_MAX_REQUESTS || 20),
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests, please try again later',
      },
    });
  },
});

router.post('/register', authLimiter, validate(registerSchema), register);
router.post('/login', authLimiter, validate(loginSchema), login);
router.post('/logout', logout);
router.post('/recovery', authLimiter, validate(recoverySchema), recovery);
router.post('/recovery/confirm', authLimiter, validate(confirmRecoverySchema), confirmRecovery);
router.get('/me', requireAuth, me);
router.get('/sessions', requireAuth, listSessions);
router.delete('/sessions/:id', requireAuth, validate(sessionIdParamSchema, 'params'), revokeSession);
router.post('/sessions/revoke-others', requireAuth, revokeOthers);
router.post('/change-password', requireAuth, authLimiter, validate(changePasswordSchema), changePassword);
router.get('/verification', requireAuth, verificationStatus);

module.exports = router;
