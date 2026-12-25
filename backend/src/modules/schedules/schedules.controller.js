const schedulesService = require('./schedules.service');

async function listSchedulesHandler(req, res, next) {
  try {
    const schedules = await schedulesService.listMySchedules(req.userId);
    return res.json({ schedules });
  } catch (err) {
    return next(err);
  }
}

async function createScheduleHandler(req, res, next) {
  try {
    const schedule = await schedulesService.createSchedule(req.userId, req.body);
    return res.status(201).json({ schedule });
  } catch (err) {
    return next(err);
  }
}

async function updateScheduleHandler(req, res, next) {
  try {
    const schedule = await schedulesService.updateSchedule(req.userId, req.params.id, req.body);
    return res.json({ schedule });
  } catch (err) {
    return next(err);
  }
}

async function deleteScheduleHandler(req, res, next) {
  try {
    const result = await schedulesService.deleteSchedule(req.userId, req.params.id);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function compareScheduleHandler(req, res, next) {
  try {
    const result = await schedulesService.compareWithPeer(req.userId, req.params.peerId);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listSchedulesHandler,
  createScheduleHandler,
  updateScheduleHandler,
  deleteScheduleHandler,
  compareScheduleHandler,
};
