const prisma = require('../../lib/prisma');
const { badRequest, forbidden, notFound, conflict } = require('../../lib/errors');
const { calculateCompatibility, SCORE_VERSION } = require('../matching/scoring');
const { hasBlockBetween } = require('../connections/connections.service');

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

  return {
    scoreVersion: SCORE_VERSION,
    memberCount: n,
    expectedPairCount,
    pairs,
    averageScore: knownScoreCount > 0 ? Math.round((knownScoreSum / knownScoreCount) * 100) / 100 : null,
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

  const activeCount = group.members.filter((m) => m.status === 'ACTIVE').length;
  if (activeCount >= group.maxMembers) {
    throw conflict('Group has reached its maximum member limit');
  }

  const invitee = await prisma.user.findUnique({
    where: { id: inviteeId },
    select: { id: true, status: true },
  });
  if (!invitee || invitee.status !== 'ACTIVE') {
    throw notFound('User not found');
  }

  if (await hasBlockBetween(inviterId, inviteeId)) {
    throw forbidden('Unable to invite this user');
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

    const activeCount = group.members.filter((m) => m.status === 'ACTIVE').length;
    if (activeCount >= group.maxMembers) {
      throw conflict('Group is full');
    }

    for (const member of group.members) {
      if (member.status === 'ACTIVE' && (await hasBlockBetween(userId, member.userId, tx))) {
        throw forbidden('Cannot join group due to a block with an existing member');
      }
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

  return { left: true };
}

module.exports = {
  calculateGroupPairwise,
  createGroup,
  listMyGroups,
  getGroupDetail,
  inviteToGroup,
  joinGroup,
  leaveGroup,
};

