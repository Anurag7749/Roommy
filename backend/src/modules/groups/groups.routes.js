const { Router } = require('express');
const { requireAuth, requireOnboardingComplete } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const {
  createGroupHandler,
  updateGroupHandler,
  listGroupsHandler,
  getGroupDetailHandler,
  inviteHandler,
  joinHandler,
  declineInviteHandler,
  leaveHandler,
  removeMemberHandler,
} = require('./groups.controller');
const {
  groupIdParamSchema,
  groupMemberParamSchema,
  createGroupSchema,
  updateGroupSchema,
  inviteMemberSchema,
} = require('./groups.validation');

const router = Router();

router.use('/groups', requireAuth, requireOnboardingComplete);

router.get('/groups', listGroupsHandler);
router.post('/groups', validate(createGroupSchema), createGroupHandler);
router.get('/groups/:id', validate(groupIdParamSchema, 'params'), getGroupDetailHandler);
router.put(
  '/groups/:id',
  validate(groupIdParamSchema, 'params'),
  validate(updateGroupSchema),
  updateGroupHandler,
);
router.post(
  '/groups/:id/invites',
  validate(groupIdParamSchema, 'params'),
  validate(inviteMemberSchema),
  inviteHandler,
);
router.post('/groups/:id/join', validate(groupIdParamSchema, 'params'), joinHandler);
router.post('/groups/:id/decline', validate(groupIdParamSchema, 'params'), declineInviteHandler);
router.post('/groups/:id/leave', validate(groupIdParamSchema, 'params'), leaveHandler);
router.delete(
  '/groups/:id/members/:userId',
  validate(groupMemberParamSchema, 'params'),
  removeMemberHandler,
);

module.exports = router;
