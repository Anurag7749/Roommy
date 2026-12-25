const safetyService = require('./safety.service');

async function listBlocksHandler(req, res, next) {
  try {
    const blocks = await safetyService.listMyBlocks(req.userId);
    return res.json({ blocks });
  } catch (err) {
    return next(err);
  }
}

async function blockUserHandler(req, res, next) {
  try {
    const result = await safetyService.blockUser(req.userId, req.body);
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

async function unblockUserHandler(req, res, next) {
  try {
    const result = await safetyService.unblockUser(req.userId, req.params.blockedId);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function submitReportHandler(req, res, next) {
  try {
    const result = await safetyService.submitReport(req.userId, req.body);
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

async function listMyReportsHandler(req, res, next) {
  try {
    const reports = await safetyService.listMyReports(req.userId);
    return res.json({ reports });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listBlocksHandler,
  blockUserHandler,
  unblockUserHandler,
  submitReportHandler,
  listMyReportsHandler,
};

