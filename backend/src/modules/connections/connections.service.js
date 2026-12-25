const prisma = require('../../lib/prisma');
const { badRequest, forbidden, notFound, conflict } = require('../../lib/errors');
const { disconnectRoomForUsers } = require('../../realtime/socket');

const CONNECTION_TTL_DAYS = Number(process.env.CONNECTION_TTL_DAYS || 14);

const REVOCATION_NOTICE =
  'Revoking consent stops future display of this contact field where technically possible, but cannot retract information already seen or copied.';

const ALLOWED_TRANSITIONS = Object.freeze({
  PENDING: ['ACCEPTED', 'DECLINED', 'EXPIRED', 'REVOKED'],
  ACCEPTED: ['REVOKED'],
  DECLINED: [],
  EXPIRED: [],
  REVOKED: [],
});

function canTransition(fromStatus, toStatus) {
  const allowed = ALLOWED_TRANSITIONS[fromStatus] || [];
  return allowed.includes(toStatus);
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

function buildPeerView(peer, peerShares, connectionStatus, blocked) {
  const emailGranted =
    connectionStatus === 'ACCEPTED' &&
    !blocked &&
    peerShares.some((s) => s.fieldType === 'EMAIL' && s.consentStatus === 'GRANTED');
  const phoneGranted =
    connectionStatus === 'ACCEPTED' &&
    !blocked &&
    peerShares.some((s) => s.fieldType === 'PHONE' && s.consentStatus === 'GRANTED');

  return {
    userId: peer.id,
    displayName: peer.profile?.displayName || null,
    occupationType: peer.profile?.occupationType || null,
    location: peer.locationPreference
      ? {
          cityId: peer.locationPreference.cityId,
          areaId: peer.locationPreference.areaId,
        }
      : null,
    sharedContact: {
      email: emailGranted ? peer.email : null,
      phone: phoneGranted ? peer.phone : null,
    },
  };
}

function formatConnectionForUser(conn, currentUserId, blockedSet) {
  const isSender = conn.senderId === currentUserId;
  const peer = isSender ? conn.recipient : conn.sender;
  const shares = conn.contactShares || [];
  const peerShares = shares.filter((s) => s.ownerId === peer.id);
  const myShares = shares.filter((s) => s.ownerId === currentUserId);
  const blocked = blockedSet.has(peer.id);

  return {
    id: conn.id,
    direction: isSender ? 'OUTGOING' : 'INCOMING',
    status: conn.status,
    createdAt: conn.createdAt,
    expiresAt: conn.expiresAt,
    decidedAt: conn.decidedAt,
    conversationId: conn.status === 'ACCEPTED' && !blocked && conn.conversation ? conn.conversation.id : null,
    peer: buildPeerView(peer, peerShares, conn.status, blocked),
    myContactConsent: {
      EMAIL: myShares.find((s) => s.fieldType === 'EMAIL')?.consentStatus || 'REVOKED',
      PHONE: myShares.find((s) => s.fieldType === 'PHONE')?.consentStatus || 'REVOKED',
    },
    revocationNotice: REVOCATION_NOTICE,
  };
}

const CONNECTION_INCLUDE = {
  sender: {
    select: {
      id: true,
      email: true,
      phone: true,
      status: true,
      profile: { select: { displayName: true, occupationType: true } },
      locationPreference: { select: { cityId: true, areaId: true } },
    },
  },
  recipient: {
    select: {
      id: true,
      email: true,
      phone: true,
      status: true,
      profile: { select: { displayName: true, occupationType: true } },
      locationPreference: { select: { cityId: true, areaId: true } },
    },
  },
  conversation: { select: { id: true, status: true } },
  contactShares: true,
};

async function listMyConnections(userId) {
  const [connections, blocks] = await Promise.all([
    prisma.connectionRequest.findMany({
      where: {
        OR: [{ senderId: userId }, { recipientId: userId }],
      },
      include: CONNECTION_INCLUDE,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.block.findMany({
      where: {
        OR: [{ blockerId: userId }, { blockedId: userId }],
      },
    }),
  ]);

  const blockedSet = new Set();
  for (const b of blocks) {
    blockedSet.add(b.blockerId === userId ? b.blockedId : b.blockerId);
  }

  return connections.map((c) => formatConnectionForUser(c, userId, blockedSet));
}

async function sendConnectionRequest(senderId, { recipientId }, idempotencyKey = null) {
  if (senderId === recipientId) {
    throw badRequest('You cannot send a connection request to yourself');
  }

  if (idempotencyKey) {
    const existingByKey = await prisma.connectionRequest.findUnique({
      where: { idempotencyKey },
      include: CONNECTION_INCLUDE,
    });
    if (existingByKey) {
      if (existingByKey.senderId !== senderId) {
        throw conflict('Idempotency key already used');
      }
      return formatConnectionForUser(existingByKey, senderId, new Set());
    }
  }

  const recipient = await prisma.user.findUnique({
    where: { id: recipientId },
    select: { id: true, status: true },
  });
  if (!recipient || recipient.status !== 'ACTIVE') {
    throw notFound('Recipient not found');
  }

  const blocked = await hasBlockBetween(senderId, recipientId);
  if (blocked) {
    throw forbidden('Connection request cannot be sent');
  }

  const duplicate = await prisma.connectionRequest.findFirst({
    where: {
      OR: [
        { senderId, recipientId },
        { senderId: recipientId, recipientId: senderId },
      ],
      status: { in: ['PENDING', 'ACCEPTED'] },
    },
  });
  if (duplicate) {
    throw conflict('An active or pending connection already exists');
  }

  const expiresAt = new Date(Date.now() + CONNECTION_TTL_DAYS * 24 * 60 * 60 * 1000);
  const created = await prisma.connectionRequest.create({
    data: {
      senderId,
      recipientId,
      status: 'PENDING',
      idempotencyKey: idempotencyKey || null,
      expiresAt,
    },
    include: CONNECTION_INCLUDE,
  });

  return formatConnectionForUser(created, senderId, new Set());
}

async function acceptConnection(userId, connectionId) {
  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const conn = await tx.connectionRequest.findUnique({
      where: { id: connectionId },
      include: {
        sender: { select: { id: true, status: true } },
        recipient: { select: { id: true, status: true } },
      },
    });
    if (!conn) {
      throw notFound('Connection request not found');
    }
    if (conn.recipientId !== userId) {
      throw forbidden('Only the recipient can accept a connection request');
    }
    if (!canTransition(conn.status, 'ACCEPTED')) {
      throw conflict(`Cannot accept connection in ${conn.status} state`);
    }
    if (conn.expiresAt <= now) {
      await tx.connectionRequest.update({
        where: { id: connectionId },
        data: { status: 'EXPIRED', decidedAt: now },
      });
      throw conflict('Connection request has expired');
    }
    if (!conn.sender || conn.sender.status === 'DELETED' || !conn.recipient || conn.recipient.status === 'DELETED') {
      throw conflict('Account is no longer available');
    }
    if (await hasBlockBetween(conn.senderId, conn.recipientId, tx)) {
      throw forbidden('Connection cannot be accepted due to a block');
    }

    await tx.connectionRequest.update({
      where: { id: connectionId },
      data: { status: 'ACCEPTED', decidedAt: now },
    });

    const conversation = await tx.conversation.upsert({
      where: { connectionId },
      create: { connectionId, status: 'ACTIVE' },
      update: { status: 'ACTIVE' },
    });

    await tx.conversationMember.upsert({
      where: { conversationId_userId: { conversationId: conversation.id, userId: conn.senderId } },
      create: { conversationId: conversation.id, userId: conn.senderId, joinedAt: now, leftAt: null },
      update: { leftAt: null },
    });

    await tx.conversationMember.upsert({
      where: { conversationId_userId: { conversationId: conversation.id, userId: conn.recipientId } },
      create: { conversationId: conversation.id, userId: conn.recipientId, joinedAt: now, leftAt: null },
      update: { leftAt: null },
    });

    return tx.connectionRequest.findUnique({
      where: { id: connectionId },
      include: CONNECTION_INCLUDE,
    });
  });

  return formatConnectionForUser(updated, userId, new Set());
}

async function declineConnection(userId, connectionId) {
  const now = new Date();
  const conn = await prisma.connectionRequest.findUnique({ where: { id: connectionId } });
  if (!conn) {
    throw notFound('Connection request not found');
  }
  if (conn.recipientId !== userId) {
    throw forbidden('Only the recipient can decline a connection request');
  }
  if (!canTransition(conn.status, 'DECLINED')) {
    throw conflict(`Cannot decline connection in ${conn.status} state`);
  }

  const updated = await prisma.connectionRequest.update({
    where: { id: connectionId },
    data: { status: 'DECLINED', decidedAt: now },
    include: CONNECTION_INCLUDE,
  });

  return formatConnectionForUser(updated, userId, new Set());
}

async function revokeConnection(userId, connectionId) {
  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const conn = await tx.connectionRequest.findUnique({
      where: { id: connectionId },
      include: { conversation: true },
    });
    if (!conn) {
      throw notFound('Connection not found');
    }

    const isParticipant = conn.senderId === userId || conn.recipientId === userId;
    if (!isParticipant) {
      throw forbidden('You are not a party to this connection');
    }
    if (conn.status === 'PENDING' && conn.senderId !== userId) {
      throw forbidden('Only the sender can revoke a pending request');
    }
    if (!canTransition(conn.status, 'REVOKED')) {
      throw conflict(`Cannot revoke connection in ${conn.status} state`);
    }

    await tx.connectionRequest.update({
      where: { id: connectionId },
      data: { status: 'REVOKED', decidedAt: now },
    });

    if (conn.conversation) {
      await tx.conversation.update({
        where: { id: conn.conversation.id },
        data: { status: 'CLOSED' },
      });
      await tx.conversationMember.updateMany({
        where: { conversationId: conn.conversation.id, leftAt: null },
        data: { leftAt: now },
      });
    }

    await tx.contactShare.updateMany({
      where: { connectionId, consentStatus: 'GRANTED' },
      data: { consentStatus: 'REVOKED', revokedAt: now },
    });

    const refreshed = await tx.connectionRequest.findUnique({
      where: { id: connectionId },
      include: CONNECTION_INCLUDE,
    });

    return { refreshed, conversationId: conn.conversation?.id || null };
  });

  if (result.conversationId) {
    disconnectRoomForUsers(result.conversationId);
  }

  return formatConnectionForUser(result.refreshed, userId, new Set());
}

async function updateContactConsent(userId, connectionId, { fieldType, consentStatus }) {
  const now = new Date();
  const conn = await prisma.connectionRequest.findUnique({ where: { id: connectionId } });
  if (!conn) {
    throw notFound('Connection not found');
  }
  if (conn.senderId !== userId && conn.recipientId !== userId) {
    throw forbidden('You are not a party to this connection');
  }
  if (conn.status !== 'ACCEPTED') {
    throw conflict('Contact sharing consent requires an accepted connection');
  }
  if (await hasBlockBetween(conn.senderId, conn.recipientId)) {
    throw forbidden('Contact sharing is unavailable due to a block');
  }

  const record = await prisma.contactShare.upsert({
    where: {
      connectionId_ownerId_fieldType: {
        connectionId,
        ownerId: userId,
        fieldType,
      },
    },
    create: {
      connectionId,
      ownerId: userId,
      fieldType,
      consentStatus,
      consentedAt: consentStatus === 'GRANTED' ? now : null,
      revokedAt: consentStatus === 'REVOKED' ? now : null,
    },
    update: {
      consentStatus,
      ...(consentStatus === 'GRANTED' ? { consentedAt: now, revokedAt: null } : { revokedAt: now }),
    },
  });

  return {
    contactShare: record,
    revocationNotice: REVOCATION_NOTICE,
  };
}

module.exports = {
  ALLOWED_TRANSITIONS,
  REVOCATION_NOTICE,
  canTransition,
  hasBlockBetween,
  buildPeerView,
  listMyConnections,
  sendConnectionRequest,
  acceptConnection,
  declineConnection,
  revokeConnection,
  updateContactConsent,
};

