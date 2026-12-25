const { z } = require('zod');

const preferenceLevelSchema = z.enum(['MUST', 'PREFERRED', 'FLEXIBLE']);

const lifestyleValueSchema = z
  .union([
    z.string().trim().max(120, 'Lifestyle value is too long'),
    z.number().finite(),
    z.boolean(),
    z.null(),
    z
      .object({
        choice: z.string().trim().max(120, 'Lifestyle value is too long'),
        private: z.boolean().default(false),
      })
      .strict(),
  ])
  .optional();

const lifestylePreferenceSchema = z
  .object({
    category: z.string().trim().min(1, 'Category is required').max(100, 'Category is too long'),
    level: preferenceLevelSchema.default('FLEXIBLE'),
    value: lifestyleValueSchema,
  })
  .strict();

const locationPreferenceSchema = z
  .object({
    cityId: z.string().trim().max(100, 'City is too long').nullable().optional(),
    areaId: z.string().trim().max(100, 'Area is too long').nullable().optional(),
    level: preferenceLevelSchema.default('FLEXIBLE'),
  })
  .strict();

const budgetPreferenceSchema = z
  .object({
    minMonthly: z.number().finite().min(0, 'Minimum budget cannot be negative').max(10000000).nullable().optional(),
    maxMonthly: z.number().finite().min(0, 'Maximum budget cannot be negative').max(10000000).nullable().optional(),
    currency: z.string().trim().toUpperCase().length(3, 'Currency must be a 3-letter code').optional(),
    period: z.enum(['MONTHLY']).optional(),
    expenseAssumptions: z.string().trim().max(300, 'Expense assumptions must be at most 300 characters').nullable().optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.minMonthly === undefined ||
      value.minMonthly === null ||
      value.maxMonthly === undefined ||
      value.maxMonthly === null ||
      value.minMonthly <= value.maxMonthly,
    { message: 'minMonthly must be less than or equal to maxMonthly' },
  );

const isoDateStringSchema = z
  .string()
  .trim()
  .refine((val) => !Number.isNaN(Date.parse(val)), { message: 'Invalid move date' });

const movePreferenceSchema = z
  .object({
    moveWindowStart: isoDateStringSchema.nullable().optional(),
    moveWindowEnd: isoDateStringSchema.nullable().optional(),
    moveFlexibilityDays: z.number().int().min(0).max(180).nullable().optional(),
  })
  .strict()
  .refine(
    (value) => {
      if (!value.moveWindowStart || !value.moveWindowEnd) return true;
      return Date.parse(value.moveWindowStart) <= Date.parse(value.moveWindowEnd);
    },
    { message: 'moveWindowEnd must be on or after moveWindowStart' },
  );

const updatePreferencesSchema = z
  .object({
    lifestylePreferences: z.array(lifestylePreferenceSchema).max(50).optional(),
    locationPreference: locationPreferenceSchema.optional(),
    budgetPreference: budgetPreferenceSchema.optional(),
    movePreference: movePreferenceSchema.optional(),
  })
  .strict()
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'At least one preference field is required',
  });

module.exports = {
  updatePreferencesSchema,
  preferenceLevelSchema,
  lifestylePreferenceSchema,
  locationPreferenceSchema,
  budgetPreferenceSchema,
  movePreferenceSchema,
};
