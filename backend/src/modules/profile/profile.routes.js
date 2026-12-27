const express = require('express');
const rateLimit = require('express-rate-limit');
const { Router } = express;
const { requireAuth } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const {
  getMyProfile,
  updateMyProfile,
  completeOnboardingHandler,
  uploadPhotoHandler,
  deletePhotoHandler,
  getPhotoFileHandler,
  deleteMyAccount,
} = require('./profile.controller');
const { updateProfileSchema, completeOnboardingSchema } = require('./profile.validation');

const router = Router();

const photoUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.PHOTO_UPLOAD_RATE_LIMIT_MAX || 15),
  keyGenerator: (req) => req.userId || req.ip,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many photo uploads. Please wait before trying again.',
      },
    });
  },
});

const rawPhotoParser = express.raw({
  type: ['image/jpeg', 'image/png', 'image/webp', 'application/octet-stream'],
  limit: '6mb',
});

router.use('/profile', requireAuth);

router.get('/profile/me', getMyProfile);
router.put('/profile/me', validate(updateProfileSchema), updateMyProfile);
router.post('/profile/onboarding/complete', validate(completeOnboardingSchema), completeOnboardingHandler);
router.post('/profile/photo', photoUploadLimiter, rawPhotoParser, uploadPhotoHandler);
router.delete('/profile/photo', deletePhotoHandler);
router.get('/profile/photo/file/:key', getPhotoFileHandler);
router.delete('/profile/me', deleteMyAccount);

module.exports = router;
