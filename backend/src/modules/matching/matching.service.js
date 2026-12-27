const prisma = require('../../lib/prisma');
const { notFound } = require('../../lib/errors');
const { getBlockedUserIds } = require('../../lib/blocks');
const { resolvePublicAvatarUrl } = require('../../lib/photoStorage');
const { calculateCompatibility, SCORE_VERSION, SCORING_WEIGHTS } = require('./scoring');

const MATCH_USER_INCLUDE = {
  profile: true,
  lifestylePreferences: true,
  locationPreference: true,
  budgetPreference: true,
  schedules: true,
};

function canonicalPair(idA, idB) {
  return idA < idB ? [idA, idB] : [idB, idA];
}

function isSufficientlyComplete(user) {
  if (!user || user.status !== 'ACTIVE') return false;
  if (!user.profile || user.profile.visibility !== 'PUBLIC') return false;
  if (!user.profile.onboardingCompletedAt) return false;
  if (!user.profile.displayName || user.profile.displayName.trim().length < 2) return false;

  const hasLocation = Boolean(user.locationPreference?.cityId);
  const hasBudget =
    user.budgetPreference !== null &&
    user.budgetPreference !== undefined &&
    (user.budgetPreference.minMonthly !== null || user.budgetPreference.maxMonthly !== null);
  const hasLifestyle = Array.isArray(user.lifestylePreferences) && user.lifestylePreferences.length > 0;
  const hasSchedule = Array.isArray(user.schedules) && user.schedules.length > 0;

  return hasLocation || hasBudget || hasLifestyle || hasSchedule;
}

function toSafeCandidatePreview(candidate, includeFullBio = false) {
  const bio = candidate.profile?.bio || '';
  const seen = new Set();
  const scheduleCategories = [];
  for (const s of candidate.schedules || []) {
    const key = `${s.category}|${s.dayPattern || ''}|${Boolean(s.approximate)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    scheduleCategories.push({
      category: s.category,
      dayPattern: s.dayPattern || null,
      approximate: Boolean(s.approximate),
    });
  }

  return {
    userId: candidate.id,
    displayName: candidate.profile?.displayName || null,
    avatarUrl: resolvePublicAvatarUrl(candidate.profile),
    occupationType: candidate.profile?.occupationType || null,
    bio: includeFullBio ? bio : bio.length > 160 ? `${bio.slice(0, 157)}...` : bio,
    location: candidate.locationPreference
      ? {
          cityId: candidate.locationPreference.cityId,
          areaId: candidate.locationPreference.areaId,
        }
      : null,
    budget: candidate.budgetPreference
      ? {
          minMonthly:
            candidate.budgetPreference.minMonthly !== null
              ? Number(candidate.budgetPreference.minMonthly)
              : null,
          maxMonthly:
            candidate.budgetPreference.maxMonthly !== null
              ? Number(candidate.budgetPreference.maxMonthly)
              : null,
          currency: candidate.budgetPreference.currency,
          period: candidate.budgetPreference.period,
        }
      : null,
    moveWindow: {
      start: candidate.profile?.moveWindowStart || null,
      end: candidate.profile?.moveWindowEnd || null,
    },
    freshnessUpdatedAt: candidate.profile?.freshnessUpdatedAt || null,
    scheduleSummary: scheduleCategories,
  };
}

async function persistMatch(userIdA, userIdB, result) {
  const [userAId, userBId] = canonicalPair(userIdA, userIdB);
  const categoryScores = {
    ...result.categoryScores,
    weights: result.weights,
    coverage: result.coverage,
    isStale: result.isStale,
    freshnessFactor: result.freshnessFactor,
    alignments: result.alignments,
    differences: result.differences,
    unknowns: result.unknowns,
    mustHaveConflicts: result.mustHaveConflicts,
  };

  return prisma.match.upsert({
    where: {
      userAId_userBId_scoreVersion: {
        userAId,
        userBId,
        scoreVersion: result.scoreVersion,
      },
    },
    create: {
      userAId,
      userBId,
      score: result.score,
      categoryScores,
      scoreVersion: result.scoreVersion,
      calculatedAt: new Date(result.calculatedAt),
    },
    update: {
      score: result.score,
      categoryScores,
      calculatedAt: new Date(result.calculatedAt),
    },
  });
}

async function getConnectionStatusMap(currentUserId, candidateIds) {
  if (!candidateIds.length || !prisma.connectionRequest?.findMany) return new Map();
  const conns = await prisma.connectionRequest.findMany({
    where: {
      OR: [
        { senderId: currentUserId, recipientId: { in: candidateIds } },
        { senderId: { in: candidateIds }, recipientId: currentUserId },
      ],
      status: { in: ['PENDING', 'ACCEPTED'] },
    },
    select: {
      id: true,
      senderId: true,
      recipientId: true,
      status: true,
      conversation: { select: { id: true } },
    },
  });
  const map = new Map();
  for (const c of conns) {
    const peerId = c.senderId === currentUserId ? c.recipientId : c.senderId;
    map.set(peerId, {
      id: c.id,
      status: c.status,
      direction: c.senderId === currentUserId ? 'OUTGOING' : 'INCOMING',
      conversationId: c.status === 'ACCEPTED' ? c.conversation?.id || null : null,
    });
  }
  return map;
}

async function listMatches(currentUserId, query) {
  const { page = 1, limit = 20, city, area, minScore, includeConflicts = false } = query;

  const [currentUser, blockedIds] = await Promise.all([
    prisma.user.findUnique({
      where: { id: currentUserId },
      include: MATCH_USER_INCLUDE,
    }),
    getBlockedUserIds(currentUserId),
  ]);

  if (!currentUser || currentUser.status === 'DELETED') {
    throw notFound('User not found');
  }

  const excludedIds = [currentUserId, ...blockedIds];
  const candidateWhere = {
    id: { notIn: excludedIds },
    status: 'ACTIVE',
    profile: {
      is: {
        visibility: 'PUBLIC',
        displayName: { not: null },
        onboardingCompletedAt: { not: null },
      },
    },
  };

  if (city || area) {
    candidateWhere.locationPreference = {
      is: {
        ...(city ? { cityId: { equals: city, mode: 'insensitive' } } : {}),
        ...(area ? { areaId: { contains: area, mode: 'insensitive' } } : {}),
      },
    };
  }

  const candidates = await prisma.user.findMany({
    where: candidateWhere,
    include: MATCH_USER_INCLUDE,
    take: 250,
  });

  const scored = [];
  for (const candidate of candidates) {
    if (!isSufficientlyComplete(candidate)) continue;

    const compatibility = calculateCompatibility(currentUser, candidate);
    if (!includeConflicts && compatibility.mustHaveConflicts.length > 0) {
      continue;
    }
    if (minScore !== undefined && (compatibility.score === null || compatibility.score < minScore)) {
      continue;
    }

    scored.push({ candidate, compatibility });
  }

  scored.sort((a, b) => {
    const scoreA = a.compatibility.score ?? -1;
    const scoreB = b.compatibility.score ?? -1;
    if (scoreB !== scoreA) return scoreB - scoreA;
    if (b.compatibility.coverage !== a.compatibility.coverage) {
      return b.compatibility.coverage - a.compatibility.coverage;
    }
    return a.candidate.id.localeCompare(b.candidate.id);
  });

  const total = scored.length;
  const startIndex = (page - 1) * limit;
  const pageSlice = scored.slice(startIndex, startIndex + limit);

  // Persist only the visible page in parallel instead of sequential writes for every candidate
  const persisted = await Promise.all(
    pageSlice.map((entry) => persistMatch(currentUserId, entry.candidate.id, entry.compatibility)),
  );
  const connMap = await getConnectionStatusMap(
    currentUserId,
    pageSlice.map((entry) => entry.candidate.id),
  );

  const items = pageSlice.map((entry, idx) => ({
    id: persisted[idx].id,
    candidate: toSafeCandidatePreview(entry.candidate, false),
    connection: connMap.get(entry.candidate.id) || null,
    ...entry.compatibility,
  }));

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
    scoreVersion: SCORE_VERSION,
    weights: SCORING_WEIGHTS,
    viewerState: {
      status: currentUser.status,
      isComplete: isSufficientlyComplete(currentUser),
    },
  };
}

async function getMatchDetail(currentUserId, id) {
  const [currentUser, blockedIds] = await Promise.all([
    prisma.user.findUnique({
      where: { id: currentUserId },
      include: MATCH_USER_INCLUDE,
    }),
    getBlockedUserIds(currentUserId),
  ]);

  if (!currentUser || currentUser.status === 'DELETED') {
    throw notFound('User not found');
  }

  let candidateId = null;
  const existingMatch = await prisma.match.findUnique({ where: { id } });
  if (existingMatch) {
    if (existingMatch.userAId !== currentUserId && existingMatch.userBId !== currentUserId) {
      throw notFound('Match not found');
    }
    candidateId = existingMatch.userAId === currentUserId ? existingMatch.userBId : existingMatch.userAId;
  } else {
    candidateId = id;
  }

  if (candidateId === currentUserId || blockedIds.has(candidateId)) {
    throw notFound('Match not found');
  }

  const candidate = await prisma.user.findUnique({
    where: { id: candidateId },
    include: MATCH_USER_INCLUDE,
  });

  if (!isSufficientlyComplete(candidate)) {
    throw notFound('Match not found');
  }

  const compatibility = calculateCompatibility(currentUser, candidate);
  const [stored, connMap] = await Promise.all([
    persistMatch(currentUserId, candidate.id, compatibility),
    getConnectionStatusMap(currentUserId, [candidate.id]),
  ]);

  return {
    id: stored.id,
    candidate: toSafeCandidatePreview(candidate, true),
    connection: connMap.get(candidate.id) || null,
    ...compatibility,
  };
}

module.exports = {
  canonicalPair,
  isSufficientlyComplete,
  toSafeCandidatePreview,
  listMatches,
  getMatchDetail,
};
