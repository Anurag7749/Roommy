const { Router } = require('express');
const { requireAuth } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const { getPreferences, updatePreferences } = require('./preferences.controller');
const { updatePreferencesSchema } = require('./preferences.validation');

const router = Router();

router.use('/profile/preferences', requireAuth);

router.get('/profile/preferences', getPreferences);
router.put('/profile/preferences', validate(updatePreferencesSchema), updatePreferences);

module.exports = router;
