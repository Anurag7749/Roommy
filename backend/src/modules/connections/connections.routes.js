const { Router } = require('express');
const { requireAuth, requireOnboardingComplete } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const {
  listConnectionsHandler,
  sendConnectionHandler,
  acceptConnectionHandler,
  declineConnectionHandler,
  revokeConnectionHandler,
  contactConsentHandler,
} = require('./connections.controller');
const {
  connectionIdParamSchema,
  createConnectionSchema,
  contactConsentSchema,
} = require('./connections.validation');

const router = Router();

router.use('/connections', requireAuth, requireOnboardingComplete);

router.get('/connections', listConnectionsHandler);
router.post('/connections', validate(createConnectionSchema), sendConnectionHandler);
router.post('/connections/:id/accept', validate(connectionIdParamSchema, 'params'), acceptConnectionHandler);
router.post('/connections/:id/decline', validate(connectionIdParamSchema, 'params'), declineConnectionHandler);
router.post('/connections/:id/revoke', validate(connectionIdParamSchema, 'params'), revokeConnectionHandler);
router.put(
  '/connections/:id/contact-consent',
  validate(connectionIdParamSchema, 'params'),
  validate(contactConsentSchema),
  contactConsentHandler,
);

module.exports = router;

