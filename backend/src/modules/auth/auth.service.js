const bcrypt = require('bcryptjs');
const prisma = require('../../lib/prisma');
const logger = require('../../lib/logger');
const { generateToken, hashToken } = require('../../lib/tokens');
const { unauthorized, conflict, badRequest } = require('../../lib/errors');
const { sendEmailNotification } = require('../../lib/notifications');
const { CURRENT_CONSENT_NOTICE_VERSION } = require('../../lib/constants');
const { disconnectSessionSockets, disconnectUserSockets } = require('../../realtime/socket');

const SESSION_TTL_DAYS = Number(process.env.SESSION_TTL_DAYS || 30);
const BCRYPT_ROUNDS = Number(process.env.BCRYPT_ROUNDS || 12);
const PASSWORD_RESET_TTL_HOURS = 1;
const DUMMY_HASH = bcrypt.hashSync('roommy-dummy-timing-guard-password', 10);

async function createSession(userId, tx = prisma) {
  const token = generateToken();
  const tokenHash = hashToken(token);
  const session = await tx.session.create({
    data: {
      userId,
      tokenHash,
      status: 'ACTIVE',
      expiresAt: new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000),
    },
  });
  return { token, session };
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    role: user.role || 'USER',
    status: user.status,
    createdAt: user.createdAt,
  };
}

async function register({ email, phone, password, acceptTerms, confirmAge18 }) {
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  try {
    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          phone: phone || null,
          passwordHash,
          status: 'ACTIVE',
          profile: {
            create: {
              visibility: 'PUBLIC',
            },
          },
        },
      });

      if (tx.consentRecord && typeof tx.consentRecord.createMany === 'function') {
        const records = [];
        if (acceptTerms) {
          records.push({
            userId: user.id,
            purpose: 'TERMS_AND_PRIVACY',
            noticeVersion: CURRENT_CONSENT_NOTICE_VERSION,
            status: 'GRANTED',
          });
        }
        if (confirmAge18) {
          records.push({
            userId: user.id,
            purpose: 'ELIGIBILITY_18_PLUS',
            noticeVersion: CURRENT_CONSENT_NOTICE_VERSION,
            status: 'GRANTED',
          });
        }
        if (records.length > 0) {
          await tx.consentRecord.createMany({ data: records });
        }
      }

      const { token } = await createSession(user.id, tx);
      return { user: publicUser(user), token };
    });

    await sendEmailNotification({ userId: result.user.id, template: 'welcome' }).catch(() => undefined);
    return result;
  } catch (err) {
    if (err && err.code === 'P2002') {
      throw conflict('An account with this email or phone already exists');
    }
    throw err;
  }
}

async function login({ email, password }) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.status === 'DELETED') {
    await bcrypt.compare(password, DUMMY_HASH);
    throw unauthorized('Invalid email or password');
  }
  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    throw unauthorized('Invalid email or password');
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
  const user = await prisma.user.findUnique({ where: { email } });
  if (user && user.status !== 'DELETED') {
    const token = generateToken();
    const tokenHash = hashToken(token);
    await prisma.passwordReset.create({
      data: {
        userId: user.id,
        tokenHash,
        status: 'PENDING',
        expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_HOURS * 60 * 60 * 1000),
      },
    });
    await sendEmailNotification({
      userId: user.id,
      template: 'password_reset',
      metadata: { expiresInHours: PASSWORD_RESET_TTL_HOURS },
    }).catch(() => undefined);
    logger.info({ userId: user.id }, 'password_recovery_requested');
  }
  return { requested: true };
}

async function confirmRecovery({ token, newPassword }) {
  const tokenHash = hashToken(token);
  const now = new Date();
  const reset = await prisma.passwordReset.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!reset || reset.status !== 'PENDING' || reset.expiresAt <= now || !reset.user || reset.user.status === 'DELETED') {
    throw badRequest('Invalid or expired reset token');
  }

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);

  await prisma.$transaction(async (tx) => {
    if (tx.passwordReset.updateMany) {
      const claimed = await tx.passwordReset.updateMany({
        where: { id: reset.id, status: 'PENDING', expiresAt: { gt: now } },
        data: { status: 'USED', usedAt: now },
      });
      if (claimed.count !== 1) {
        throw badRequest('Invalid or expired reset token');
      }
    } else {
      await tx.passwordReset.update({
        where: { id: reset.id },
        data: { status: 'USED', usedAt: now },
      });
    }

    await tx.user.update({
      where: { id: reset.userId },
      data: { passwordHash },
    });
    await tx.session.updateMany({
      where: { userId: reset.userId, status: 'ACTIVE' },
      data: { status: 'REVOKED' },
    });
  });

  disconnectUserSockets(reset.userId);
  logger.info({ userId: reset.userId }, 'password_recovery_completed');
  return { reset: true };
}

async function getCurrentUser(userId) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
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
  const { notFound } = require('../../lib/errors');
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

async function changePassword(userId, currentSessionId, { currentPassword, newPassword }) {
  const { recordAudit } = require('../../lib/audit');
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.status === 'DELETED') {
    throw unauthorized('Session invalid');
  }
  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) {
    throw unauthorized('Current password is incorrect');
  }
  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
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
        checkedAt: true,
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
  login,
  logout,
  startRecovery,
  confirmRecovery,
  getCurrentUser,
  listActiveSessions,
  revokeSessionById,
  revokeOtherSessions,
  changePassword,
  getVerificationStatus,
  publicUser,
  SESSION_TTL_DAYS,
  BCRYPT_ROUNDS,
};
