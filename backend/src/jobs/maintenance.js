const prisma = require('../lib/prisma');
const logger = require('../lib/logger');
const { STALE_DAYS } = require('../modules/matching/scoring');

async function expirePendingConnections(now = new Date()) {
  const result = await prisma.connectionRequest.updateMany({
    where: {
      status: 'PENDING',
      expiresAt: { lte: now },
    },
    data: {
      status: 'EXPIRED',
      decidedAt: now,
    },
  });
  return result.count;
}

async function expireStalePasswordResets(now = new Date()) {
  const result = await prisma.passwordReset.updateMany({
    where: {
      status: 'PENDING',
      expiresAt: { lte: now },
    },
    data: {
      status: 'EXPIRED',
    },
  });
  return result.count;
}

async function expireOldSessions(now = new Date()) {
  const result = await prisma.session.updateMany({
    where: {
      status: 'ACTIVE',
      expiresAt: { lte: now },
    },
    data: {
      status: 'EXPIRED',
    },
  });
  return result.count;
}

async function countStaleProfiles(now = new Date()) {
  const cutoff = new Date(now.getTime() - STALE_DAYS * 24 * 60 * 60 * 1000);
  return prisma.userProfile.count({
    where: {
      visibility: 'PUBLIC',
      freshnessUpdatedAt: { lt: cutoff },
      user: { status: 'ACTIVE' },
    },
  });
}

async function runMaintenanceCycle(now = new Date()) {
  const [expiredConnections, expiredResets, expiredSessions, staleProfiles] = await Promise.all([
    expirePendingConnections(now),
    expireStalePasswordResets(now),
    expireOldSessions(now),
    countStaleProfiles(now),
  ]);

  const summary = {
    expiredConnections,
    expiredResets,
    expiredSessions,
    staleProfiles,
    ranAt: now.toISOString(),
  };

  logger.info(summary, 'maintenance_cycle_completed');
  return summary;
}

if (require.main === module) {
  runMaintenanceCycle()
    .then(() => prisma.$disconnect())
    .catch(async (err) => {
      logger.error({ err: { message: err?.message } }, 'maintenance_cycle_failed');
      await prisma.$disconnect();
      process.exit(1);
    });
}

module.exports = {
  expirePendingConnections,
  expireStalePasswordResets,
  expireOldSessions,
  countStaleProfiles,
  runMaintenanceCycle,
};

