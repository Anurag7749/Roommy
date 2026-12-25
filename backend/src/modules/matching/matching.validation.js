const { z } = require('zod');

const matchesQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    city: z.string().trim().max(100).optional(),
    area: z.string().trim().max(100).optional(),
    minScore: z.coerce.number().min(0).max(100).optional(),
    includeConflicts: z
      .enum(['true', 'false'])
      .optional()
      .transform((val) => val === 'true'),
  })
  .strict();

const matchIdParamSchema = z
  .object({
    id: z.string().uuid('Invalid match ID'),
  })
  .strict();

module.exports = { matchesQuerySchema, matchIdParamSchema };

