const { z } = require('zod');

const reportIdParamSchema = z
  .object({
    id: z.string().uuid('Invalid report ID'),
  })
  .strict();

const adminReportsQuerySchema = z
  .object({
    status: z.enum(['OPEN', 'REVIEWING', 'RESOLVED', 'DISMISSED']).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

const reportActionSchema = z
  .object({
    status: z.enum(['REVIEWING', 'RESOLVED', 'DISMISSED']),
    resolutionNote: z.string().trim().max(1000).nullable().optional(),
    messageModerationStatus: z.enum(['VISIBLE', 'FLAGGED', 'REMOVED']).optional(),
  })
  .strict();

const auditLogsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    action: z.string().trim().max(80).optional(),
    resourceType: z.string().trim().max(80).optional(),
  })
  .strict();

const adminVerificationRecordsQuerySchema = z
  .object({
    userId: z.string().uuid('Invalid user ID').optional(),
    type: z.string().trim().max(60).optional(),
    status: z.string().trim().max(60).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

const adminEmailDiagnosticsQuerySchema = z
  .object({
    checkTransport: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => v === 'true'),
  })
  .strict();

const adminTestEmailSchema = z
  .object({
    to: z
      .string({ required_error: 'Recipient email is required' })
      .trim()
      .toLowerCase()
      .email('Please provide a valid recipient email address'),
  })
  .strict();

module.exports = {
  reportIdParamSchema,
  adminReportsQuerySchema,
  reportActionSchema,
  auditLogsQuerySchema,
  adminVerificationRecordsQuerySchema,
  adminEmailDiagnosticsQuerySchema,
  adminTestEmailSchema,
};

