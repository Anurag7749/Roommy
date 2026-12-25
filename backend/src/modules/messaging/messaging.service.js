const prisma = require('../../lib/prisma');
const { forbidden, notFound } = require('../../lib/errors');
const { hasBlockBetween } = require('../connections/connections.service');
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
  const memberships = await prisma.conversationMember.findMany({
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
  });

  const blocks = await prisma.block.findMany({
    where: {
      OR: [{ blockerId: userId }, { blockedId: userId }],
    },
  });
  const blockedSet = new Set();
  for (const b of blocks) {
    blockedSet.add(b.blockerId === userId ? b.blockedId : b.blockerId);
  }

  const result = [];
  for (const m of memberships) {
    const conn = m.conversation.connection;
    const peer = conn.senderId === userId ? conn.recipient : conn.sender;
    if (blockedSet.has(peer.id)) continue;

    const lastMessage = m.conversation.messages[0] ? serializeMessage(m.conversation.messages[0]) : null;
    result.push({
      id: m.conversation.id,
      connectionId: conn.id,
      status: m.conversation.status,
      createdAt: m.conversation.createdAt,
      peer: {
        userId: peer.id,
        displayName: peer.profile?.displayName || 'Unnamed user',
        occupationType: peer.profile?.occupationType || null,
      },
      lastMessage,
    });
  }

  return result;
}

async function listMessages(userId, conversationId, { page = 1, limit = 50 }) {
  await assertConversationAccess(userId, conversationId);

  const skip = (page - 1) * limit;
  const [messages, total] = await Promise.all([
    prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' },
      skip,
      take: limit,
    }),
    prisma.message.count({ where: { conversationId } }),
  ]);

  return {
    items: messages.map(serializeMessage),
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

  const created = await prisma.message.create({
    data: {
      conversationId,
      senderId: userId,
      body,
      moderationStatus: 'VISIBLE',
    },
  });

  const serialized = serializeMessage(created);
  emitToConversation(conversationId, 'message:new', serialized);
  return serialized;
}

module.exports = {
  serializeMessage,
  assertConversationAccess,
  listMyConversations,
  listMessages,
  sendMessage,
};

