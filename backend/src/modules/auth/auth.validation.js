const { z } = require('zod');
const { validate } = require('../../middleware/validate');

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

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
    acceptTerms: z.literal(true, {
      errorMap: () => ({ message: 'You must accept the Terms and Conditions' }),
    }),
    acceptPrivacy: z.literal(true, {
      errorMap: () => ({ message: 'You must accept the Privacy Policy' }),
    }),
    confirmAge18: z.literal(true, {
      errorMap: () => ({ message: 'You must be at least 18 years old to register' }),
    }),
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

const verifyEmailSchema = z
  .object({
    token: z
      .string({ required_error: 'Verification token is required' })
      .trim()
      .min(32, 'Invalid verification token')
      .max(128, 'Invalid verification token'),
  })
  .strict();

const resendVerificationSchema = z
  .object({
    email: emailSchema,
  })
  .strict();

const googleTokenSchema = z
  .object({
    idToken: z
      .string({ required_error: 'Google credential is required' })
      .trim()
      .min(20, 'Invalid Google credential')
      .max(8192, 'Invalid Google credential'),
  })
  .strict();

const googleSignupSchema = z
  .object({
    idToken: z
      .string({ required_error: 'Google credential is required' })
      .trim()
      .min(20, 'Invalid Google credential')
      .max(8192, 'Invalid Google credential'),
    displayName: z
      .string()
      .trim()
      .min(2, 'Display name must be at least 2 characters')
      .max(50, 'Display name must be at most 50 characters')
      .optional(),
    acceptTerms: z.literal(true, {
      errorMap: () => ({ message: 'You must accept the Terms and Conditions' }),
    }),
    acceptPrivacy: z.literal(true, {
      errorMap: () => ({ message: 'You must accept the Privacy Policy' }),
    }),
    confirmAge18: z.literal(true, {
      errorMap: () => ({ message: 'You must be at least 18 years old to register' }),
    }),
  })
  .strict();

const sessionIdParamSchema = z
  .object({
    id: z.string().uuid('Invalid session ID'),
  })
  .strict();

const changePasswordSchema = z
  .object({
    currentPassword: passwordSchema,
    newPassword: passwordSchema,
  })
  .strict()
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: 'New password must be different from your current password',
  });

module.exports = {
  normalizeEmail,
  registerSchema,
  loginSchema,
  recoverySchema,
  confirmRecoverySchema,
  verifyEmailSchema,
  resendVerificationSchema,
  googleTokenSchema,
  googleSignupSchema,
  sessionIdParamSchema,
  changePasswordSchema,
  validate,
};
