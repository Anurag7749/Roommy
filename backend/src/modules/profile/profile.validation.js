const { z } = require('zod');

const visibilitySchema = z.enum(['PUBLIC', 'PRIVATE', 'HIDDEN']);
const accountStatusUpdateSchema = z.enum(['ACTIVE', 'PAUSED']);

const displayNameSchema = z
  .string()
  .trim()
  .min(2, 'Display name must be at least 2 characters')
  .max(50, 'Display name must be at most 50 characters');

const bioSchema = z.string().trim().max(500, 'Bio must be at most 500 characters');

const occupationTypeSchema = z
  .string()
  .trim()
  .max(100, 'Occupation type must be at most 100 characters')
  .refine((value) => value === '' || value.length >= 2, {
    message: 'Occupation type must be at least 2 characters',
  });

const updateProfileSchema = z
  .object({
    displayName: displayNameSchema.optional(),
    bio: bioSchema.optional(),
    occupationType: occupationTypeSchema.optional(),
    visibility: visibilitySchema.optional(),
    status: accountStatusUpdateSchema.optional(),
  })
  .strict()
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'At least one profile field is required',
  });

module.exports = { updateProfileSchema, visibilitySchema, accountStatusUpdateSchema };
