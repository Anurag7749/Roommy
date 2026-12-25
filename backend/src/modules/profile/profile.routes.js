const { Router } = require('express');
const { requireAuth } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const { getMyProfile, updateMyProfile, deleteMyAccount } = require('./profile.controller');
const { updateProfileSchema } = require('./profile.validation');

const router = Router();

router.use('/profile', requireAuth);

router.get('/profile/me', getMyProfile);
router.put('/profile/me', validate(updateProfileSchema), updateMyProfile);
router.delete('/profile/me', deleteMyAccount);

module.exports = router;
