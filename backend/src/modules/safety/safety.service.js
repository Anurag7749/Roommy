const prisma = require('../../lib/prisma');
const { badRequest, notFound } = require('../../lib/errors');
const { recordAudit } = require('../../lib/audit');
const { disconnectRoomForUsers } = require('../../realtime/socket');

async function listMyBlocks(userId) {
  const blocks = await prisma.block.findMany({
    where: { blockerId: userId },
    include: {
      blocked: {
        select: {
          id: true,
          profile: { select: { displayName: true } },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  return blocks.map((b) => ({
    id: b.id,
    blockedId: b.blockedId,
    displayName: b.blocked?.profile?.displayName || 'Unnamed user',
    createdAt: b.createdAt,
  }));
}

async function blockUser(blockerId, { blockedId }) {
  if (blockerId === blockedId) {
    throw badRequest('You cannot block yourself');
  }

  const target = await prisma.user.findUnique({
    where: { id: blockedId },
    select: { id: true, status: true },
  });
  if (!target) {
    throw notFound('User not found');
  }

  const now = new Date();
  const { block, closedConversationIds } = await prisma.$transaction(async (tx) => {
    const createdBlock = await tx.block.upsert({
      where: { blockerId_blockedId: { blockerId, blockedId } },
      create: { blockerId, blockedId },
      update: {},
    });

    const connections = await tx.connectionRequest.findMany({
      where: {
        OR: [
          { senderId: blockerId, recipientId: blockedId },
          { senderId: blockedId, recipientId: blockerId },
        ],
        status: { in: ['PENDING', 'ACCEPTED'] },
      },
      include: { conversation: { select: { id: true } } },
    });

    const convIds = [];
    for (const conn of connections) {
      await tx.connectionRequest.update({
        where: { id: conn.id },
        data: { status: 'REVOKED', decidedAt: now },
      });
      await tx.contactShare.updateMany({
        where: { connectionId: conn.id, consentStatus: 'GRANTED' },
        data: { consentStatus: 'REVOKED', revokedAt: now },
      });
      if (conn.conversation) {
        convIds.push(conn.conversation.id);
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

    await recordAudit(
      {
        actorId: blockerId,
        action: 'USER_BLOCKED',
        resourceType: 'USER',
        resourceId: blockedId,
        outcome: 'SUCCESS',
      },
      tx,
    );

    return { block: createdBlock, closedConversationIds: convIds };
  });

  for (const convId of closedConversationIds) {
    disconnectRoomForUsers(convId);
  }

  return { block };
}

async function unblockUser(blockerId, blockedId) {
  const existing = await prisma.block.findUnique({
    where: { blockerId_blockedId: { blockerId, blockedId } },
  });
  if (!existing) {
    throw notFound('Block record not found');
  }

  await prisma.block.delete({
    where: { blockerId_blockedId: { blockerId, blockedId } },
  });

  await recordAudit({
    actorId: blockerId,
    action: 'USER_UNBLOCKED',
    resourceType: 'USER',
    resourceId: blockedId,
    outcome: 'SUCCESS',
  });

  return { unblocked: true };
}

async function submitReport(reporterId, { targetType, targetId, category, details }) {
  if (targetType === 'USER' && targetId === reporterId) {
    throw badRequest('You cannot report yourself');
  }

  const report = await prisma.report.create({
    data: {
      reporterId,
      targetType,
      targetId,
      category,
      details: details ?? null,
      status: 'OPEN',
    },
  });

  await recordAudit({
    actorId: reporterId,
    action: 'REPORT_SUBMITTED',
    resourceType: targetType,
    resourceId: targetId,
    outcome: 'SUCCESS',
    metadata: { reportId: report.id, category },
  });

  return { report };
}

async function listMyReports(reporterId) {
  return prisma.report.findMany({
    where: { reporterId },
    select: {
      id: true,
      targetType: true,
      targetId: true,
      category: true,
      status: true,
      createdAt: true,
      resolvedAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });
}

module.exports = {
  listMyBlocks,
  blockUser,
  unblockUser,
  submitReport,
  listMyReports,
};

