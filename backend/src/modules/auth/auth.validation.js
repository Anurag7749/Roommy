const { z } = require('zod');
const { validate } = require('../../middleware/validate');

const emailSchema = z
  .string({
    required_error: 'Email is required',
    invalid_type_error: 'Email must be a string',
  })
  .trim()
  .toLowerCase()
  .email('Please provide a valid email address');

const passwordSchema = z
  .string({
    required_error: 'Password is required',
    invalid_type_error: 'Password must be a string',
  })
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters');

const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[1-9]\d{6,14}$/, 'Please provide a valid phone number');

const registerSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    phone: phoneSchema.optional(),
  })
  .strict();

const loginSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
  })
  .strict();

const recoverySchema = z
  .object({
    email: emailSchema,
  })
  .strict();

const confirmRecoverySchema = z
  .object({
    token: z
      .string({ required_error: 'Reset token is required' })
      .trim()
      .min(32, 'Invalid reset token')
      .max(128, 'Invalid reset token'),
    newPassword: passwordSchema,
  })
  .strict();

module.exports = {
  registerSchema,
  loginSchema,
  recoverySchema,
  confirmRecoverySchema,
  validate,
};
