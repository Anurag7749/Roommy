const prisma = require('../../lib/prisma');
const { badRequest, forbidden, notFound, conflict } = require('../../lib/errors');
const { hasBlockWithAny } = require('../../lib/blocks');
const { calculateCompatibility, SCORE_VERSION } = require('../matching/scoring');

const MEMBER_USER_INCLUDE = {
  profile: true,
  lifestylePreferences: true,
  locationPreference: true,
  budgetPreference: true,
  schedules: true,
};

function toSafeMember(member) {
  return {
    userId: member.userId,
    displayName: member.user?.profile?.displayName || 'Unnamed user',
    occupationType: member.user?.profile?.occupationType || null,
    role: member.role,
    status: member.status,
    joinedAt: member.joinedAt,
  };
}

function formatGroup(group) {
  return {
    id: group.id,
    creatorId: group.creatorId,
    name: group.name,
    cityId: group.cityId,
    areaId: group.areaId,
    budgetMin: group.budgetMin !== null && group.budgetMin !== undefined ? Number(group.budgetMin) : null,
    budgetMax: group.budgetMax !== null && group.budgetMax !== undefined ? Number(group.budgetMax) : null,
    currency: group.currency,
    moveWindowStart: group.moveWindowStart,
    moveWindowEnd: group.moveWindowEnd,
    maxMembers: group.maxMembers,
    status: group.status,
    createdAt: group.createdAt,
  };
}

/**
 * Calculates every unique n(n-1)/2 pair across ACTIVE group members.
 * Surfaces lowestPair and all mustHaveConflicts so averages never hide critical conflicts (BR-08 / TRD §5.5).
 */
function calculateGroupPairwise(activeMembers, options = {}) {
  const n = activeMembers.length;
  const expectedPairCount = (n * (n - 1)) / 2;
  const pairs = [];
  const criticalConflicts = [];
  let knownScoreSum = 0;
  let knownScoreCount = 0;
  let lowestPair = null;

  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const mA = activeMembers[i];
      const mB = activeMembers[j];
      const compat = calculateCompatibility(mA.user, mB.user, options);
      const pair = {
        userAId: mA.userId,
        userAName: mA.user?.profile?.displayName || 'Unnamed user',
        userBId: mB.userId,
        userBName: mB.user?.profile?.displayName || 'Unnamed user',
        score: compat.score,
        coverage: compat.coverage,
        isStale: compat.isStale,
        categoryScores: compat.categoryScores,
        mustHaveConflicts: compat.mustHaveConflicts,
        scoreVersion: compat.scoreVersion,
      };
      pairs.push(pair);

      if (compat.mustHaveConflicts.length > 0) {
        criticalConflicts.push({
          pair: `${pair.userAName} & ${pair.userBName}`,
          userAId: pair.userAId,
          userBId: pair.userBId,
          conflicts: compat.mustHaveConflicts,
        });
      }

      if (compat.score !== null) {
        knownScoreSum += compat.score;
        knownScoreCount += 1;
        if (!lowestPair || compat.score < lowestPair.score) {
          lowestPair = pair;
        }
      }
    }
  }

  const averageScore =
    knownScoreCount > 0 ? Math.round((knownScoreSum / knownScoreCount) * 100) / 100 : null;
  // Conflict-aware group score: blends average (65%) and weakest pair (35%),
  // then subtracts a penalty per conflicting pair so averages never hide dealbreakers.
  const conflictPenalty = Math.min(30, criticalConflicts.length * 15);
  const groupCompatibilityScore =
    averageScore !== null && lowestPair !== null
      ? Math.max(
          0,
          Math.min(100, Math.round((0.65 * averageScore + 0.35 * lowestPair.score - conflictPenalty) * 100) / 100),
        )
      : null;

  return {
    scoreVersion: SCORE_VERSION,
    memberCount: n,
    expectedPairCount,
    pairs,
    averageScore,
    conflictPenalty,
    groupCompatibilityScore,
    lowestPair,
    hasCriticalConflicts: criticalConflicts.length > 0,
    criticalConflicts,
  };
}

async function createGroup(creatorId, data) {
  const now = new Date();
  const group = await prisma.$transaction(async (tx) => {
    const created = await tx.group.create({
      data: {
        creatorId,
        name: data.name,
        cityId: data.cityId ?? null,
        areaId: data.areaId ?? null,
        budgetMin: data.budgetMin ?? null,
        budgetMax: data.budgetMax ?? null,
        currency: data.currency || 'INR',
        moveWindowStart: data.moveWindowStart ? new Date(data.moveWindowStart) : null,
        moveWindowEnd: data.moveWindowEnd ? new Date(data.moveWindowEnd) : null,
        maxMembers: data.maxMembers || 4,
        status: 'ACTIVE',
      },
    });
    await tx.groupMember.create({
      data: {
        groupId: created.id,
        userId: creatorId,
        role: 'OWNER',
        status: 'ACTIVE',
        joinedAt: now,
      },
    });
    return created;
  });

  return formatGroup(group);
}

async function listMyGroups(userId) {
  const memberships = await prisma.groupMember.findMany({
    where: {
      userId,
      status: { in: ['ACTIVE', 'INVITED'] },
      group: { status: 'ACTIVE' },
    },
    include: {
      group: {
        include: {
          members: {
            where: { status: 'ACTIVE' },
            select: { userId: true },
          },
        },
      },
    },
    orderBy: { group: { createdAt: 'desc' } },
  });

  return memberships.map((m) => ({
    ...formatGroup(m.group),
    myRole: m.role,
    myStatus: m.status,
    activeMemberCount: m.group.members.length,
  }));
}

async function getGroupDetail(userId, groupId) {
  const group = await prisma.group.findUnique({
    where: { id: groupId },
    include: {
      members: {
        include: {
          user: { include: MEMBER_USER_INCLUDE },
        },
      },
    },
  });

  if (!group) {
    throw notFound('Group not found');
  }

  const myMembership = group.members.find((m) => m.userId === userId);
  if (!myMembership || myMembership.status !== 'ACTIVE') {
    throw forbidden('Active group membership is required');
  }

  const activeMembers = group.members.filter((m) => m.status === 'ACTIVE');
  const invitedMembers = group.members.filter((m) => m.status === 'INVITED');
  const pairwise = calculateGroupPairwise(activeMembers);

  return {
    group: formatGroup(group),
    myRole: myMembership.role,
    members: activeMembers.map(toSafeMember),
    invitedCount: invitedMembers.length,
    pairwise,
  };
}

async function inviteToGroup(inviterId, groupId, { userId: inviteeId }) {
  if (inviterId === inviteeId) {
    throw badRequest('You cannot invite yourself');
  }

  const group = await prisma.group.findUnique({
    where: { id: groupId },
    include: { members: true },
  });
  if (!group || group.status !== 'ACTIVE') {
    throw notFound('Group not found');
  }

  const inviterMembership = group.members.find((m) => m.userId === inviterId);
  if (!inviterMembership || inviterMembership.status !== 'ACTIVE') {
    throw forbidden('Only active members can invite others');
  }

  const activeMembers = group.members.filter((m) => m.status === 'ACTIVE');
  if (activeMembers.length >= group.maxMembers) {
    throw conflict('Group has reached its maximum member limit');
  }

  const invitee = await prisma.user.findUnique({
    where: { id: inviteeId },
    select: { id: true, status: true },
  });
  if (!invitee || invitee.status !== 'ACTIVE') {
    throw notFound('User not found');
  }

  const activeMemberIds = activeMembers.map((m) => m.userId);
  if (await hasBlockWithAny(inviteeId, activeMemberIds)) {
    throw forbidden('Unable to invite this user due to a block');
  }

  // Enforce inviting existing mutually accepted connections only
  if (prisma.connectionRequest?.findFirst) {
    const acceptedConn = await prisma.connectionRequest.findFirst({
      where: {
        OR: [
          { senderId: inviterId, recipientId: inviteeId },
          { senderId: inviteeId, recipientId: inviterId },
        ],
        status: 'ACCEPTED',
      },
      select: { id: true },
    });
    if (!acceptedConn) {
      throw forbidden('You can only invite users you have an accepted connection with');
    }
  }

  const existing = group.members.find((m) => m.userId === inviteeId);
  if (existing && (existing.status === 'ACTIVE' || existing.status === 'INVITED')) {
    throw conflict('User is already a member or has a pending invitation');
  }

  const invite = await prisma.groupMember.upsert({
    where: { groupId_userId: { groupId, userId: inviteeId } },
    create: {
      groupId,
      userId: inviteeId,
      role: 'MEMBER',
      status: 'INVITED',
    },
    update: {
      role: 'MEMBER',
      status: 'INVITED',
      joinedAt: null,
      leftAt: null,
    },
  });

  return { invite };
}

async function joinGroup(userId, groupId) {
  const now = new Date();
  const membership = await prisma.$transaction(async (tx) => {
    const group = await tx.group.findUnique({
      where: { id: groupId },
      include: { members: true },
    });
    if (!group || group.status !== 'ACTIVE') {
      throw notFound('Group not found');
    }

    const existing = group.members.find((m) => m.userId === userId);
    if (!existing || existing.status !== 'INVITED') {
      throw forbidden('An active invitation is required to join this group');
    }

    const activeMemberIds = group.members.filter((m) => m.status === 'ACTIVE').map((m) => m.userId);
    if (activeMemberIds.length >= group.maxMembers) {
      throw conflict('Group is full');
    }

    if (await hasBlockWithAny(userId, activeMemberIds, tx)) {
      throw forbidden('Cannot join group due to a block with an existing member');
    }

    return tx.groupMember.update({
      where: { groupId_userId: { groupId, userId } },
      data: {
        status: 'ACTIVE',
        joinedAt: now,
        leftAt: null,
      },
    });
  });

  return { membership };
}

async function declineGroupInvite(userId, groupId) {
  const now = new Date();
  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId } },
  });
  if (!membership || membership.status !== 'INVITED') {
    throw notFound('Pending group invitation not found');
  }
  await prisma.groupMember.update({
    where: { groupId_userId: { groupId, userId } },
    data: { status: 'DECLINED', leftAt: now },
  });
  return { declined: true };
}

async function leaveGroup(userId, groupId) {
  const now = new Date();
  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId } },
  });

  if (!membership || membership.status !== 'ACTIVE') {
    throw notFound('Active group membership not found');
  }

  await prisma.groupMember.update({
    where: { groupId_userId: { groupId, userId } },
    data: {
      status: 'LEFT',
      leftAt: now,
    },
  });

  // Transfer ownership to earliest remaining active member, or close group if empty
  if (prisma.groupMember.findMany && prisma.group?.update) {
    const remaining = await prisma.groupMember.findMany({
      where: { groupId, status: 'ACTIVE' },
      orderBy: { joinedAt: 'asc' },
    });
    if (remaining.length === 0) {
      await prisma.group
        .update({ where: { id: groupId }, data: { status: 'CLOSED' } })
        .catch(() => undefined);
    } else if (membership.role === 'OWNER') {
      await prisma.groupMember
        .update({
          where: { groupId_userId: { groupId, userId: remaining[0].userId } },
          data: { role: 'OWNER' },
        })
        .catch(() => undefined);
    }
  }

  return { left: true };
}

async function updateGroup(actorId, groupId, data) {
  const group = await prisma.group.findUnique({
    where: { id: groupId },
    include: { members: true },
  });
  if (!group || group.status !== 'ACTIVE') {
    throw notFound('Group not found');
  }

  const membership = group.members.find((m) => m.userId === actorId && m.status === 'ACTIVE');
  if (!membership || membership.role !== 'OWNER') {
    throw forbidden('Only the group owner can update group preferences');
  }

  const activeCount = group.members.filter((m) => m.status === 'ACTIVE').length;
  if (data.maxMembers !== undefined && data.maxMembers < activeCount) {
    throw conflict(`maxMembers cannot be less than current active member count (${activeCount})`);
  }

  const nextMin = data.budgetMin !== undefined ? data.budgetMin : (group.budgetMin !== null ? Number(group.budgetMin) : null);
  const nextMax = data.budgetMax !== undefined ? data.budgetMax : (group.budgetMax !== null ? Number(group.budgetMax) : null);
  if (nextMin !== null && nextMax !== null && nextMin > nextMax) {
    throw badRequest('budgetMin must be less than or equal to budgetMax');
  }

  const nextStart =
    data.moveWindowStart !== undefined
      ? (data.moveWindowStart ? new Date(data.moveWindowStart) : null)
      : group.moveWindowStart;
  const nextEnd =
    data.moveWindowEnd !== undefined
      ? (data.moveWindowEnd ? new Date(data.moveWindowEnd) : null)
      : group.moveWindowEnd;
  if (nextStart && nextEnd && nextEnd < nextStart) {
    throw badRequest('moveWindowEnd must be on or after moveWindowStart');
  }

  const updated = await prisma.group.update({
    where: { id: groupId },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.cityId !== undefined ? { cityId: data.cityId } : {}),
      ...(data.areaId !== undefined ? { areaId: data.areaId } : {}),
      ...(data.budgetMin !== undefined ? { budgetMin: data.budgetMin } : {}),
      ...(data.budgetMax !== undefined ? { budgetMax: data.budgetMax } : {}),
      ...(data.currency !== undefined ? { currency: data.currency } : {}),
      ...(data.moveWindowStart !== undefined ? { moveWindowStart: nextStart } : {}),
      ...(data.moveWindowEnd !== undefined ? { moveWindowEnd: nextEnd } : {}),
      ...(data.maxMembers !== undefined ? { maxMembers: data.maxMembers } : {}),
    },
  });

  return formatGroup(updated);
}

async function removeGroupMember(actorId, groupId, targetUserId) {
  if (actorId === targetUserId) {
    throw badRequest('Use leave group to remove yourself');
  }

  const group = await prisma.group.findUnique({
    where: { id: groupId },
    include: { members: true },
  });
  if (!group || group.status !== 'ACTIVE') {
    throw notFound('Group not found');
  }

  const actorMembership = group.members.find((m) => m.userId === actorId && m.status === 'ACTIVE');
  if (!actorMembership || actorMembership.role !== 'OWNER') {
    throw forbidden('Only the group owner can remove members');
  }

  const targetMembership = group.members.find((m) => m.userId === targetUserId && m.status === 'ACTIVE');
  if (!targetMembership) {
    throw notFound('Active group member not found');
  }

  await prisma.groupMember.update({
    where: { groupId_userId: { groupId, userId: targetUserId } },
    data: { status: 'LEFT', leftAt: new Date() },
  });

  return { removed: true };
}

module.exports = {
  calculateGroupPairwise,
  createGroup,
  updateGroup,
  listMyGroups,
  getGroupDetail,
  inviteToGroup,
  joinGroup,
  declineGroupInvite,
  leaveGroup,
  removeGroupMember,
};
