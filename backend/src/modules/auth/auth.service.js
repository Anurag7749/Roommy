const bcrypt = require('bcryptjs');
const prisma = require('../../lib/prisma');
const logger = require('../../lib/logger');
const { generateToken, hashToken } = require('../../lib/tokens');
const { unauthorized, conflict, badRequest } = require('../../lib/errors');

const SESSION_TTL_DAYS = Number(process.env.SESSION_TTL_DAYS || 30);
const BCRYPT_ROUNDS = Number(process.env.BCRYPT_ROUNDS || 12);
const PASSWORD_RESET_TTL_HOURS = 1;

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

async function register({ email, phone, password }) {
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
      const { token } = await createSession(user.id, tx);
      return { user: publicUser(user), token };
    });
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
    await tx.user.update({
      where: { id: reset.userId },
      data: { passwordHash },
    });
    await tx.passwordReset.update({
      where: { id: reset.id },
      data: { status: 'USED', usedAt: now },
    });
    await tx.session.updateMany({
      where: { userId: reset.userId, status: 'ACTIVE' },
      data: { status: 'REVOKED' },
    });
  });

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

module.exports = {
  register,
  login,
  logout,
  startRecovery,
  confirmRecovery,
  getCurrentUser,
  publicUser,
  SESSION_TTL_DAYS,
  BCRYPT_ROUNDS,
};
