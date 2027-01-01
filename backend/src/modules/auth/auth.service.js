const bcrypt = require('bcryptjs');
const prisma = require('../../lib/prisma');
const logger = require('../../lib/logger');
const { generateToken, hashToken, compareTokenHashes } = require('../../lib/tokens');
const { recordAudit } = require('../../lib/audit');
const { ApiError, ERROR_CODES, unauthorized, forbidden, conflict, badRequest, notFound } = require('../../lib/errors');
const { sendEmailNotification, getEmailProviderStatus, maskEmail } = require('../../lib/notifications');
const { CURRENT_CONSENT_NOTICE_VERSION } = require('../../lib/constants');
const { disconnectSessionSockets, disconnectUserSockets } = require('../../realtime/socket');
const { normalizeEmail } = require('./auth.validation');
const { GOOGLE_PROVIDER, verifyGoogleIdToken, sanitizeDisplayName } = require('./google.service');

const GOOGLE_NOT_FOUND_MESSAGE = 'No Roommy account found with this Google account. Please sign up first.';
const GOOGLE_ALREADY_REGISTERED_MESSAGE = 'An account with this Google profile already exists. Please log in.';
const GOOGLE_ALREADY_LINKED_OTHER_MESSAGE = 'This Google account is already linked to another ROOMMY account.';
const GOOGLE_ALREADY_LINKED_SELF_MESSAGE = 'A Google account is already linked to your account.';

const PASSWORD_RESET_TTL_HOURS = 1;
const DUPLICATE_EMAIL_MESSAGE = 'An account with this email already exists. Please log in.';
const DUPLICATE_PHONE_MESSAGE = 'An account with this phone number already exists.';
const UNVERIFIED_LOGIN_MESSAGE =
  'Please verify your email address before logging in. You can request a new verification link.';
const EMAIL_NOT_CONFIGURED_MESSAGE =
  'Your account was created, but verification email delivery is not configured on this server yet. Please configure SMTP settings and use Resend Verification Email.';
const EMAIL_SEND_FAILED_MESSAGE =
  'Your account was created, but we could not deliver the verification email right now. Please use Resend Verification Email to try again.';
const RESEND_GENERIC_MESSAGE =
  'If an unverified account exists for this email, a verification link has been sent.';
const RESEND_NOT_CONFIGURED_MESSAGE =
  'Email delivery is not configured on this server yet. Please configure SMTP settings and try again.';
const RESEND_FAILED_MESSAGE =
  'We could not deliver the verification email right now. Please try again in a moment.';
const DUMMY_HASH = bcrypt.hashSync('roommy-dummy-timing-guard-password', 10);
const FAILED_RETRY_FLOOR_MS = 10 * 1000;

function getSessionTtlDays() {
  return Number(process.env.SESSION_TTL_DAYS || 30);
}

function getBcryptRounds() {
  return Number(process.env.BCRYPT_ROUNDS || 12);
}

function getEmailVerificationTtlMinutes() {
  return Number(process.env.EMAIL_VERIFICATION_TTL_MINUTES || 30);
}

function getEmailVerificationCooldownMs() {
  return Number(process.env.EMAIL_VERIFICATION_COOLDOWN_SECONDS || 60) * 1000;
}

function getAppUrl() {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  if (process.env.NODE_ENV === 'production') {
    throw new ApiError(500, ERROR_CODES.INTERNAL_ERROR, 'APP_URL is not configured on this server.');
  }
  return 'http://localhost:5173';
}

const SESSION_TTL_DAYS = getSessionTtlDays();
const BCRYPT_ROUNDS = getBcryptRounds();
const EMAIL_VERIFICATION_TTL_MINUTES = getEmailVerificationTtlMinutes();

async function createSession(userId, tx = prisma) {
  const token = generateToken();
  const tokenHash = hashToken(token);
  const session = await tx.session.create({
    data: {
      userId,
      tokenHash,
      status: 'ACTIVE',
      expiresAt: new Date(Date.now() + getSessionTtlDays() * 24 * 60 * 60 * 1000),
    },
  });
  return { token, session };
}

function buildVerificationUrl(rawToken) {
  return `${getAppUrl()}/verify-email?token=${encodeURIComponent(rawToken)}`;
}

function buildResetUrl(rawToken) {
  return `${getAppUrl()}/reset-password?token=${encodeURIComponent(rawToken)}`;
}

async function recordEmailDeliveryResult(verificationId, delivery) {
  if (!verificationId || !prisma.emailVerification?.update) return;
  const now = new Date();
  const data = {
    deliveryStatus: delivery?.status || (delivery?.sent ? 'SENT' : 'FAILED'),
    deliveryAttemptedAt: now,
    deliveredAt: delivery?.sent ? now : null,
    deliveryError: delivery?.sent ? null : (delivery?.error || 'DELIVERY_FAILED').slice(0, 80),
  };
  await prisma.emailVerification
    .update({
      where: { id: verificationId },
      data,
    })
    .catch((err) => {
      logger.warn({ err: { code: err?.code, name: err?.name } }, 'email_delivery_status_update_failed');
    });
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    role: user.role || 'USER',
    status: user.status,
    emailVerified: Boolean(user.emailVerifiedAt),
    hasPassword: Boolean(user.passwordHash),
    onboardingCompleted: Boolean(user.profile?.onboardingCompletedAt),
    createdAt: user.createdAt,
  };
}

function isPhoneUniqueError(err) {
  const target = err?.meta?.target;
  if (Array.isArray(target)) return target.some((t) => String(t).toLowerCase().includes('phone'));
  if (typeof target === 'string') return target.toLowerCase().includes('phone');
  return false;
}

async function register({ email, phone, password, acceptTerms, acceptPrivacy, confirmAge18 }) {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) {
    throw badRequest('Please provide a valid email address');
  }
  if (acceptTerms !== true) {
    throw badRequest('You must accept the Terms and Conditions');
  }
  if (acceptPrivacy !== true) {
    throw badRequest('You must accept the Privacy Policy');
  }
  if (confirmAge18 !== true) {
    throw badRequest('You must be at least 18 years old to register');
  }

  const normalizedPhone = typeof phone === 'string' && phone.trim() ? phone.trim() : null;

  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true, status: true },
  });
  if (existing && existing.status !== 'DELETED') {
    throw conflict(DUPLICATE_EMAIL_MESSAGE, 'EMAIL_EXISTS');
  }

  const passwordHash = await bcrypt.hash(password, getBcryptRounds());
  const now = new Date();
  const ttlMinutes = getEmailVerificationTtlMinutes();
  const cooldownSeconds = Math.ceil(getEmailVerificationCooldownMs() / 1000);
  const verificationToken = generateToken();
  const verificationTokenHash = hashToken(verificationToken);
  const verificationExpiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000);

  try {
    let verificationRecordId = null;
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: normalizedEmail,
          phone: normalizedPhone,
          passwordHash,
          status: 'ACTIVE',
          emailVerifiedAt: null,
          profile: {
            create: {
              visibility: 'HIDDEN',
              showAvatar: false,
              onboardingCompletedAt: null,
            },
          },
        },
      });

      if (tx.consentRecord && typeof tx.consentRecord.createMany === 'function') {
        await tx.consentRecord.createMany({
          data: [
            {
              userId: created.id,
              purpose: 'TERMS_AND_CONDITIONS',
              noticeVersion: CURRENT_CONSENT_NOTICE_VERSION,
              status: 'GRANTED',
              timestamp: now,
            },
            {
              userId: created.id,
              purpose: 'PRIVACY_POLICY',
              noticeVersion: CURRENT_CONSENT_NOTICE_VERSION,
              status: 'GRANTED',
              timestamp: now,
            },
            {
              userId: created.id,
              purpose: 'ELIGIBILITY_18_PLUS',
              noticeVersion: CURRENT_CONSENT_NOTICE_VERSION,
              status: 'GRANTED',
              timestamp: now,
            },
          ],
        });
      }

      if (tx.verificationRecord && typeof tx.verificationRecord.create === 'function') {
        await tx.verificationRecord.create({
          data: {
            userId: created.id,
            type: 'EMAIL',
            status: 'PENDING',
            checkedAt: now,
            expiresAt: verificationExpiresAt,
          },
        });
      }

      if (tx.emailVerification && typeof tx.emailVerification.create === 'function') {
        const ev = await tx.emailVerification.create({
          data: {
            userId: created.id,
            tokenHash: verificationTokenHash,
            status: 'PENDING',
            deliveryStatus: 'PENDING',
            expiresAt: verificationExpiresAt,
          },
        });
        verificationRecordId = ev?.id || null;
      }

      return created;
    });

    const delivery = await sendEmailNotification({
      userId: user.id,
      to: user.email,
      template: 'email_verification',
      metadata: {
        verificationUrl: buildVerificationUrl(verificationToken),
        expiresInMinutes: ttlMinutes,
      },
    });
    const emailSent = Boolean(delivery?.sent);
    const deliveryStatus = delivery?.status || (emailSent ? 'SENT' : 'FAILED');
    await recordEmailDeliveryResult(verificationRecordId, {
      ...delivery,
      sent: emailSent,
      status: deliveryStatus,
    });

    let message =
      'Your account has been created. We have sent a verification link to your email address. Please verify your email to continue.';
    if (!emailSent) {
      message = deliveryStatus === 'NOT_CONFIGURED' ? EMAIL_NOT_CONFIGURED_MESSAGE : EMAIL_SEND_FAILED_MESSAGE;
    }

    const deliveryCategory = delivery?.category || (emailSent ? 'PROVIDER_ACCEPTED' : deliveryStatus);
    logger.info(
      { userId: user.id, emailDeliveryStatus: deliveryStatus, emailDeliveryCategory: deliveryCategory },
      'user_registered_pending_verification',
    );
    return {
      user: publicUser(user),
      requiresEmailVerification: true,
      emailDelivery: {
        sent: emailSent,
        status: deliveryStatus,
        category: deliveryCategory,
        maskedEmail: maskEmail(user.email),
        cooldownSeconds: emailSent ? cooldownSeconds : 0,
      },
      message,
    };
  } catch (err) {
    if (err && err.code === 'P2002') {
      throw conflict(isPhoneUniqueError(err) ? DUPLICATE_PHONE_MESSAGE : DUPLICATE_EMAIL_MESSAGE, 'EMAIL_EXISTS');
    }
    throw err;
  }
}

async function verifyEmail({ token }) {
  const trimmedToken = typeof token === 'string' ? token.trim() : '';
  if (trimmedToken.length < 32) {
    throw badRequest('Invalid or expired verification link. Please request a new one.');
  }
  const tokenHash = hashToken(trimmedToken);
  const now = new Date();

  const record = await prisma.emailVerification.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: { profile: { select: { onboardingCompletedAt: true } } },
      },
    },
  });

  if (!record || !record.user || record.user.status === 'DELETED') {
    throw badRequest('This verification link is invalid. Please request a new verification email.', 'TOKEN_INVALID');
  }
  if (record.status === 'USED') {
    throw badRequest(
      'This verification link has already been used. If your email is verified, you can sign in.',
      'TOKEN_ALREADY_USED',
    );
  }
  if (record.status === 'REVOKED') {
    throw badRequest(
      'This verification link was replaced by a newer link. Please check your latest email or request a new one.',
      'TOKEN_REVOKED',
    );
  }
  if (record.status === 'EXPIRED' || record.expiresAt <= now) {
    throw badRequest('This verification link has expired. Please request a new verification email.', 'TOKEN_EXPIRED');
  }
  if (record.status !== 'PENDING') {
    throw badRequest('This verification link is invalid. Please request a new verification email.', 'TOKEN_INVALID');
  }

  await prisma.$transaction(async (tx) => {
    const claimed = await tx.emailVerification.updateMany({
      where: { id: record.id, status: 'PENDING', expiresAt: { gt: now } },
      data: { status: 'USED', usedAt: now },
    });
    if (claimed.count !== 1) {
      throw badRequest('Invalid or expired verification link. Please request a new one.');
    }

    await tx.emailVerification.updateMany({
      where: { userId: record.userId, status: 'PENDING', id: { not: record.id } },
      data: { status: 'REVOKED' },
    });

    await tx.user.update({
      where: { id: record.userId },
      data: { emailVerifiedAt: record.user.emailVerifiedAt || now },
    });

    if (tx.verificationRecord?.updateMany) {
      const updatedRec = await tx.verificationRecord.updateMany({
        where: { userId: record.userId, type: 'EMAIL', status: 'PENDING' },
        data: { status: 'VERIFIED', checkedAt: now, completedAt: now, expiresAt: null },
      });
      if (updatedRec.count === 0 && tx.verificationRecord.create) {
        await tx.verificationRecord.create({
          data: { userId: record.userId, type: 'EMAIL', status: 'VERIFIED', checkedAt: now, completedAt: now },
        });
      }
    }

    await recordAudit(
      {
        actorId: record.userId,
        action: 'EMAIL_VERIFIED',
        resourceType: 'USER',
        resourceId: record.userId,
        outcome: 'SUCCESS',
      },
      tx,
    );
  });

  await sendEmailNotification({
    userId: record.userId,
    to: record.user.email,
    template: 'welcome',
    metadata: { appUrl: getAppUrl() },
  }).catch(() => undefined);
  logger.info({ userId: record.userId }, 'email_verified');
  return {
    verified: true,
    message: 'Your email has been verified. You can now sign in.',
  };
}

async function resendVerification({ email }) {
  const normalizedEmail = normalizeEmail(email);
  const cooldownMs = getEmailVerificationCooldownMs();
  const cooldownSeconds = Math.ceil(cooldownMs / 1000);
  const ttlMinutes = getEmailVerificationTtlMinutes();

  const providerStatus = getEmailProviderStatus();
  if (!providerStatus.configured) {
    logger.warn({ provider: providerStatus.provider }, 'resend_verification_email_provider_not_configured');
    return {
      sent: false,
      deliveryStatus: 'NOT_CONFIGURED',
      cooldownSeconds: 0,
      message: RESEND_NOT_CONFIGURED_MESSAGE,
    };
  }

  const genericResponse = {
    sent: true,
    deliveryStatus: 'SENT',
    cooldownSeconds,
    message: RESEND_GENERIC_MESSAGE,
  };

  if (!normalizedEmail) {
    return genericResponse;
  }

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    include: { profile: { select: { onboardingCompletedAt: true } } },
  });
  if (!user || user.status === 'DELETED' || user.emailVerifiedAt) {
    return genericResponse;
  }

  const now = new Date();
  const latest = await prisma.emailVerification.findFirst({
    where: { userId: user.id },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true, deliveryStatus: true },
  });
  if (latest) {
    const elapsedMs = now.getTime() - new Date(latest.createdAt).getTime();
    const lastFailed = latest.deliveryStatus === 'FAILED' || latest.deliveryStatus === 'NOT_CONFIGURED';
    const requiredWaitMs = lastFailed ? FAILED_RETRY_FLOOR_MS : cooldownMs;
    if (elapsedMs < requiredWaitMs) {
      return genericResponse;
    }
  }

  const verificationToken = generateToken();
  const verificationTokenHash = hashToken(verificationToken);
  const expiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000);

  let verificationRecordId = null;
  await prisma.$transaction(async (tx) => {
    await tx.emailVerification.updateMany({
      where: { userId: user.id, status: 'PENDING' },
      data: { status: 'REVOKED' },
    });
    const created = await tx.emailVerification.create({
      data: {
        userId: user.id,
        tokenHash: verificationTokenHash,
        status: 'PENDING',
        deliveryStatus: 'PENDING',
        expiresAt,
      },
    });
    verificationRecordId = created?.id || null;
    if (tx.verificationRecord?.updateMany) {
      await tx.verificationRecord.updateMany({
        where: { userId: user.id, type: 'EMAIL', status: 'PENDING' },
        data: { checkedAt: now, expiresAt },
      });
    }
  });

  const delivery = await sendEmailNotification({
    userId: user.id,
    to: user.email,
    template: 'email_verification',
    metadata: {
      verificationUrl: buildVerificationUrl(verificationToken),
      expiresInMinutes: ttlMinutes,
    },
  });
  const emailSent = Boolean(delivery?.sent);
  const deliveryStatus = delivery?.status || (emailSent ? 'SENT' : 'FAILED');
  await recordEmailDeliveryResult(verificationRecordId, {
    ...delivery,
    sent: emailSent,
    status: deliveryStatus,
  });

  if (!emailSent) {
    logger.error({ userId: user.id, deliveryStatus }, 'email_verification_resend_failed');
    return {
      sent: false,
      deliveryStatus,
      cooldownSeconds: 0,
      message: deliveryStatus === 'NOT_CONFIGURED' ? RESEND_NOT_CONFIGURED_MESSAGE : RESEND_FAILED_MESSAGE,
    };
  }

  logger.info({ userId: user.id }, 'email_verification_resent');
  return genericResponse;
}

async function login({ email, password }) {
  if (typeof password !== 'string' || password.length === 0) {
    throw unauthorized('Invalid email or password');
  }
  const normalizedEmail = normalizeEmail(email);
  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    include: { profile: { select: { onboardingCompletedAt: true } } },
  });
  if (!user || user.status === 'DELETED' || !user.passwordHash) {
    await bcrypt.compare(password, DUMMY_HASH);
    throw unauthorized('Invalid email or password');
  }
  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    throw unauthorized('Invalid email or password');
  }
  if (user.status !== 'ACTIVE' && user.status !== 'PAUSED') {
    throw forbidden('This account is not active. Please contact support.', 'ACCOUNT_INACTIVE');
  }
  if (!user.emailVerifiedAt) {
    throw forbidden(UNVERIFIED_LOGIN_MESSAGE, 'EMAIL_NOT_VERIFIED');
  }
  const { token } = await createSession(user.id);
  return { user: publicUser(user), token };
}

async function logout({ token }) {
  if (!token) {
    return { revoked: false };
  }
  const tokenHash = hashToken(token);
  const session = await prisma.session.findFirst({
    where: { tokenHash },
  });
  if (session && session.status === 'ACTIVE') {
    await prisma.session.update({
      where: { id: session.id },
      data: { status: 'REVOKED' },
    });
    disconnectSessionSockets(session.id);
    return { revoked: true };
  }
  return { revoked: false };
}

async function startRecovery({ email }) {
  const providerStatus = getEmailProviderStatus();
  if (!providerStatus.configured) {
    logger.warn({ provider: providerStatus.provider }, 'password_recovery_email_provider_not_configured');
    return {
      requested: false,
      emailDelivery: { sent: false, status: 'NOT_CONFIGURED' },
      message: 'Password reset emails are not available because email delivery is not configured on this server yet.',
    };
  }

  const normalizedEmail = normalizeEmail(email);
  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    include: { profile: { select: { onboardingCompletedAt: true } } },
  });
  if (user && user.status !== 'DELETED') {
    const token = generateToken();
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_HOURS * 60 * 60 * 1000);
    let createdResetId = null;
    await prisma.$transaction(async (tx) => {
      if (tx.passwordReset?.updateMany) {
        await tx.passwordReset.updateMany({
          where: { userId: user.id, status: 'PENDING' },
          data: { status: 'REVOKED' },
        });
      }
      const createdReset = await tx.passwordReset.create({
        data: {
          userId: user.id,
          tokenHash,
          status: 'PENDING',
          expiresAt,
        },
      });
      createdResetId = createdReset?.id || null;
    });

    const delivery = await sendEmailNotification({
      userId: user.id,
      to: user.email,
      template: 'password_reset',
      metadata: {
        resetUrl: buildResetUrl(token),
        expiresInHours: PASSWORD_RESET_TTL_HOURS,
      },
    });
    if (!delivery?.sent) {
      if (createdResetId && prisma.passwordReset?.updateMany) {
        await prisma.passwordReset
          .updateMany({
            where: { id: createdResetId, status: 'PENDING' },
            data: { status: 'REVOKED' },
          })
          .catch(() => undefined);
      }
      logger.error({ userId: user.id, status: delivery?.status || 'FAILED' }, 'password_recovery_email_failed');
      throw new ApiError(
        503,
        ERROR_CODES.INTERNAL_ERROR,
        'We could not send the password reset email right now. Please try again shortly.',
        'EMAIL_DELIVERY_FAILED',
      );
    }
    logger.info({ userId: user.id }, 'password_recovery_requested');
  }
  return {
    requested: true,
    emailDelivery: { sent: true, status: 'SENT' },
    message: 'If an account matches this email, password reset instructions have been sent.',
  };
}

async function confirmRecovery({ token, newPassword }) {
  const tokenHash = hashToken(token);
  const now = new Date();
  const reset = await prisma.passwordReset.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: { profile: { select: { onboardingCompletedAt: true } } },
      },
    },
  });

  if (
    !reset ||
    !compareTokenHashes(reset.tokenHash, tokenHash) ||
    reset.status !== 'PENDING' ||
    reset.expiresAt <= now ||
    !reset.user ||
    reset.user.status === 'DELETED'
  ) {
    throw badRequest('Invalid or expired reset token');
  }

  const passwordHash = await bcrypt.hash(newPassword, getBcryptRounds());

  await prisma.$transaction(async (tx) => {
    const claimed = await tx.passwordReset.updateMany({
      where: { id: reset.id, status: 'PENDING', expiresAt: { gt: now } },
      data: { status: 'USED', usedAt: now },
    });
    if (claimed.count !== 1) {
      throw badRequest('Invalid or expired reset token');
    }

    await tx.passwordReset.updateMany({
      where: { userId: reset.userId, status: 'PENDING', id: { not: reset.id } },
      data: { status: 'REVOKED' },
    });
    await tx.user.update({
      where: { id: reset.userId },
      data: { passwordHash },
    });
    await tx.session.updateMany({
      where: { userId: reset.userId, status: 'ACTIVE' },
      data: { status: 'REVOKED' },
    });
    await recordAudit(
      {
        actorId: reset.userId,
        action: 'PASSWORD_RESET_COMPLETED',
        resourceType: 'USER',
        resourceId: reset.userId,
        outcome: 'SUCCESS',
      },
      tx,
    );
  });

  disconnectUserSockets(reset.userId);
  logger.info({ userId: reset.userId }, 'password_recovery_completed');
  return { reset: true };
}

async function getCurrentUser(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { profile: { select: { onboardingCompletedAt: true } } },
  });
  if (!user || user.status === 'DELETED') {
    throw unauthorized('Session invalid');
  }
  return publicUser(user);
}

async function listActiveSessions(userId, currentSessionId) {
  const now = new Date();
  const sessions = await prisma.session.findMany({
    where: {
      userId,
      status: 'ACTIVE',
      expiresAt: { gt: now },
    },
    select: {
      id: true,
      createdAt: true,
      lastSeenAt: true,
      expiresAt: true,
    },
    orderBy: { lastSeenAt: 'desc' },
  });

  return sessions.map((s) => ({
    id: s.id,
    createdAt: s.createdAt,
    lastSeenAt: s.lastSeenAt,
    expiresAt: s.expiresAt,
    isCurrent: s.id === currentSessionId,
  }));
}

async function revokeSessionById(userId, sessionId) {
  const existing = await prisma.session.findFirst({
    where: { id: sessionId, userId, status: 'ACTIVE' },
    select: { id: true },
  });
  if (!existing) {
    throw notFound('Active session not found');
  }
  await prisma.session.update({
    where: { id: sessionId },
    data: { status: 'REVOKED' },
  });
  disconnectSessionSockets(sessionId);
  return { revoked: true };
}

async function revokeOtherSessions(userId, currentSessionId) {
  const others = await prisma.session.findMany({
    where: {
      userId,
      status: 'ACTIVE',
      id: { not: currentSessionId },
    },
    select: { id: true },
  });
  if (others.length === 0) {
    return { revokedCount: 0 };
  }
  await prisma.session.updateMany({
    where: {
      userId,
      status: 'ACTIVE',
      id: { not: currentSessionId },
    },
    data: { status: 'REVOKED' },
  });
  for (const s of others) {
    disconnectSessionSockets(s.id);
  }
  return { revokedCount: others.length };
}

async function revokeAllSessions(userId) {
  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.session.updateMany({
      where: {
        userId,
        status: 'ACTIVE',
      },
      data: { status: 'REVOKED' },
    });
    await recordAudit(
      {
        actorId: userId,
        action: 'ALL_SESSIONS_REVOKED',
        resourceType: 'SESSION',
        resourceId: userId,
        outcome: 'SUCCESS',
        metadata: { revokedCount: updated.count },
      },
      tx,
    );
    return updated;
  });

  disconnectUserSockets(userId);
  logger.info({ userId, revokedCount: result.count }, 'all_sessions_revoked');
  return { revoked: true, revokedCount: result.count };
}

async function googleSignup(
  { idToken, displayName, acceptTerms, acceptPrivacy, confirmAge18 },
  { expectedNonceHash = null } = {},
) {
  if (acceptTerms !== true) {
    throw badRequest('You must accept the Terms and Conditions');
  }
  if (acceptPrivacy !== true) {
    throw badRequest('You must accept the Privacy Policy');
  }
  if (confirmAge18 !== true) {
    throw badRequest('You must be at least 18 years old to register');
  }

  const google = await verifyGoogleIdToken(idToken, { expectedNonceHash });

  const [existingOAuth, existingUser] = await Promise.all([
    prisma.oAuthAccount.findUnique({
      where: {
        provider_providerAccountId: {
          provider: GOOGLE_PROVIDER,
          providerAccountId: google.sub,
        },
      },
      include: { user: { select: { id: true, status: true } } },
    }),
    prisma.user.findUnique({
      where: { email: google.email },
      select: { id: true, status: true },
    }),
  ]);

  if (existingOAuth && existingOAuth.user && existingOAuth.user.status !== 'DELETED') {
    throw conflict(GOOGLE_ALREADY_REGISTERED_MESSAGE);
  }
  if (existingUser && existingUser.status !== 'DELETED') {
    // Do NOT silently create another account or auto-link an existing password account.
    throw conflict(DUPLICATE_EMAIL_MESSAGE);
  }

  const resolvedName = google.name || sanitizeDisplayName(displayName);
  const now = new Date();

  try {
    const result = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: google.email,
          passwordHash: null,
          status: 'ACTIVE',
          emailVerifiedAt: now,
          profile: {
            create: {
              displayName: resolvedName,
              avatarUrl: google.picture,
              showAvatar: false,
              visibility: 'HIDDEN',
              onboardingCompletedAt: null,
            },
          },
          oauthAccounts: {
            create: {
              provider: GOOGLE_PROVIDER,
              providerAccountId: google.sub,
              email: google.email,
            },
          },
        },
      });

      if (tx.consentRecord?.createMany) {
        await tx.consentRecord.createMany({
          data: [
            {
              userId: created.id,
              purpose: 'TERMS_AND_CONDITIONS',
              noticeVersion: CURRENT_CONSENT_NOTICE_VERSION,
              status: 'GRANTED',
              timestamp: now,
            },
            {
              userId: created.id,
              purpose: 'PRIVACY_POLICY',
              noticeVersion: CURRENT_CONSENT_NOTICE_VERSION,
              status: 'GRANTED',
              timestamp: now,
            },
            {
              userId: created.id,
              purpose: 'ELIGIBILITY_18_PLUS',
              noticeVersion: CURRENT_CONSENT_NOTICE_VERSION,
              status: 'GRANTED',
              timestamp: now,
            },
          ],
        });
      }

      if (tx.verificationRecord?.create) {
        await tx.verificationRecord.create({
          data: {
            userId: created.id,
            type: 'EMAIL',
            status: 'VERIFIED',
            checkedAt: now,
            completedAt: now,
          },
        });
      }

      await recordAudit(
        {
          actorId: created.id,
          action: 'GOOGLE_SIGNUP',
          resourceType: 'USER',
          resourceId: created.id,
          outcome: 'SUCCESS',
        },
        tx,
      );

      const { token } = await createSession(created.id, tx);
      return { user: publicUser(created), token };
    });

    await sendEmailNotification({
      userId: result.user.id,
      to: result.user.email,
      template: 'welcome',
      metadata: { appUrl: getAppUrl() },
    }).catch(() => undefined);
    logger.info({ userId: result.user.id }, 'google_signup_completed');

    return {
      user: result.user,
      token: result.token,
      onboardingRequired: true,
      prefilled: {
        email: google.email,
        displayName: resolvedName,
        avatarUrl: google.picture,
        needsDisplayName: !resolvedName,
      },
    };
  } catch (err) {
    if (err && err.code === 'P2002') {
      const target = Array.isArray(err.meta?.target) ? err.meta.target.join(',') : String(err.meta?.target || '');
      if (target.toLowerCase().includes('provider')) {
        throw conflict(GOOGLE_ALREADY_REGISTERED_MESSAGE);
      }
      throw conflict(DUPLICATE_EMAIL_MESSAGE);
    }
    throw err;
  }
}

async function googleLogin({ idToken }, { expectedNonceHash = null } = {}) {
  const google = await verifyGoogleIdToken(idToken, { expectedNonceHash });

  // Strict lookup by stable Google provider sub only — NEVER create accounts or auto-link by email!
  const linked = await prisma.oAuthAccount.findUnique({
    where: {
      provider_providerAccountId: {
        provider: GOOGLE_PROVIDER,
        providerAccountId: google.sub,
      },
    },
    include: {
      user: {
        include: { profile: { select: { onboardingCompletedAt: true } } },
      },
    },
  });

  if (!linked || !linked.user || linked.user.status === 'DELETED') {
    throw notFound(GOOGLE_NOT_FOUND_MESSAGE);
  }
  if (linked.user.status !== 'ACTIVE' && linked.user.status !== 'PAUSED') {
    throw forbidden('This account is not active. Please contact support.');
  }
  if (!linked.user.emailVerifiedAt) {
    throw forbidden(UNVERIFIED_LOGIN_MESSAGE);
  }

  const { token } = await createSession(linked.user.id);
  logger.info({ userId: linked.user.id }, 'google_login_completed');
  return { user: publicUser(linked.user), token };
}

async function listLinkedOAuthAccounts(userId) {
  const [user, accounts] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true },
    }),
    prisma.oAuthAccount.findMany({
      where: { userId },
      select: {
        provider: true,
        email: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    }),
  ]);
  if (!user) {
    throw unauthorized('Session invalid');
  }
  return {
    hasPassword: Boolean(user.passwordHash),
    accounts: accounts.map((a) => ({
      provider: a.provider,
      email: a.email,
      linkedAt: a.createdAt,
    })),
  };
}

async function linkGoogleAccount(userId, { idToken }, { expectedNonceHash = null } = {}) {
  const google = await verifyGoogleIdToken(idToken, { expectedNonceHash });

  const [existingBySub, existingForUser] = await Promise.all([
    prisma.oAuthAccount.findUnique({
      where: {
        provider_providerAccountId: {
          provider: GOOGLE_PROVIDER,
          providerAccountId: google.sub,
        },
      },
      select: { userId: true },
    }),
    prisma.oAuthAccount.findUnique({
      where: {
        userId_provider: {
          userId,
          provider: GOOGLE_PROVIDER,
        },
      },
      select: { id: true },
    }),
  ]);

  if (existingBySub && existingBySub.userId !== userId) {
    throw conflict(GOOGLE_ALREADY_LINKED_OTHER_MESSAGE);
  }
  if (existingForUser || (existingBySub && existingBySub.userId === userId)) {
    throw conflict(GOOGLE_ALREADY_LINKED_SELF_MESSAGE);
  }

  try {
    const linked = await prisma.$transaction(async (tx) => {
      const record = await tx.oAuthAccount.create({
        data: {
          userId,
          provider: GOOGLE_PROVIDER,
          providerAccountId: google.sub,
          email: google.email,
        },
        select: {
          provider: true,
          email: true,
          createdAt: true,
        },
      });
      await recordAudit(
        {
          actorId: userId,
          action: 'GOOGLE_LINKED',
          resourceType: 'USER',
          resourceId: userId,
          outcome: 'SUCCESS',
        },
        tx,
      );
      return record;
    });

    return {
      linked: true,
      account: {
        provider: linked.provider,
        email: linked.email,
        linkedAt: linked.createdAt,
      },
    };
  } catch (err) {
    if (err && err.code === 'P2002') {
      throw conflict(GOOGLE_ALREADY_LINKED_OTHER_MESSAGE);
    }
    throw err;
  }
}

async function unlinkGoogleAccount(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, passwordHash: true },
  });
  if (!user) {
    throw unauthorized('Session invalid');
  }
  if (!user.passwordHash) {
    throw badRequest('Please set a password using password reset before disconnecting Google Sign-In.');
  }

  const existing = await prisma.oAuthAccount.findUnique({
    where: {
      userId_provider: {
        userId,
        provider: GOOGLE_PROVIDER,
      },
    },
    select: { id: true },
  });
  if (!existing) {
    throw notFound('No Google account is linked to your account.');
  }

  await prisma.$transaction(async (tx) => {
    await tx.oAuthAccount.delete({ where: { id: existing.id } });
    await recordAudit(
      {
        actorId: userId,
        action: 'GOOGLE_UNLINKED',
        resourceType: 'USER',
        resourceId: userId,
        outcome: 'SUCCESS',
      },
      tx,
    );
  });

  return { unlinked: true };
}

async function changePassword(userId, currentSessionId, { currentPassword, newPassword }) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.status === 'DELETED') {
    throw unauthorized('Session invalid');
  }
  if (!user.passwordHash) {
    throw badRequest('This account uses Google Sign-In. Use Forgot Password to set a password first.');
  }
  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) {
    throw unauthorized('Current password is incorrect');
  }
  const passwordHash = await bcrypt.hash(newPassword, getBcryptRounds());
  const others = await prisma.session.findMany({
    where: { userId, status: 'ACTIVE', id: { not: currentSessionId } },
    select: { id: true },
  });

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash },
    });
    await tx.session.updateMany({
      where: { userId, status: 'ACTIVE', id: { not: currentSessionId } },
      data: { status: 'REVOKED' },
    });
    await recordAudit(
      {
        actorId: userId,
        action: 'PASSWORD_CHANGED',
        resourceType: 'USER',
        resourceId: userId,
        outcome: 'SUCCESS',
      },
      tx,
    );
  });

  for (const s of others) {
    disconnectSessionSockets(s.id);
  }
  return { changed: true, revokedOtherSessions: others.length };
}

async function getVerificationStatus(userId) {
  const [user, records] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { emailVerifiedAt: true, phoneVerifiedAt: true },
    }),
    prisma.verificationRecord.findMany({
      where: { userId },
      select: {
        id: true,
        type: true,
        status: true,
        createdAt: true,
        checkedAt: true,
        completedAt: true,
        expiresAt: true,
      },
      orderBy: { checkedAt: 'desc' },
    }),
  ]);

  if (!user) {
    throw unauthorized('Session invalid');
  }

  return {
    emailVerified: Boolean(user.emailVerifiedAt),
    emailVerifiedAt: user.emailVerifiedAt,
    phoneVerified: Boolean(user.phoneVerifiedAt),
    phoneVerifiedAt: user.phoneVerifiedAt,
    records,
  };
}

module.exports = {
  register,
  verifyEmail,
  resendVerification,
  login,
  googleSignup,
  googleLogin,
  listLinkedOAuthAccounts,
  linkGoogleAccount,
  unlinkGoogleAccount,
  logout,
  startRecovery,
  confirmRecovery,
  getCurrentUser,
  listActiveSessions,
  revokeSessionById,
  revokeOtherSessions,
  revokeAllSessions,
  changePassword,
  getVerificationStatus,
  publicUser,
  DUPLICATE_EMAIL_MESSAGE,
  UNVERIFIED_LOGIN_MESSAGE,
  GOOGLE_NOT_FOUND_MESSAGE,
  GOOGLE_ALREADY_REGISTERED_MESSAGE,
  SESSION_TTL_DAYS,
  EMAIL_VERIFICATION_TTL_MINUTES,
  BCRYPT_ROUNDS,
};
