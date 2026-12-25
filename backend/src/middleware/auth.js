const prisma = require('../lib/prisma');
const { unauthorized, forbidden } = require('../lib/errors');
const { hashToken } = require('../lib/tokens');

const SESSION_COOKIE_NAME = process.env.SESSION_COOKIE_NAME || 'rm_session';

async function requireAuth(req, res, next) {
  try {
    const token = req.cookies ? req.cookies[SESSION_COOKIE_NAME] : undefined;
    if (!token) {
      return next(unauthorized('Session required'));
    }

    const session = await prisma.session.findFirst({
      where: {
        tokenHash: hashToken(token),
        status: 'ACTIVE',
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            phone: true,
            role: true,
            status: true,
            createdAt: true,
          },
        },
      },
    });

    const now = new Date();
    if (!session || session.expiresAt <= now) {
      if (session) {
        await prisma.session
          .update({
            where: { id: session.id },
            data: { status: 'EXPIRED' },
          })
          .catch(() => undefined);
      }
      return next(unauthorized('Session expired'));
    }

    if (!session.user || session.user.status === 'DELETED') {
      return next(unauthorized('Session invalid'));
    }

    await prisma.session
      .update({
        where: { id: session.id },
        data: { lastSeenAt: now },
      })
      .catch(() => undefined);

    req.session = session;
    req.user = session.user;
    req.userId = session.userId;
    return next();
  } catch (err) {
    return next(err);
  }
}

function requireRole(allowedRoles) {
  const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
  return (req, res, next) => {
    if (!req.user || !req.user.role || !roles.includes(req.user.role)) {
      return next(forbidden('Insufficient permissions'));
    }
    return next();
  };
}

module.exports = { requireAuth, requireRole, SESSION_COOKIE_NAME };
