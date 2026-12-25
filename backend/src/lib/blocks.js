const prisma = require('./prisma');

async function getBlockedUserIds(currentUserId, tx = prisma) {
  const blocks = await tx.block.findMany({
    where: {
      OR: [{ blockerId: currentUserId }, { blockedId: currentUserId }],
    },
    select: {
      blockerId: true,
      blockedId: true,
    },
  });
  const blocked = new Set();
  for (const block of blocks) {
    if (block.blockerId === currentUserId) blocked.add(block.blockedId);
    if (block.blockedId === currentUserId) blocked.add(block.blockerId);
  }
  return blocked;
}

async function hasBlockBetween(userA, userB, tx = prisma) {
  const block = await tx.block.findFirst({
    where: {
      OR: [
        { blockerId: userA, blockedId: userB },
        { blockerId: userB, blockedId: userA },
      ],
    },
  });
  return Boolean(block);
}

async function hasBlockWithAny(userId, otherUserIds, tx = prisma) {
  if (!Array.isArray(otherUserIds) || otherUserIds.length === 0) return false;
  const block = await tx.block.findFirst({
    where: {
      OR: [
        { blockerId: userId, blockedId: { in: otherUserIds } },
        { blockerId: { in: otherUserIds }, blockedId: userId },
      ],
    },
    select: { id: true },
  });
  return Boolean(block);
}

module.exports = {
  getBlockedUserIds,
  hasBlockBetween,
  hasBlockWithAny,
};
