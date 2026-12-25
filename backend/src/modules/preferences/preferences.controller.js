const preferencesService = require('./preferences.service');

async function getPreferences(req, res, next) {
  try {
    const result = await preferencesService.getMyPreferences(req.userId);
    return res.json({ preferences: result });
  } catch (err) {
    return next(err);
  }
}

async function updatePreferences(req, res, next) {
  try {
    const result = await preferencesService.updateMyPreferences(req.userId, req.body);
    return res.json({ preferences: result });
  } catch (err) {
    return next(err);
  }
}

module.exports = { getPreferences, updatePreferences };
