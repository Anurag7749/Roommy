const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { requireAuth } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const {
  getGoogleNonce,
  register,
  verifyEmail,
  resendVerification,
  login,
  googleSignup,
  googleLogin,
  listOAuthAccounts,
  linkGoogle,
  unlinkGoogle,
  logout,
  recovery,
  confirmRecovery,
  me,
  listSessions,
  revokeSession,
  revokeOthers,
  revokeAll,
  changePassword,
  verificationStatus,
} = require('./auth.controller');
const {
  registerSchema,
  verifyEmailSchema,
  resendVerificationSchema,
  googleTokenSchema,
  googleSignupSchema,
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

const resendVerificationLimiter = rateLimit({
  windowMs: windowMinutes * 60 * 1000,
  limit: Number(process.env.EMAIL_VERIFICATION_RESEND_LIMIT || 5),
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many verification emails requested. Please wait before trying again.',
      },
    });
  },
});

const recoveryLimiter = rateLimit({
  windowMs: windowMinutes * 60 * 1000,
  limit: Number(process.env.PASSWORD_RECOVERY_LIMIT || 10),
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many password recovery requests. Please wait before trying again.',
      },
    });
  },
});

const recoveryConfirmLimiter = rateLimit({
  windowMs: windowMinutes * 60 * 1000,
  limit: Number(process.env.PASSWORD_RECOVERY_CONFIRM_LIMIT || 10),
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many password reset attempts. Please wait before trying again.',
      },
    });
  },
});

router.get('/google/nonce', getGoogleNonce);
router.post('/google/signup', authLimiter, validate(googleSignupSchema), googleSignup);
router.post('/google/login', authLimiter, validate(googleTokenSchema), googleLogin);

router.post('/register', authLimiter, validate(registerSchema), register);
router.post('/verify-email', authLimiter, validate(verifyEmailSchema), verifyEmail);
router.post('/verify-email/resend', resendVerificationLimiter, validate(resendVerificationSchema), resendVerification);
router.post('/login', authLimiter, validate(loginSchema), login);
router.post('/logout', logout);
router.post('/recovery', recoveryLimiter, validate(recoverySchema), recovery);
router.post('/recovery/confirm', recoveryConfirmLimiter, validate(confirmRecoverySchema), confirmRecovery);

router.get('/me', requireAuth, me);
router.get('/oauth', requireAuth, listOAuthAccounts);
router.post('/google/link', requireAuth, authLimiter, validate(googleTokenSchema), linkGoogle);
router.delete('/google/link', requireAuth, authLimiter, unlinkGoogle);
router.get('/sessions', requireAuth, listSessions);
router.delete('/sessions/:id', requireAuth, validate(sessionIdParamSchema, 'params'), revokeSession);
router.post('/sessions/revoke-others', requireAuth, revokeOthers);
router.post('/sessions/revoke-all', requireAuth, revokeAll);
router.post('/change-password', requireAuth, authLimiter, validate(changePasswordSchema), changePassword);
router.get('/verification', requireAuth, verificationStatus);

module.exports = router;
