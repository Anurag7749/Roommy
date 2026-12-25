const { Router } = require('express');
const { requireAuth } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const {
  createGroupHandler,
  listGroupsHandler,
  getGroupDetailHandler,
  inviteHandler,
  joinHandler,
  leaveHandler,
} = require('./groups.controller');
const { groupIdParamSchema, createGroupSchema, inviteMemberSchema } = require('./groups.validation');

const router = Router();

router.use('/groups', requireAuth);

router.get('/groups', listGroupsHandler);
router.post('/groups', validate(createGroupSchema), createGroupHandler);
router.get('/groups/:id', validate(groupIdParamSchema, 'params'), getGroupDetailHandler);
router.post(
  '/groups/:id/invites',
  validate(groupIdParamSchema, 'params'),
  validate(inviteMemberSchema),
  inviteHandler,
);
router.post('/groups/:id/join', validate(groupIdParamSchema, 'params'), joinHandler);
router.post('/groups/:id/leave', validate(groupIdParamSchema, 'params'), leaveHandler);

module.exports = router;

