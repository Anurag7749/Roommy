const prisma = require('../../lib/prisma');
const { badRequest } = require('../../lib/errors');

function formatBudget(budget) {
  if (!budget) return null;
  return {
    ...budget,
    minMonthly: budget.minMonthly !== null && budget.minMonthly !== undefined ? Number(budget.minMonthly) : null,
    maxMonthly: budget.maxMonthly !== null && budget.maxMonthly !== undefined ? Number(budget.maxMonthly) : null,
  };
}

function formatMovePreference(profile) {
  if (!profile) {
    return {
      moveWindowStart: null,
      moveWindowEnd: null,
      moveFlexibilityDays: null,
    };
  }
  return {
    moveWindowStart: profile.moveWindowStart,
    moveWindowEnd: profile.moveWindowEnd,
    moveFlexibilityDays: profile.moveFlexibilityDays,
  };
}

function deduplicateLifestyle(items) {
  const map = new Map();
  for (const item of items) {
    const key = item.category.trim().toLowerCase();
    map.set(key, {
      category: item.category.trim(),
      level: item.level,
      value: item.value === '' ? null : (item.value ?? null),
    });
  }
  return [...map.values()];
}

async function getMyPreferences(userId) {
  const [lifestylePreferences, locationPreference, budgetPreference, profile] = await Promise.all([
    prisma.lifestylePreference.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.locationPreference.findUnique({ where: { userId } }),
    prisma.budgetPreference.findUnique({ where: { userId } }),
    prisma.userProfile.findUnique({
      where: { userId },
      select: {
        moveWindowStart: true,
        moveWindowEnd: true,
        moveFlexibilityDays: true,
      },
    }),
  ]);

  return {
    lifestylePreferences,
    locationPreference,
    budgetPreference: formatBudget(budgetPreference),
    movePreference: formatMovePreference(profile),
  };
}

async function updateMyPreferences(userId, data) {
  const now = new Date();

  const result = await prisma.$transaction(async (tx) => {
    let lifestylePreferences;
    if (data.lifestylePreferences !== undefined) {
      const uniqueRows = deduplicateLifestyle(data.lifestylePreferences);
      await tx.lifestylePreference.deleteMany({ where: { userId } });
      if (uniqueRows.length > 0) {
        await tx.lifestylePreference.createMany({
          data: uniqueRows.map((item) => ({
            userId,
            category: item.category,
            level: item.level,
            value: item.value,
          })),
        });
      }
      lifestylePreferences = await tx.lifestylePreference.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
      });
    } else {
      lifestylePreferences = await tx.lifestylePreference.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
      });
    }

    let locationPreference;
    if (data.locationPreference !== undefined) {
      const loc = data.locationPreference;
      locationPreference = await tx.locationPreference.upsert({
        where: { userId },
        create: {
          userId,
          cityId: loc.cityId ?? null,
          areaId: loc.areaId ?? null,
          level: loc.level || 'FLEXIBLE',
        },
        update: {
          ...(loc.cityId !== undefined ? { cityId: loc.cityId } : {}),
          ...(loc.areaId !== undefined ? { areaId: loc.areaId } : {}),
          ...(loc.level !== undefined ? { level: loc.level } : {}),
        },
      });
    } else {
      locationPreference = await tx.locationPreference.findUnique({ where: { userId } });
    }

    let budgetPreference;
    if (data.budgetPreference !== undefined) {
      const bud = data.budgetPreference;
      const existingBudget = await tx.budgetPreference.findUnique({ where: { userId } });
      const nextMin = bud.minMonthly !== undefined ? bud.minMonthly : (existingBudget?.minMonthly !== undefined && existingBudget?.minMonthly !== null ? Number(existingBudget.minMonthly) : null);
      const nextMax = bud.maxMonthly !== undefined ? bud.maxMonthly : (existingBudget?.maxMonthly !== undefined && existingBudget?.maxMonthly !== null ? Number(existingBudget.maxMonthly) : null);
      if (nextMin !== null && nextMax !== null && nextMin > nextMax) {
        throw badRequest('minMonthly must be less than or equal to maxMonthly');
      }

      budgetPreference = await tx.budgetPreference.upsert({
        where: { userId },
        create: {
          userId,
          minMonthly: bud.minMonthly ?? null,
          maxMonthly: bud.maxMonthly ?? null,
          currency: bud.currency || 'INR',
          period: bud.period || 'MONTHLY',
          expenseAssumptions: bud.expenseAssumptions ?? null,
        },
        update: {
          ...(bud.minMonthly !== undefined ? { minMonthly: bud.minMonthly } : {}),
          ...(bud.maxMonthly !== undefined ? { maxMonthly: bud.maxMonthly } : {}),
          ...(bud.currency !== undefined ? { currency: bud.currency } : {}),
          ...(bud.period !== undefined ? { period: bud.period } : {}),
          ...(bud.expenseAssumptions !== undefined ? { expenseAssumptions: bud.expenseAssumptions } : {}),
        },
      });
    } else {
      budgetPreference = await tx.budgetPreference.findUnique({ where: { userId } });
    }

    let profileUpdate;
    if (data.movePreference !== undefined) {
      const move = data.movePreference;
      const existingProfile = tx.userProfile.findUnique
        ? await tx.userProfile.findUnique({
            where: { userId },
            select: { moveWindowStart: true, moveWindowEnd: true },
          })
        : null;
      const nextStart = move.moveWindowStart !== undefined
        ? (move.moveWindowStart ? new Date(move.moveWindowStart) : null)
        : (existingProfile?.moveWindowStart || null);
      const nextEnd = move.moveWindowEnd !== undefined
        ? (move.moveWindowEnd ? new Date(move.moveWindowEnd) : null)
        : (existingProfile?.moveWindowEnd || null);
      if (nextStart && nextEnd && nextEnd < nextStart) {
        throw badRequest('moveWindowEnd must be on or after moveWindowStart');
      }

      profileUpdate = await tx.userProfile.upsert({
        where: { userId },
        create: {
          userId,
          visibility: 'PUBLIC',
          moveWindowStart: move.moveWindowStart ? new Date(move.moveWindowStart) : null,
          moveWindowEnd: move.moveWindowEnd ? new Date(move.moveWindowEnd) : null,
          moveFlexibilityDays: move.moveFlexibilityDays ?? null,
          freshnessUpdatedAt: now,
        },
        update: {
          ...(move.moveWindowStart !== undefined
            ? { moveWindowStart: move.moveWindowStart ? new Date(move.moveWindowStart) : null }
            : {}),
          ...(move.moveWindowEnd !== undefined
            ? { moveWindowEnd: move.moveWindowEnd ? new Date(move.moveWindowEnd) : null }
            : {}),
          ...(move.moveFlexibilityDays !== undefined ? { moveFlexibilityDays: move.moveFlexibilityDays } : {}),
          freshnessUpdatedAt: now,
        },
        select: {
          moveWindowStart: true,
          moveWindowEnd: true,
          moveFlexibilityDays: true,
        },
      });
    } else {
      profileUpdate = await tx.userProfile.upsert({
        where: { userId },
        create: {
          userId,
          visibility: 'PUBLIC',
          freshnessUpdatedAt: now,
        },
        update: {
          freshnessUpdatedAt: now,
        },
        select: {
          moveWindowStart: true,
          moveWindowEnd: true,
          moveFlexibilityDays: true,
        },
      });
    }

    return {
      lifestylePreferences,
      locationPreference,
      budgetPreference: formatBudget(budgetPreference),
      movePreference: formatMovePreference(profileUpdate),
    };
  });

  return result;
}

module.exports = { getMyPreferences, updateMyPreferences };
