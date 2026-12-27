import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const app = require('../src/app');
const prisma = require('../src/lib/prisma');
const { hashToken } = require('../src/lib/tokens');
const livenessService = require('../src/modules/liveness/liveness.service');
const { submitChallengeSchema } = require('../src/modules/liveness/liveness.validation');

function makeValidTimings(sequence) {
  const first = {
    step: sequence[0],
    startedAtMs: 1000,
    peakAtMs: 1400,
    completedAtMs: 1800,
    frameCount: 12,
  };
  const second = {
    step: sequence[1],
    startedAtMs: 2000,
    peakAtMs: 2600,
    completedAtMs: 3200,
    frameCount: 18,
  };
  return [first, second];
}

describe('Stage 5: Eye blink & head nod camera challenge security', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('requires authentication on all liveness endpoints (401)', async () => {
    expect((await request(app).get('/api/v1/liveness/status')).status).toBe(401);
    expect((await request(app).post('/api/v1/liveness/challenges')).status).toBe(401);
    expect((await request(app).post('/api/v1/liveness/challenges/submit')).status).toBe(401);
  });

  it('rejects client-supplied verified: true boolean via strict Zod schema', () => {
    const res = submitChallengeSchema.safeParse({
      challengeId: '00000000-0000-0000-0000-000000000001',
      nonce: 'a'.repeat(48),
      verified: true,
      stepTimings: makeValidTimings(['BLINK', 'NOD']),
    });
    expect(res.success).toBe(false);
  });

  it('validates both random sequences (BLINK->NOD and NOD->BLINK) and rejects single-frame / wrong-order / robotic timings', () => {
    expect(livenessService.validateStepTimings(['BLINK', 'NOD'], makeValidTimings(['BLINK', 'NOD'])).ok).toBe(true);
    expect(livenessService.validateStepTimings(['NOD', 'BLINK'], makeValidTimings(['NOD', 'BLINK'])).ok).toBe(true);

    // Wrong order
    expect(livenessService.validateStepTimings(['BLINK', 'NOD'], makeValidTimings(['NOD', 'BLINK'])).ok).toBe(false);

    // Single frame blink rejected
    const singleFrame = makeValidTimings(['BLINK', 'NOD']);
    singleFrame[0].frameCount = 1;
    expect(livenessService.validateStepTimings(['BLINK', 'NOD'], singleFrame)).toMatchObject({
      ok: false,
      status: 'RETRY_REQUIRED',
    });

    // Too fast / robotic (< 180ms) -> REVIEW_REQUIRED
    const tooFast = makeValidTimings(['BLINK', 'NOD']);
    tooFast[0].peakAtMs = 1020;
    tooFast[0].completedAtMs = 1050;
    expect(livenessService.validateStepTimings(['BLINK', 'NOD'], tooFast)).toMatchObject({
      ok: false,
      status: 'REVIEW_REQUIRED',
    });
  });

  it('requires explicit consent when starting a challenge', async () => {
    await expect(livenessService.startChallenge('u-1', { consentGiven: false })).rejects.toMatchObject({
      status: 400,
    });
  });

  it('rejects replayed completed challenges (409), expired challenges (400), and invalid nonces (400)', async () => {
    const rawNonce = 'n'.repeat(48);
    vi.spyOn(prisma.livenessChallenge, 'findFirst').mockResolvedValue({
      id: 'ch-1',
      userId: 'u-1',
      nonceHash: hashToken(rawNonce),
      sequence: ['BLINK', 'NOD'],
      status: 'PASSED',
      attempts: 1,
      maxAttempts: 3,
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(
      livenessService.submitChallenge('u-1', {
        challengeId: 'ch-1',
        nonce: rawNonce,
        stepTimings: makeValidTimings(['BLINK', 'NOD']),
      }),
    ).rejects.toMatchObject({ status: 409, code: 'CONFLICT' });

    await expect(
      livenessService.submitChallenge('u-1', {
        challengeId: 'ch-1',
        nonce: 'w'.repeat(48),
        stepTimings: makeValidTimings(['BLINK', 'NOD']),
      }),
    ).rejects.toMatchObject({ status: 400 });

    vi.spyOn(prisma.livenessChallenge, 'findFirst').mockResolvedValue({
      id: 'ch-exp',
      userId: 'u-1',
      nonceHash: hashToken(rawNonce),
      sequence: ['NOD', 'BLINK'],
      status: 'IN_PROGRESS',
      attempts: 0,
      maxAttempts: 3,
      expiresAt: new Date(Date.now() - 5000),
    });
    vi.spyOn(prisma.livenessChallenge, 'update').mockResolvedValue({});
    await expect(
      livenessService.submitChallenge('u-1', {
        challengeId: 'ch-exp',
        nonce: rawNonce,
        stepTimings: makeValidTimings(['NOD', 'BLINK']),
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('tracks retry attempts and transitions to FAILED at maxAttempts', async () => {
    const rawNonce = 'r'.repeat(48);
    vi.spyOn(prisma.livenessChallenge, 'findFirst').mockResolvedValue({
      id: 'ch-retry',
      userId: 'u-1',
      nonceHash: hashToken(rawNonce),
      sequence: ['BLINK', 'NOD'],
      status: 'RETRY_REQUIRED',
      attempts: 2,
      maxAttempts: 3,
      expiresAt: new Date(Date.now() + 60_000),
    });
    vi.spyOn(prisma.livenessChallenge, 'update').mockResolvedValue({});

    const res = await livenessService.submitChallenge('u-1', {
      challengeId: 'ch-retry',
      nonce: rawNonce,
      errorCode: 'NO_FACE',
    });
    expect(res.status).toBe('FAILED');
    expect(res.attemptsRemaining).toBe(0);
  });
});
