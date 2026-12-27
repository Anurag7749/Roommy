const prisma = require('../../lib/prisma');
const logger = require('../../lib/logger');
const { generateToken, hashToken } = require('../../lib/tokens');
const { notFound, badRequest, forbidden } = require('../../lib/errors');
const { recordAudit } = require('../../lib/audit');
const { hasBlockBetween } = require('../../lib/blocks');
const {
  PHOTO_KEY_PREFIX,
  isPrivatePhotoKey,
  savePrivatePhoto,
  readPrivatePhoto,
  deletePrivatePhoto,
  verifyPhotoSignature,
  resolveOwnerAvatarUrl,
} = require('../../lib/photoStorage');
const { disconnectRoomForUsers, disconnectUserSockets } = require('../../realtime/socket');
const { getOnboardingStatus } = require('./onboarding');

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
      lifestylePreferences: { select: { id: true, category: true, value: true } },
      schedules: { select: { id: true, category: true } },
      consentRecords: { select: { purpose: true, status: true } },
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
        visibility: 'HIDDEN',
        showAvatar: false,
      },
    });
  }

  const onboarding = getOnboardingStatus({ ...user, profile });

  return {
    ...profile,
    avatarUrl: resolveOwnerAvatarUrl(profile),
    hasPhoto: Boolean(profile.avatarUrl),
    isPrivatePhoto: isPrivatePhotoKey(profile.avatarUrl),
    accountStatus: user.status,
    preferredCity: user.locationPreference?.cityId || null,
    preferredArea: user.locationPreference?.areaId || null,
    completionPercentage: calculateCompletion(user, profile),
    onboarding,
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

    const existingProfile = await tx.userProfile.findUnique
      ? await tx.userProfile.findUnique({
          where: { userId },
          select: { onboardingCompletedAt: true },
        })
      : null;

    if (
      normalizedProfileFields.visibility === 'PUBLIC' &&
      tx.userProfile.findUnique &&
      !existingProfile?.onboardingCompletedAt
    ) {
      throw badRequest('Please complete onboarding before making your profile visible in discovery.');
    }

    const profile = await tx.userProfile.upsert({
      where: { userId },
      create: {
        userId,
        visibility: 'HIDDEN',
        showAvatar: Boolean(normalizedProfileFields.showAvatar),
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

    return {
      ...profile,
      avatarUrl: resolveOwnerAvatarUrl(profile),
      hasPhoto: Boolean(profile.avatarUrl),
      isPrivatePhoto: isPrivatePhotoKey(profile.avatarUrl),
      accountStatus,
    };
  });

  return result;
}

async function deleteMyAccount(userId) {
  const now = new Date();
  const anonymizedEmail = `deleted-${userId}@deleted.local`;
  const unmatchableHash = `deleted:${hashToken(generateToken())}`;
  const closedConversationIds = [];

  let previousAvatarUrl = null;
  await prisma.$transaction(async (tx) => {
    if (tx.userProfile?.findUnique) {
      const existingProf = await tx.userProfile.findUnique({
        where: { userId },
        select: { avatarUrl: true },
      });
      previousAvatarUrl = existingProf?.avatarUrl || null;
    }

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
        avatarUrl: null,
        showAvatar: false,
        bio: null,
        occupationType: null,
        currentCity: null,
        visibility: 'HIDDEN',
        onboardingCompletedAt: null,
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

    if (tx.emailVerification?.updateMany) {
      await tx.emailVerification.updateMany({
        where: { userId, status: 'PENDING' },
        data: { status: 'EXPIRED' },
      });
    }

    if (tx.oAuthAccount?.deleteMany) {
      await tx.oAuthAccount.deleteMany({ where: { userId } });
    }

    if (tx.verificationRecord?.deleteMany) {
      await tx.verificationRecord.deleteMany({ where: { userId } });
    }

    if (tx.livenessChallenge?.deleteMany) {
      await tx.livenessChallenge.deleteMany({ where: { userId } });
    }

    if (tx.consentRecord?.deleteMany) {
      await tx.consentRecord.deleteMany({ where: { userId } });
    }

    await recordAudit(
      {
        actorId: null,
        action: 'ACCOUNT_DELETED',
        resourceType: 'USER',
        resourceId: userId,
        outcome: 'SUCCESS',
      },
      tx,
    );
  });

  for (const convId of closedConversationIds) {
    disconnectRoomForUsers(convId);
  }
  disconnectUserSockets(userId);
  if (previousAvatarUrl) {
    await deletePrivatePhoto(previousAvatarUrl).catch(() => undefined);
  }

  logger.info({ userId }, 'account_deleted');
  return { deleted: true };
}

async function uploadMyPhoto(userId, imageBuffer) {
  const existing = await prisma.userProfile.findUnique({
    where: { userId },
    select: { id: true, avatarUrl: true, showAvatar: true },
  });

  const saved = await savePrivatePhoto(imageBuffer);

  let updated;
  try {
    updated = await prisma.$transaction(async (tx) => {
      const profile = await tx.userProfile.upsert({
        where: { userId },
        create: {
          userId,
          avatarUrl: saved.storedValue,
          showAvatar: false,
          visibility: 'HIDDEN',
          freshnessUpdatedAt: new Date(),
        },
        update: {
          avatarUrl: saved.storedValue,
          freshnessUpdatedAt: new Date(),
        },
      });
      await recordAudit(
        {
          actorId: userId,
          action: 'PHOTO_UPDATED',
          resourceType: 'USER_PROFILE',
          resourceId: profile.id,
          outcome: 'SUCCESS',
        },
        tx,
      );
      return profile;
    });
  } catch (err) {
    await deletePrivatePhoto(saved.storedValue).catch(() => undefined);
    throw err;
  }

  if (existing?.avatarUrl && existing.avatarUrl !== saved.storedValue) {
    await deletePrivatePhoto(existing.avatarUrl).catch(() => undefined);
  }

  return {
    avatarUrl: resolveOwnerAvatarUrl(updated),
    hasPhoto: true,
    isPrivatePhoto: true,
    showAvatar: Boolean(updated.showAvatar),
  };
}

async function deleteMyPhoto(userId) {
  const existing = await prisma.userProfile.findUnique({
    where: { userId },
    select: { id: true, avatarUrl: true },
  });

  await prisma.$transaction(async (tx) => {
    await tx.userProfile.updateMany({
      where: { userId },
      data: { avatarUrl: null, showAvatar: false, freshnessUpdatedAt: new Date() },
    });
    if (existing?.id) {
      await recordAudit(
        {
          actorId: userId,
          action: 'PHOTO_DELETED',
          resourceType: 'USER_PROFILE',
          resourceId: existing.id,
          outcome: 'SUCCESS',
        },
        tx,
      );
    }
  });

  if (existing?.avatarUrl) {
    await deletePrivatePhoto(existing.avatarUrl).catch(() => undefined);
  }

  return { deleted: true };
}

async function getAuthorizedPhoto(viewerUserId, objectKey, exp, sig) {
  if (!verifyPhotoSignature(objectKey, exp, sig)) {
    throw forbidden('This photo link is invalid or has expired.');
  }

  const storedValue = `${PHOTO_KEY_PREFIX}${objectKey}`;
  const ownerProfile = await prisma.userProfile.findFirst({
    where: { avatarUrl: storedValue },
    include: {
      user: { select: { id: true, status: true } },
    },
  });

  if (!ownerProfile || !ownerProfile.user || ownerProfile.user.status === 'DELETED') {
    throw notFound('Photo not found');
  }

  const isOwner = ownerProfile.userId === viewerUserId;
  if (!isOwner) {
    if (
      ownerProfile.user.status !== 'ACTIVE' ||
      ownerProfile.visibility !== 'PUBLIC' ||
      !ownerProfile.onboardingCompletedAt ||
      !ownerProfile.showAvatar
    ) {
      throw forbidden('You do not have permission to view this photo.');
    }
    if (await hasBlockBetween(viewerUserId, ownerProfile.userId)) {
      throw forbidden('You do not have permission to view this photo.');
    }
  }

  try {
    return await readPrivatePhoto(objectKey);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      throw notFound('Photo not found');
    }
    throw err;
  }
}

async function completeOnboarding(userId, { visibility = 'HIDDEN', showAvatar } = {}) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      profile: true,
      locationPreference: { select: { cityId: true, areaId: true, level: true } },
      budgetPreference: { select: { minMonthly: true, maxMonthly: true, currency: true } },
      lifestylePreferences: { select: { id: true, category: true, value: true } },
      schedules: { select: { id: true, category: true } },
      consentRecords: { select: { purpose: true, status: true } },
    },
  });

  if (!user || user.status === 'DELETED') {
    throw notFound('User not found');
  }

  const onboarding = getOnboardingStatus(user);
  if (!onboarding.completed && onboarding.missingFields.length > 0) {
    throw badRequest(`Please complete the required profile fields first: ${onboarding.missingFields.join(', ')}.`);
  }

  const now = new Date();
  const completedAt = user.profile?.onboardingCompletedAt || now;
  const nextShowAvatar = showAvatar !== undefined ? Boolean(showAvatar) : Boolean(user.profile?.showAvatar);

  const profile = await prisma.$transaction(async (tx) => {
    const updated = await tx.userProfile.upsert({
      where: { userId },
      create: {
        userId,
        visibility,
        showAvatar: nextShowAvatar,
        onboardingCompletedAt: completedAt,
        freshnessUpdatedAt: now,
      },
      update: {
        visibility,
        showAvatar: nextShowAvatar,
        onboardingCompletedAt: completedAt,
        freshnessUpdatedAt: now,
      },
    });
    await recordAudit(
      {
        actorId: userId,
        action: 'ONBOARDING_COMPLETED',
        resourceType: 'USER_PROFILE',
        resourceId: updated.id,
        outcome: 'SUCCESS',
      },
      tx,
    );
    return updated;
  });

  return {
    profile: {
      ...profile,
      avatarUrl: resolveOwnerAvatarUrl(profile),
      hasPhoto: Boolean(profile.avatarUrl),
      isPrivatePhoto: isPrivatePhotoKey(profile.avatarUrl),
      accountStatus: user.status,
    },
    onboarding: getOnboardingStatus({ ...user, profile }),
  };
}

module.exports = {
  getMyProfile,
  updateMyProfile,
  completeOnboarding,
  uploadMyPhoto,
  deleteMyPhoto,
  getAuthorizedPhoto,
  deleteMyAccount,
  calculateCompletion,
};
