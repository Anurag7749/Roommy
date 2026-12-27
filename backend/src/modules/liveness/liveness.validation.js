const { z } = require('zod');

const CHALLENGE_STEP_SCHEMA = z.enum(['BLINK', 'NOD']);

const ERROR_CODE_SCHEMA = z.enum([
  'NO_FACE',
  'MULTIPLE_FACES',
  'LOW_LIGHT',
  'FACE_TOO_CLOSE',
  'FACE_TOO_FAR',
  'OUT_OF_FRAME',
  'DETECTION_FAILED',
  'TIMEOUT',
  'PERMISSION_DENIED',
]);

const stepTimingSchema = z
  .object({
    step: CHALLENGE_STEP_SCHEMA,
    startedAtMs: z.number().finite().nonnegative(),
    peakAtMs: z.number().finite().nonnegative(),
    completedAtMs: z.number().finite().nonnegative(),
    frameCount: z.number().int().min(1).max(10000),
  })
  .strict();

const startChallengeSchema = z
  .object({
    consentGiven: z.literal(true, {
      errorMap: () => ({ message: 'Please confirm camera processing consent before starting.' }),
    }),
  })
  .strict();

// Note: Intentionally `.strict()` and does NOT accept any client-supplied `verified: true` flag.
const submitChallengeSchema = z
  .object({
    challengeId: z.string().uuid('Invalid challenge ID'),
    nonce: z
      .string({ required_error: 'Challenge nonce is required' })
      .trim()
      .min(32, 'Invalid challenge nonce')
      .max(128, 'Invalid challenge nonce'),
    stepTimings: z.array(stepTimingSchema).max(2).optional(),
    errorCode: ERROR_CODE_SCHEMA.optional(),
  })
  .strict()
  .refine(
    (v) => Boolean(v.errorCode) || (Array.isArray(v.stepTimings) && v.stepTimings.length === 2),
    { message: 'Challenge step timings or errorCode is required.' },
  );

module.exports = {
  startChallengeSchema,
  submitChallengeSchema,
  CHALLENGE_STEP_SCHEMA,
  ERROR_CODE_SCHEMA,
};
