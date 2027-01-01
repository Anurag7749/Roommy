const prisma = require('../lib/prisma');
const { unauthorized, forbidden } = require('../lib/errors');
const { hashToken } = require('../lib/tokens');
const { SESSION_COOKIE_NAME, SESSION_LAST_SEEN_THROTTLE_MS } = require('../lib/constants');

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
            emailVerifiedAt: true,
            createdAt: true,
            profile: {
              select: {
                onboardingCompletedAt: true,
                visibility: true,
                displayName: true,
              },
            },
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

    if (session.user.status !== 'ACTIVE' && session.user.status !== 'PAUSED') {
      return next(forbidden('This account is not active. Please contact support.', 'ACCOUNT_INACTIVE'));
    }

    if (!session.user.emailVerifiedAt) {
      return next(forbidden('Please verify your email address before accessing this feature.'));
    }

    const lastSeenMs = session.lastSeenAt ? new Date(session.lastSeenAt).getTime() : 0;
    if (now.getTime() - lastSeenMs >= SESSION_LAST_SEEN_THROTTLE_MS) {
      await prisma.session
        .update({
          where: { id: session.id },
          data: { lastSeenAt: now },
        })
        .catch(() => undefined);
    }

    req.session = session;
    req.user = {
      id: session.user.id,
      email: session.user.email,
      phone: session.user.phone,
      role: session.user.role,
      status: session.user.status,
      emailVerified: Boolean(session.user.emailVerifiedAt),
      onboardingCompleted: Boolean(session.user.profile?.onboardingCompletedAt),
      visibility: session.user.profile?.visibility || 'HIDDEN',
      createdAt: session.user.createdAt,
    };
    req.userId = session.userId;
    return next();
  } catch (err) {
    return next(err);
  }
}

function requireOnboardingComplete(req, res, next) {
  if (!req.user || !req.user.onboardingCompleted) {
    return next(forbidden('Please complete your profile onboarding before accessing this feature.'));
  }
  return next();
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

module.exports = { requireAuth, requireOnboardingComplete, requireRole, SESSION_COOKIE_NAME };
