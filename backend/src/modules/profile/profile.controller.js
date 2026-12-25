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

async function deleteMyAccount(req, res, next) {
  try {
    const result = await profileService.deleteMyAccount(req.userId);
    clearSessionCookie(res);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

module.exports = { getMyProfile, updateMyProfile, deleteMyAccount };
