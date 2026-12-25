const prisma = require('../../lib/prisma');
const logger = require('../../lib/logger');
const { notFound } = require('../../lib/errors');

async function getMyProfile(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { profile: true },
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

  return { ...profile, accountStatus: user.status };
}

async function updateMyProfile(userId, data) {
  const { status, ...profileFields } = data;
  const now = new Date();

  const normalizedProfileFields = { ...profileFields };
  if (normalizedProfileFields.occupationType === '') {
    normalizedProfileFields.occupationType = null;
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

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        email: anonymizedEmail,
        phone: null,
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
        visibility: 'HIDDEN',
      },
    });

    await tx.lifestylePreference.deleteMany({ where: { userId } });
    await tx.locationPreference.deleteMany({ where: { userId } });
    await tx.budgetPreference.deleteMany({ where: { userId } });
    await tx.schedule.deleteMany({ where: { userId } });

    await tx.session.updateMany({
      where: { userId, status: 'ACTIVE' },
      data: { status: 'REVOKED' },
    });

    await tx.passwordReset.updateMany({
      where: { userId, status: 'PENDING' },
      data: { status: 'EXPIRED' },
    });
  });

  logger.info({ userId }, 'account_deleted');
  return { deleted: true };
}

module.exports = { getMyProfile, updateMyProfile, deleteMyAccount };
