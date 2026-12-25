const { Router } = require('express');
const { requireAuth, requireRole } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const {
  listReportsQueueHandler,
  applyReportActionHandler,
  listAuditLogsHandler,
} = require('./admin.controller');
const {
  reportIdParamSchema,
  adminReportsQuerySchema,
  reportActionSchema,
  auditLogsQuerySchema,
} = require('./admin.validation');

const router = Router();

router.use('/admin', requireAuth);

router.get(
  '/admin/reports',
  requireRole(['MODERATOR', 'ADMIN']),
  validate(adminReportsQuerySchema, 'query'),
  listReportsQueueHandler,
);
router.post(
  '/admin/reports/:id/action',
  requireRole(['MODERATOR', 'ADMIN']),
  validate(reportIdParamSchema, 'params'),
  validate(reportActionSchema),
  applyReportActionHandler,
);
router.get(
  '/admin/audit-logs',
  requireRole(['ADMIN']),
  validate(auditLogsQuerySchema, 'query'),
  listAuditLogsHandler,
);

module.exports = router;

