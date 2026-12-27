const { z } = require('zod');

const visibilitySchema = z.enum(['PUBLIC', 'PRIVATE', 'HIDDEN']);
const scheduleVisibilitySchema = z.enum(['SUMMARY', 'CONNECTIONS', 'HIDDEN']);
const accountStatusUpdateSchema = z.enum(['ACTIVE', 'PAUSED']);

const displayNameSchema = z
  .string()
  .trim()
  .min(2, 'Display name must be at least 2 characters')
  .max(50, 'Display name must be at most 50 characters');

const bioSchema = z.string().trim().max(500, 'Bio must be at most 500 characters');

const optionalTextSchema = (label) =>
  z
    .string()
    .trim()
    .max(100, `${label} must be at most 100 characters`)
    .refine((value) => value === '' || value.length >= 2, {
      message: `${label} must be at least 2 characters`,
    });

const updateProfileSchema = z
  .object({
    displayName: displayNameSchema.optional(),
    bio: bioSchema.optional(),
    occupationType: optionalTextSchema('Occupation type').optional(),
    currentCity: optionalTextSchema('Current city').nullable().optional(),
    showAvatar: z.boolean().optional(),
    visibility: visibilitySchema.optional(),
    scheduleVisibility: scheduleVisibilitySchema.optional(),
    status: accountStatusUpdateSchema.optional(),
  })
  .strict()
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'At least one profile field is required',
  });

const completeOnboardingSchema = z
  .object({
    visibility: visibilitySchema.default('HIDDEN'),
    showAvatar: z.boolean().optional(),
  })
  .strict();

module.exports = {
  updateProfileSchema,
  completeOnboardingSchema,
  visibilitySchema,
  scheduleVisibilitySchema,
  accountStatusUpdateSchema,
};
