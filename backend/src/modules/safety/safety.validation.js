const { z } = require('zod');

const blockUserSchema = z
  .object({
    blockedId: z.string().uuid('Invalid user ID'),
  })
  .strict();

const blockedIdParamSchema = z
  .object({
    blockedId: z.string().uuid('Invalid user ID'),
  })
  .strict();

const createReportSchema = z
  .object({
    targetType: z.enum(['USER', 'MESSAGE', 'GROUP']),
    targetId: z.string().uuid('Invalid target ID'),
    category: z.string().trim().min(2, 'Category is required').max(80, 'Category is too long'),
    details: z.string().trim().max(1000, 'Details must be at most 1000 characters').nullable().optional(),
  })
  .strict();

module.exports = {
  blockUserSchema,
  blockedIdParamSchema,
  createReportSchema,
};

