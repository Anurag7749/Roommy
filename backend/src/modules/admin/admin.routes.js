const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { requireAuth, requireRole } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const {
  listReportsQueueHandler,
  applyReportActionHandler,
  listAuditLogsHandler,
  listVerificationRecordsHandler,
  getEmailDiagnosticsHandler,
  sendTestEmailHandler,
} = require('./admin.controller');
const {
  reportIdParamSchema,
  adminReportsQuerySchema,
  reportActionSchema,
  auditLogsQuerySchema,
  adminVerificationRecordsQuerySchema,
  adminEmailDiagnosticsQuerySchema,
  adminTestEmailSchema,
} = require('./admin.validation');

const router = Router();

const testEmailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many test emails sent. Please wait before trying again.',
      },
    });
  },
});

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
router.get(
  '/admin/verification-records',
  requireRole(['ADMIN']),
  validate(adminVerificationRecordsQuerySchema, 'query'),
  listVerificationRecordsHandler,
);
router.get(
  '/admin/email/diagnostics',
  requireRole(['ADMIN']),
  validate(adminEmailDiagnosticsQuerySchema, 'query'),
  getEmailDiagnosticsHandler,
);
router.post(
  '/admin/email/test',
  requireRole(['ADMIN']),
  testEmailLimiter,
  validate(adminTestEmailSchema),
  sendTestEmailHandler,
);

module.exports = router;
