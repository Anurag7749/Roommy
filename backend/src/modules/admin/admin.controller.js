const adminService = require('./admin.service');

async function listReportsQueueHandler(req, res, next) {
  try {
    const result = await adminService.listReportsQueue(req.userId, req.query);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function applyReportActionHandler(req, res, next) {
  try {
    const result = await adminService.applyReportAction(req.userId, req.params.id, req.body);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function listAuditLogsHandler(req, res, next) {
  try {
    const result = await adminService.listAuditLogs(req.query);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listReportsQueueHandler,
  applyReportActionHandler,
  listAuditLogsHandler,
};

