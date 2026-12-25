const { Router } = require('express');
const { requireAuth } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const {
  listSchedulesHandler,
  createScheduleHandler,
  updateScheduleHandler,
  deleteScheduleHandler,
} = require('./schedules.controller');
const {
  createScheduleSchema,
  updateScheduleSchema,
  scheduleIdParamSchema,
} = require('./schedules.validation');

const router = Router();

router.use('/schedules', requireAuth);

router.get('/schedules', listSchedulesHandler);
router.post('/schedules', validate(createScheduleSchema), createScheduleHandler);
router.put(
  '/schedules/:id',
  validate(scheduleIdParamSchema, 'params'),
  validate(updateScheduleSchema),
  updateScheduleHandler,
);
router.delete('/schedules/:id', validate(scheduleIdParamSchema, 'params'), deleteScheduleHandler);

module.exports = router;
