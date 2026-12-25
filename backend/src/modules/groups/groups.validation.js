const { z } = require('zod');

const groupIdParamSchema = z
  .object({
    id: z.string().uuid('Invalid group ID'),
  })
  .strict();

const groupMemberParamSchema = z
  .object({
    id: z.string().uuid('Invalid group ID'),
    userId: z.string().uuid('Invalid user ID'),
  })
  .strict();

const isoDateString = z
  .string()
  .trim()
  .refine((val) => !Number.isNaN(Date.parse(val)), { message: 'Invalid date' });

const baseGroupFields = {
  name: z.string().trim().min(2, 'Group name must be at least 2 characters').max(80, 'Group name is too long'),
  cityId: z.string().trim().max(100).nullable().optional(),
  areaId: z.string().trim().max(100).nullable().optional(),
  budgetMin: z.number().finite().min(0).max(10000000).nullable().optional(),
  budgetMax: z.number().finite().min(0).max(10000000).nullable().optional(),
  currency: z.string().trim().toUpperCase().length(3).default('INR'),
  moveWindowStart: isoDateString.nullable().optional(),
  moveWindowEnd: isoDateString.nullable().optional(),
  maxMembers: z.number().int().min(2, 'Group must allow at least 2 members').max(8, 'Group size limit is 8').default(4),
};

const createGroupSchema = z
  .object(baseGroupFields)
  .strict()
  .refine(
    (v) => v.budgetMin == null || v.budgetMax == null || v.budgetMin <= v.budgetMax,
    { message: 'budgetMin must be less than or equal to budgetMax' },
  )
  .refine(
    (v) => !v.moveWindowStart || !v.moveWindowEnd || Date.parse(v.moveWindowStart) <= Date.parse(v.moveWindowEnd),
    { message: 'moveWindowEnd must be on or after moveWindowStart' },
  );

const updateGroupSchema = z
  .object({
    name: baseGroupFields.name.optional(),
    cityId: baseGroupFields.cityId,
    areaId: baseGroupFields.areaId,
    budgetMin: baseGroupFields.budgetMin,
    budgetMax: baseGroupFields.budgetMax,
    currency: z.string().trim().toUpperCase().length(3).optional(),
    moveWindowStart: baseGroupFields.moveWindowStart,
    moveWindowEnd: baseGroupFields.moveWindowEnd,
    maxMembers: z.number().int().min(2).max(8).optional(),
  })
  .strict()
  .refine((v) => Object.values(v).some((val) => val !== undefined), {
    message: 'At least one group field is required',
  })
  .refine(
    (v) => v.budgetMin == null || v.budgetMax == null || v.budgetMin <= v.budgetMax,
    { message: 'budgetMin must be less than or equal to budgetMax' },
  )
  .refine(
    (v) => !v.moveWindowStart || !v.moveWindowEnd || Date.parse(v.moveWindowStart) <= Date.parse(v.moveWindowEnd),
    { message: 'moveWindowEnd must be on or after moveWindowStart' },
  );

const inviteMemberSchema = z
  .object({
    userId: z.string().uuid('Invalid user ID'),
  })
  .strict();

module.exports = {
  groupIdParamSchema,
  groupMemberParamSchema,
  createGroupSchema,
  updateGroupSchema,
  inviteMemberSchema,
};
