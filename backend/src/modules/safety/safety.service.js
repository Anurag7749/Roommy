const prisma = require('../../lib/prisma');
const { badRequest, forbidden, notFound } = require('../../lib/errors');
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
  if (!target || target.status === 'DELETED') {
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

    // Revoke pending group invitations between the two users
    if (tx.groupMember?.findMany) {
      const sharedGroups = await tx.groupMember.findMany({
        where: { userId: blockerId, status: 'ACTIVE' },
        select: { groupId: true },
      });
      const groupIds = sharedGroups.map((g) => g.groupId);
      if (groupIds.length > 0 && tx.groupMember.updateMany) {
        await tx.groupMember.updateMany({
          where: {
            groupId: { in: groupIds },
            userId: blockedId,
            status: 'INVITED',
          },
          data: { status: 'DECLINED', leftAt: now },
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

async function verifyReportTarget(reporterId, targetType, targetId) {
  if (targetType === 'USER') {
    const user = await prisma.user.findUnique({ where: { id: targetId }, select: { id: true, status: true } });
    if (!user || user.status === 'DELETED') {
      throw notFound('Reported user not found');
    }
    return;
  }

  if (targetType === 'GROUP') {
    const group = await prisma.group.findUnique({ where: { id: targetId }, select: { id: true } });
    if (!group) {
      throw notFound('Reported group not found');
    }
    return;
  }

  if (targetType === 'MESSAGE') {
    const msg = await prisma.message.findUnique({
      where: { id: targetId },
      include: {
        conversation: {
          include: {
            members: { where: { userId: reporterId }, select: { userId: true } },
          },
        },
      },
    });
    if (!msg) {
      throw notFound('Reported message not found');
    }
    if (!msg.conversation?.members || msg.conversation.members.length === 0) {
      throw forbidden('You cannot report a message from a conversation you do not belong to');
    }
  }
}

async function submitReport(reporterId, { targetType, targetId, category, details }) {
  if (targetType === 'USER' && targetId === reporterId) {
    throw badRequest('You cannot report yourself');
  }

  await verifyReportTarget(reporterId, targetType, targetId);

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
