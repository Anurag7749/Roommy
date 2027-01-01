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
    const result = await adminService.listAuditLogs(req.userId, req.query);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function listVerificationRecordsHandler(req, res, next) {
  try {
    const result = await adminService.listVerificationRecords(req.userId, req.query);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function getEmailDiagnosticsHandler(req, res, next) {
  try {
    const result = await adminService.getAdminEmailDiagnostics(req.userId, req.query);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function sendTestEmailHandler(req, res, next) {
  try {
    const result = await adminService.sendAdminTestEmail(req.userId, req.body);
    return res.status(result.sent ? 200 : 503).json(result);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listReportsQueueHandler,
  applyReportActionHandler,
  listAuditLogsHandler,
  listVerificationRecordsHandler,
  getEmailDiagnosticsHandler,
  sendTestEmailHandler,
};
