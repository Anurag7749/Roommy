const profileService = require('./profile.service');
const { clearSessionCookie } = require('../auth/auth.controller');

async function getMyProfile(req, res, next) {
  try {
    const profile = await profileService.getMyProfile(req.userId);
    return res.json({ profile });
  } catch (err) {
    return next(err);
  }
}

async function updateMyProfile(req, res, next) {
  try {
    const profile = await profileService.updateMyProfile(req.userId, req.body);
    return res.json({ profile });
  } catch (err) {
    return next(err);
  }
}

async function completeOnboardingHandler(req, res, next) {
  try {
    const result = await profileService.completeOnboarding(req.userId, req.body);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function uploadPhotoHandler(req, res, next) {
  try {
    const result = await profileService.uploadMyPhoto(req.userId, req.body);
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

async function deletePhotoHandler(req, res, next) {
  try {
    const result = await profileService.deleteMyPhoto(req.userId);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function getPhotoFileHandler(req, res, next) {
  try {
    const buffer = await profileService.getAuthorizedPhoto(
      req.userId,
      req.params.key,
      req.query.exp,
      req.query.sig,
    );
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(buffer);
  } catch (err) {
    return next(err);
  }
}

async function deleteMyAccount(req, res, next) {
  try {
    const result = await profileService.deleteMyAccount(req.userId);
    clearSessionCookie(res);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getMyProfile,
  updateMyProfile,
  completeOnboardingHandler,
  uploadPhotoHandler,
  deletePhotoHandler,
  getPhotoFileHandler,
  deleteMyAccount,
};
