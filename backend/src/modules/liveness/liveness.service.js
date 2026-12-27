const crypto = require('crypto');
const prisma = require('../../lib/prisma');
const { generateToken, hashToken } = require('../../lib/tokens');
const { recordAudit } = require('../../lib/audit');
const { badRequest, conflict, notFound, rateLimited } = require('../../lib/errors');
const { CURRENT_CONSENT_NOTICE_VERSION } = require('../../lib/constants');

const CHALLENGE_TTL_SECONDS = Number(process.env.LIVENESS_CHALLENGE_TTL_SECONDS || 120);
const MAX_CHALLENGE_ATTEMPTS = Number(process.env.LIVENESS_MAX_ATTEMPTS || 3);
const MIN_FRAMES_PER_STEP = 3;
const MIN_STEP_DURATION_MS = 180;
const MAX_STEP_DURATION_MS = 25_000;
const LIVENESS_METHOD = 'experimental_client_landmark_v1';

const FRIENDLY_ERROR_MESSAGES = {
  NO_FACE: 'No face was detected. Center your face inside the frame and try again.',
  MULTIPLE_FACES: 'Multiple faces were detected. Make sure only you are in the camera view.',
  LOW_LIGHT: 'Lighting was too low. Move to a brighter area and try again.',
  FACE_TOO_CLOSE: 'Your face was too close. Move slightly back and try again.',
  FACE_TOO_FAR: 'Your face was too far away. Move a little closer and try again.',
  OUT_OF_FRAME: 'Keep your whole face inside the camera frame and try again.',
  DETECTION_FAILED: 'We could not detect facial landmarks clearly. Try again with even lighting.',
  TIMEOUT: 'This challenge timed out. Start a new challenge when ready.',
  PERMISSION_DENIED: 'Camera access was denied. Enable camera permission in your browser to try again.',
};

function timingSafeHexEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

function pickRandomSequence() {
  return crypto.randomInt(0, 2) === 0 ? ['BLINK', 'NOD'] : ['NOD', 'BLINK'];
}

function validateStepTimings(expectedSequence, stepTimings) {
  if (!Array.isArray(stepTimings) || stepTimings.length !== expectedSequence.length) {
    return { ok: false, status: 'RETRY_REQUIRED', reason: 'Incomplete challenge steps.' };
  }

  let prevCompleted = -1;
  for (let i = 0; i < expectedSequence.length; i += 1) {
    const timing = stepTimings[i];
    if (!timing || timing.step !== expectedSequence[i]) {
      return { ok: false, status: 'RETRY_REQUIRED', reason: 'Challenge steps were not completed in the requested order.' };
    }
    if (timing.frameCount < MIN_FRAMES_PER_STEP) {
      return { ok: false, status: 'RETRY_REQUIRED', reason: 'Please hold still and complete each movement across multiple frames.' };
    }
    if (timing.startedAtMs > timing.peakAtMs || timing.peakAtMs > timing.completedAtMs) {
      return { ok: false, status: 'REVIEW_REQUIRED', reason: 'Challenge timing could not be validated.' };
    }
    const durationMs = timing.completedAtMs - timing.startedAtMs;
    if (durationMs < MIN_STEP_DURATION_MS) {
      return { ok: false, status: 'REVIEW_REQUIRED', reason: 'Movement completed too quickly to validate. Please try again.' };
    }
    if (durationMs > MAX_STEP_DURATION_MS) {
      return { ok: false, status: 'RETRY_REQUIRED', reason: 'Movement took too long. Please start a fresh attempt.' };
    }
    if (prevCompleted >= 0 && timing.startedAtMs < prevCompleted) {
      return { ok: false, status: 'REVIEW_REQUIRED', reason: 'Challenge step order overlapped unexpectedly.' };
    }
    prevCompleted = timing.completedAtMs;
  }

  const totalDurationMs = Math.round(
    stepTimings[stepTimings.length - 1].completedAtMs - stepTimings[0].startedAtMs,
  );
  return {
    ok: true,
    summary: {
      method: LIVENESS_METHOD,
      stepCount: stepTimings.length,
      durationMs: totalDurationMs,
      blinkDurationMs: Math.round(
        (stepTimings.find((t) => t.step === 'BLINK')?.completedAtMs || 0) -
          (stepTimings.find((t) => t.step === 'BLINK')?.startedAtMs || 0),
      ),
      nodDurationMs: Math.round(
        (stepTimings.find((t) => t.step === 'NOD')?.completedAtMs || 0) -
          (stepTimings.find((t) => t.step === 'NOD')?.startedAtMs || 0),
      ),
    },
  };
}

async function startChallenge(userId, { consentGiven }) {
  if (consentGiven !== true) {
    throw badRequest('Please confirm camera processing consent before starting.');
  }

  const now = new Date();
  const nonce = generateToken(24);
  const nonceHash = hashToken(nonce);
  const sequence = pickRandomSequence();
  const expiresAt = new Date(now.getTime() + CHALLENGE_TTL_SECONDS * 1000);

  const challenge = await prisma.$transaction(async (tx) => {
    await tx.livenessChallenge.updateMany({
      where: { userId, status: 'IN_PROGRESS' },
      data: { status: 'EXPIRED' },
    });

    if (tx.consentRecord?.create) {
      await tx.consentRecord.create({
        data: {
          userId,
          purpose: 'CAMERA_LIVENESS_PROCESSING',
          noticeVersion: CURRENT_CONSENT_NOTICE_VERSION,
          status: 'GRANTED',
          timestamp: now,
        },
      });
    }

    return tx.livenessChallenge.create({
      data: {
        userId,
        nonceHash,
        sequence,
        status: 'IN_PROGRESS',
        attempts: 0,
        maxAttempts: MAX_CHALLENGE_ATTEMPTS,
        expiresAt,
      },
      select: {
        id: true,
        sequence: true,
        status: true,
        expiresAt: true,
        maxAttempts: true,
      },
    });
  });

  return {
    challengeId: challenge.id,
    nonce,
    sequence: challenge.sequence,
    status: challenge.status,
    expiresAt: challenge.expiresAt,
    maxAttempts: challenge.maxAttempts,
    ttlSeconds: CHALLENGE_TTL_SECONDS,
    notice: 'Experimental browser-side check only. Not strong identity verification and never shown as a public badge.',
  };
}

async function submitChallenge(userId, { challengeId, nonce, stepTimings, errorCode }) {
  const challenge = await prisma.livenessChallenge.findFirst({
    where: { id: challengeId, userId },
  });

  if (!challenge) {
    throw notFound('Challenge not found');
  }

  const incomingHash = hashToken(nonce);
  if (!timingSafeHexEqual(incomingHash, challenge.nonceHash)) {
    throw badRequest('Invalid challenge nonce');
  }

  if (challenge.status === 'PASSED') {
    throw conflict('This challenge has already been completed and cannot be replayed.');
  }
  if (challenge.status === 'FAILED' || challenge.status === 'REVIEW_REQUIRED') {
    throw conflict('This challenge is closed. Please start a new challenge.');
  }
  if (challenge.status === 'EXPIRED') {
    throw badRequest('This challenge has expired. Please start a new challenge.');
  }

  const now = new Date();
  if (challenge.expiresAt <= now) {
    await prisma.livenessChallenge.update({
      where: { id: challenge.id },
      data: { status: 'EXPIRED' },
    });
    throw badRequest('This challenge has expired. Please start a new challenge.');
  }

  if (challenge.attempts >= challenge.maxAttempts) {
    await prisma.livenessChallenge.update({
      where: { id: challenge.id },
      data: { status: 'FAILED' },
    });
    throw rateLimited('Maximum retry attempts reached. Please start a new challenge later.');
  }

  const nextAttempts = challenge.attempts + 1;

  // Handle reported camera/detection errors gracefully
  if (errorCode) {
    const nextStatus =
      errorCode === 'TIMEOUT'
        ? 'EXPIRED'
        : nextAttempts >= challenge.maxAttempts
        ? 'FAILED'
        : 'RETRY_REQUIRED';

    await prisma.livenessChallenge.update({
      where: { id: challenge.id },
      data: { attempts: nextAttempts, status: nextStatus },
    });

    return {
      status: nextStatus,
      attemptsUsed: nextAttempts,
      attemptsRemaining: Math.max(0, challenge.maxAttempts - nextAttempts),
      message: FRIENDLY_ERROR_MESSAGES[errorCode] || 'Please try the challenge again.',
    };
  }

  const validation = validateStepTimings(challenge.sequence, stepTimings);
  if (!validation.ok) {
    const nextStatus =
      validation.status === 'REVIEW_REQUIRED'
        ? 'REVIEW_REQUIRED'
        : nextAttempts >= challenge.maxAttempts
        ? 'FAILED'
        : 'RETRY_REQUIRED';

    await prisma.$transaction(async (tx) => {
      await tx.livenessChallenge.update({
        where: { id: challenge.id },
        data: {
          attempts: nextAttempts,
          status: nextStatus,
          summary: { method: LIVENESS_METHOD, outcome: nextStatus },
        },
      });
      await recordAudit(
        {
          actorId: userId,
          action: `LIVENESS_CHALLENGE_${nextStatus}`,
          resourceType: 'LIVENESS_CHALLENGE',
          resourceId: challenge.id,
          outcome: 'FAILURE',
        },
        tx,
      );
    });

    return {
      status: nextStatus,
      attemptsUsed: nextAttempts,
      attemptsRemaining: Math.max(0, challenge.maxAttempts - nextAttempts),
      message: validation.reason,
    };
  }

  // Atomic single-use completion claim prevents race/replay attacks.
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.livenessChallenge.updateMany({
      where: { id: challenge.id, userId, status: { in: ['IN_PROGRESS', 'RETRY_REQUIRED'] } },
      data: {
        status: 'PASSED',
        attempts: nextAttempts,
        completedAt: now,
        summary: validation.summary,
      },
    });
    if (claimed.count !== 1) {
      throw conflict('This challenge has already been completed and cannot be replayed.');
    }

    if (tx.verificationRecord?.create) {
      await tx.verificationRecord.create({
        data: {
          userId,
          type: 'LIVENESS_EXPERIMENTAL',
          status: 'EXPERIMENTAL_PASSED',
          checkedAt: now,
          completedAt: now,
          expiresAt: new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000),
        },
      });
    }

    await recordAudit(
      {
        actorId: userId,
        action: 'LIVENESS_CHALLENGE_PASSED',
        resourceType: 'LIVENESS_CHALLENGE',
        resourceId: challenge.id,
        outcome: 'SUCCESS',
      },
      tx,
    );
  });

  return {
    status: 'PASSED',
    attemptsUsed: nextAttempts,
    attemptsRemaining: Math.max(0, challenge.maxAttempts - nextAttempts),
    message:
      'Experimental blink & nod check completed. Note: this is not identity verification and is not shown as a public badge.',
    summary: validation.summary,
  };
}

async function getMyLivenessStatus(userId) {
  const latest = await prisma.livenessChallenge.findFirst({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      status: true,
      sequence: true,
      attempts: true,
      maxAttempts: true,
      expiresAt: true,
      completedAt: true,
      createdAt: true,
    },
  });

  if (!latest) {
    return {
      status: 'NOT_STARTED',
      experimentalOnly: true,
      publicBadge: false,
      lastCheckedAt: null,
    };
  }

  const effectiveStatus =
    latest.status === 'IN_PROGRESS' && latest.expiresAt <= new Date() ? 'EXPIRED' : latest.status;

  return {
    status: effectiveStatus,
    experimentalOnly: true,
    publicBadge: false,
    lastCheckedAt: latest.completedAt || latest.createdAt,
  };
}

module.exports = {
  CHALLENGE_TTL_SECONDS,
  MAX_CHALLENGE_ATTEMPTS,
  LIVENESS_METHOD,
  pickRandomSequence,
  validateStepTimings,
  startChallenge,
  submitChallenge,
  getMyLivenessStatus,
};
