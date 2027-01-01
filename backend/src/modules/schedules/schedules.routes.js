const { Router } = require('express');
const { requireAuth, requireOnboardingComplete } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const {
  listSchedulesHandler,
  createScheduleHandler,
  updateScheduleHandler,
  deleteScheduleHandler,
  compareScheduleHandler,
} = require('./schedules.controller');
const {
  createScheduleSchema,
  updateScheduleSchema,
  scheduleIdParamSchema,
  peerIdParamSchema,
} = require('./schedules.validation');

const router = Router();

router.use('/schedules', requireAuth);

router.get('/schedules', listSchedulesHandler);
router.get(
  '/schedules/compare/:peerId',
  requireOnboardingComplete,
  validate(peerIdParamSchema, 'params'),
  compareScheduleHandler,
);
router.post('/schedules', validate(createScheduleSchema), createScheduleHandler);
router.put(
  '/schedules/:id',
  validate(scheduleIdParamSchema, 'params'),
  validate(updateScheduleSchema),
  updateScheduleHandler,
);
router.delete('/schedules/:id', validate(scheduleIdParamSchema, 'params'), deleteScheduleHandler);

module.exports = router;
