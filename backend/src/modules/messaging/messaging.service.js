const prisma = require('../../lib/prisma');
const { forbidden, notFound } = require('../../lib/errors');
const { getBlockedUserIds, hasBlockBetween } = require('../../lib/blocks');
const { emitToConversation } = require('../../realtime/socket');

function serializeMessage(message) {
  return {
    id: message.id,
    conversationId: message.conversationId,
    senderId: message.senderId,
    body: message.moderationStatus === 'REMOVED' ? '[Message removed by moderation]' : message.body,
    moderationStatus: message.moderationStatus,
    createdAt: message.createdAt,
  };
}

/**
 * Exact TRD §8 authorization chain:
 * authenticate (caller) → load conversation → verify active membership →
 * verify connection ACTIVE/ACCEPTED and no block.
 */
async function assertConversationAccess(userId, conversationId) {
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      connection: true,
      members: {
        where: { userId },
      },
    },
  });

  if (!conversation) {
    throw notFound('Conversation not found');
  }

  const membership = conversation.members[0];
  if (!membership || membership.leftAt !== null) {
    throw forbidden('You are not an active member of this conversation');
  }

  if (conversation.status !== 'ACTIVE') {
    throw forbidden('Conversation is no longer active');
  }

  const conn = conversation.connection;
  if (!conn || conn.status !== 'ACCEPTED') {
    throw forbidden('Messaging requires an accepted mutual connection');
  }

  if (await hasBlockBetween(conn.senderId, conn.recipientId)) {
    throw forbidden('Messaging is unavailable due to a block');
  }

  return conversation;
}

async function listMyConversations(userId) {
  const [memberships, blockedSet] = await Promise.all([
    prisma.conversationMember.findMany({
      where: {
        userId,
        leftAt: null,
        conversation: {
          status: 'ACTIVE',
          connection: {
            status: 'ACCEPTED',
          },
        },
      },
      include: {
        conversation: {
          include: {
            connection: {
              include: {
                sender: {
                  select: {
                    id: true,
                    profile: { select: { displayName: true, occupationType: true } },
                  },
                },
                recipient: {
                  select: {
                    id: true,
                    profile: { select: { displayName: true, occupationType: true } },
                  },
                },
              },
            },
            messages: {
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
          },
        },
      },
      orderBy: { joinedAt: 'desc' },
    }),
    getBlockedUserIds(userId),
  ]);

  const visibleMemberships = memberships.filter((m) => {
    const conn = m.conversation.connection;
    const peer = conn.senderId === userId ? conn.recipient : conn.sender;
    return !blockedSet.has(peer.id);
  });

  const unreadCounts = await Promise.all(
    visibleMemberships.map(async (m) => {
      if (!prisma.message?.count) return 0;
      const since = m.lastReadAt || m.joinedAt;
      return prisma.message.count({
        where: {
          conversationId: m.conversationId,
          senderId: { not: userId },
          createdAt: { gt: since },
        },
      });
    }),
  );

  const result = [];
  for (let i = 0; i < visibleMemberships.length; i += 1) {
    const m = visibleMemberships[i];
    const conn = m.conversation.connection;
    const peer = conn.senderId === userId ? conn.recipient : conn.sender;

    const lastMessage = m.conversation.messages[0] ? serializeMessage(m.conversation.messages[0]) : null;
    result.push({
      id: m.conversation.id,
      connectionId: conn.id,
      status: m.conversation.status,
      createdAt: m.conversation.createdAt,
      lastMessageAt: m.conversation.lastMessageAt || lastMessage?.createdAt || m.conversation.createdAt,
      unreadCount: unreadCounts[i] || 0,
      peer: {
        userId: peer.id,
        displayName: peer.profile?.displayName || 'Unnamed user',
        occupationType: peer.profile?.occupationType || null,
      },
      lastMessage,
    });
  }

  result.sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime());
  return result;
}

async function listMessages(userId, conversationId, { page = 1, limit = 50 }) {
  await assertConversationAccess(userId, conversationId);

  const skip = (page - 1) * limit;
  // Fetch newest-first page so page=1 always contains the latest messages,
  // then reverse for chronological rendering in the chat window.
  const [messages, total] = await Promise.all([
    prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.message.count({ where: { conversationId } }),
  ]);

  return {
    items: [...messages].reverse().map(serializeMessage),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function sendMessage(userId, conversationId, { body }) {
  await assertConversationAccess(userId, conversationId);

  const now = new Date();
  const created = await prisma.$transaction(async (tx) => {
    const msg = await tx.message.create({
      data: {
        conversationId,
        senderId: userId,
        body,
        moderationStatus: 'VISIBLE',
      },
    });
    if (tx.conversation?.update) {
      await tx.conversation
        .update({
          where: { id: conversationId },
          data: { lastMessageAt: now },
        })
        .catch(() => undefined);
    }
    return msg;
  });

  const serialized = serializeMessage(created);
  emitToConversation(conversationId, 'message:new', serialized);
  return serialized;
}

async function markConversationRead(userId, conversationId) {
  await assertConversationAccess(userId, conversationId);
  const now = new Date();
  await prisma.conversationMember.update({
    where: { conversationId_userId: { conversationId, userId } },
    data: { lastReadAt: now },
  });
  return { readAt: now.toISOString() };
}

module.exports = {
  serializeMessage,
  assertConversationAccess,
  listMyConversations,
  listMessages,
  sendMessage,
  markConversationRead,
};
