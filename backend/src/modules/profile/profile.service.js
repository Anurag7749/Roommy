const prisma = require('../../lib/prisma');
const logger = require('../../lib/logger');
const { generateToken, hashToken } = require('../../lib/tokens');
const { notFound } = require('../../lib/errors');
const { disconnectRoomForUsers, disconnectUserSockets } = require('../../realtime/socket');

function calculateCompletion(user, profile) {
  const checks = [
    Boolean(profile?.displayName && profile.displayName.trim().length >= 2),
    Boolean(profile?.occupationType && profile.occupationType.trim().length >= 2),
    Boolean(profile?.bio && profile.bio.trim().length >= 10),
    Boolean(user.locationPreference?.cityId),
    Boolean(
      user.budgetPreference &&
        (user.budgetPreference.minMonthly !== null || user.budgetPreference.maxMonthly !== null),
    ),
    Boolean(profile?.moveWindowStart || profile?.moveWindowEnd),
    Boolean(Array.isArray(user.lifestylePreferences) && user.lifestylePreferences.length >= 2),
    Boolean(Array.isArray(user.schedules) && user.schedules.length >= 1),
  ];
  const completed = checks.filter(Boolean).length;
  return Math.round((completed / checks.length) * 100);
}

async function getMyProfile(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      profile: true,
      locationPreference: { select: { cityId: true, areaId: true, level: true } },
      budgetPreference: { select: { minMonthly: true, maxMonthly: true, currency: true } },
      lifestylePreferences: { select: { id: true } },
      schedules: { select: { id: true } },
    },
  });

  if (!user || user.status === 'DELETED') {
    throw notFound('User not found');
  }

  let profile = user.profile;
  if (!profile) {
    profile = await prisma.userProfile.create({
      data: {
        userId,
        visibility: 'PUBLIC',
      },
    });
  }

  return {
    ...profile,
    accountStatus: user.status,
    preferredCity: user.locationPreference?.cityId || null,
    preferredArea: user.locationPreference?.areaId || null,
    completionPercentage: calculateCompletion(user, profile),
  };
}

async function updateMyProfile(userId, data) {
  const { status, ...profileFields } = data;
  const now = new Date();

  const normalizedProfileFields = { ...profileFields };
  if (normalizedProfileFields.occupationType === '') {
    normalizedProfileFields.occupationType = null;
  }
  if (normalizedProfileFields.currentCity === '') {
    normalizedProfileFields.currentCity = null;
  }

  const result = await prisma.$transaction(async (tx) => {
    let accountStatus;
    if (status) {
      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: {
          status,
          pausedAt: status === 'PAUSED' ? now : null,
        },
        select: { status: true },
      });
      accountStatus = updatedUser.status;
    } else {
      const currentUser = await tx.user.findUnique({
        where: { id: userId },
        select: { status: true },
      });
      accountStatus = currentUser ? currentUser.status : 'ACTIVE';
    }

    const profile = await tx.userProfile.upsert({
      where: { userId },
      create: {
        userId,
        visibility: normalizedProfileFields.visibility || 'PUBLIC',
        displayName: normalizedProfileFields.displayName ?? null,
        bio: normalizedProfileFields.bio ?? null,
        occupationType: normalizedProfileFields.occupationType ?? null,
        currentCity: normalizedProfileFields.currentCity ?? null,
        freshnessUpdatedAt: now,
      },
      update: {
        ...normalizedProfileFields,
        freshnessUpdatedAt: now,
      },
    });

    return { ...profile, accountStatus };
  });

  return result;
}

async function deleteMyAccount(userId) {
  const now = new Date();
  const anonymizedEmail = `deleted-${userId}@deleted.local`;
  const unmatchableHash = `deleted:${hashToken(generateToken())}`;
  const closedConversationIds = [];

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        email: anonymizedEmail,
        phone: null,
        passwordHash: unmatchableHash,
        status: 'DELETED',
        deletedAt: now,
      },
    });

    await tx.userProfile.updateMany({
      where: { userId },
      data: {
        displayName: 'Deleted user',
        bio: null,
        occupationType: null,
        currentCity: null,
        visibility: 'HIDDEN',
      },
    });

    await tx.lifestylePreference.deleteMany({ where: { userId } });
    await tx.locationPreference.deleteMany({ where: { userId } });
    await tx.budgetPreference.deleteMany({ where: { userId } });
    await tx.schedule.deleteMany({ where: { userId } });

    if (tx.match?.deleteMany) {
      await tx.match.deleteMany({
        where: { OR: [{ userAId: userId }, { userBId: userId }] },
      });
    }

    if (tx.connectionRequest?.findMany) {
      const conns = await tx.connectionRequest.findMany({
        where: {
          OR: [{ senderId: userId }, { recipientId: userId }],
          status: { in: ['PENDING', 'ACCEPTED'] },
        },
        include: { conversation: { select: { id: true } } },
      });

      for (const conn of conns) {
        await tx.connectionRequest.update({
          where: { id: conn.id },
          data: { status: 'REVOKED', decidedAt: now },
        });
        await tx.contactShare.updateMany({
          where: { connectionId: conn.id, consentStatus: 'GRANTED' },
          data: { consentStatus: 'REVOKED', revokedAt: now },
        });
        if (conn.conversation) {
          closedConversationIds.push(conn.conversation.id);
          await tx.conversation.update({
            where: { id: conn.conversation.id },
            data: { status: 'CLOSED' },
          });
          await tx.conversationMember.updateMany({
            where: { conversationId: conn.conversation.id, leftAt: null },
            data: { leftAt: now },
          });
        }
      }
    }

    if (tx.groupMember?.updateMany) {
      await tx.groupMember.updateMany({
        where: { userId, status: { in: ['ACTIVE', 'INVITED'] } },
        data: { status: 'LEFT', leftAt: now },
      });
    }

    await tx.session.updateMany({
      where: { userId, status: 'ACTIVE' },
      data: { status: 'REVOKED' },
    });

    await tx.passwordReset.updateMany({
      where: { userId, status: 'PENDING' },
      data: { status: 'EXPIRED' },
    });
  });

  for (const convId of closedConversationIds) {
    disconnectRoomForUsers(convId);
  }
  disconnectUserSockets(userId);

  logger.info({ userId }, 'account_deleted');
  return { deleted: true };
}

module.exports = { getMyProfile, updateMyProfile, deleteMyAccount, calculateCompletion };
