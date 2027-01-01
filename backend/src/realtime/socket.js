const { Server } = require('socket.io');
const prisma = require('../lib/prisma');
const logger = require('../lib/logger');
const { hashToken } = require('../lib/tokens');
const { SESSION_COOKIE_NAME } = require('../lib/constants');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SOCKET_MESSAGE_WINDOW_MS = 60 * 1000;
const SOCKET_MESSAGE_LIMIT = Number(process.env.MESSAGE_RATE_LIMIT_MAX || 30);

let ioInstance = null;
const userMessageBuckets = new Map();

function isValidUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

function checkSocketMessageRate(userId) {
  const now = Date.now();
  const bucket = userMessageBuckets.get(userId);
  if (!bucket || now - bucket.windowStart >= SOCKET_MESSAGE_WINDOW_MS) {
    userMessageBuckets.set(userId, { windowStart: now, count: 1 });
    return true;
  }
  if (bucket.count >= SOCKET_MESSAGE_LIMIT) {
    return false;
  }
  bucket.count += 1;
  return true;
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

function roomName(conversationId) {
  return `conversation:${conversationId}`;
}

function userRoomName(userId) {
  return `user:${userId}`;
}

function sessionRoomName(sessionId) {
  return `session:${sessionId}`;
}

function emitToConversation(conversationId, event, payload) {
  if (!ioInstance) return;
  ioInstance.to(roomName(conversationId)).emit(event, payload);
}

function disconnectRoomForUsers(conversationId) {
  if (!ioInstance) return;
  const room = roomName(conversationId);
  ioInstance.to(room).emit('conversation:closed', { conversationId });
  ioInstance.in(room).socketsLeave(room);
}

function disconnectUserSockets(userId) {
  if (!ioInstance || !userId) return;
  ioInstance.in(userRoomName(userId)).disconnectSockets(true);
}

function disconnectSessionSockets(sessionId) {
  if (!ioInstance || !sessionId) return;
  ioInstance.in(sessionRoomName(sessionId)).disconnectSockets(true);
}

function closeSocket() {
  if (!ioInstance) return;
  ioInstance.close();
  ioInstance = null;
}

async function authenticateSocket(socket, next) {
  try {
    const cookies = parseCookies(socket.handshake?.headers?.cookie);
    const token = cookies[SESSION_COOKIE_NAME];
    if (!token) {
      return next(new Error('AUTH_REQUIRED'));
    }

    const session = await prisma.session.findFirst({
      where: {
        tokenHash: hashToken(token),
        status: 'ACTIVE',
      },
      include: {
        user: {
          select: {
            id: true,
            status: true,
            emailVerifiedAt: true,
            profile: { select: { onboardingCompletedAt: true } },
          },
        },
      },
    });

    if (
      !session ||
      session.expiresAt <= new Date() ||
      !session.user ||
      session.user.status === 'DELETED'
    ) {
      return next(new Error('AUTH_REQUIRED'));
    }
    if (session.user.status !== 'ACTIVE' && session.user.status !== 'PAUSED') {
      return next(new Error('ACCOUNT_INACTIVE'));
    }
    if (!session.user.emailVerifiedAt) {
      return next(new Error('EMAIL_NOT_VERIFIED'));
    }
    if (!session.user.profile?.onboardingCompletedAt) {
      return next(new Error('ONBOARDING_REQUIRED'));
    }

    socket.data.userId = session.userId;
    socket.data.sessionId = session.id;
    return next();
  } catch {
    return next(new Error('AUTH_REQUIRED'));
  }
}

function initSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
      credentials: true,
    },
  });

  io.use(authenticateSocket);

  io.on('connection', (socket) => {
    const userId = socket.data.userId;
    const sessionId = socket.data.sessionId;
    socket.join(userRoomName(userId));
    if (sessionId) socket.join(sessionRoomName(sessionId));
    logger.info({ userId, socketId: socket.id }, 'socket_connected');

    socket.on('conversation:join', async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const conversationId = payload?.conversationId;
        if (!isValidUuid(conversationId)) {
          return reply({ ok: false, error: { code: 'VALIDATION_ERROR', message: 'Valid conversationId is required' } });
        }
        const { assertConversationAccess } = require('../modules/messaging/messaging.service');
        await assertConversationAccess(userId, conversationId);
        await socket.join(roomName(conversationId));
        return reply({ ok: true, conversationId });
      } catch (err) {
        return reply({
          ok: false,
          error: {
            code: err.code || 'FORBIDDEN',
            message: err.message || 'Not authorised to join this conversation',
          },
        });
      }
    });

    socket.on('conversation:leave', (payload) => {
      if (isValidUuid(payload?.conversationId)) {
        socket.leave(roomName(payload.conversationId));
      }
    });

    socket.on('message:send', async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        if (!checkSocketMessageRate(userId)) {
          return reply({
            ok: false,
            error: { code: 'RATE_LIMITED', message: 'Too many messages sent, please slow down' },
          });
        }
        const conversationId = payload?.conversationId;
        const body = typeof payload?.body === 'string' ? payload.body.trim() : '';
        if (!isValidUuid(conversationId) || !body || body.length > 2000) {
          return reply({
            ok: false,
            error: { code: 'VALIDATION_ERROR', message: 'Valid conversationId and message body (1-2000 chars) required' },
          });
        }
        const { sendMessage } = require('../modules/messaging/messaging.service');
        const message = await sendMessage(userId, conversationId, { body });
        return reply({ ok: true, message });
      } catch (err) {
        return reply({
          ok: false,
          error: {
            code: err.code || 'FORBIDDEN',
            message: err.message || 'Unable to send message',
          },
        });
      }
    });
  });

  ioInstance = io;
  return io;
}

module.exports = {
  parseCookies,
  roomName,
  isValidUuid,
  checkSocketMessageRate,
  authenticateSocket,
  initSocket,
  closeSocket,
  emitToConversation,
  disconnectRoomForUsers,
  disconnectUserSockets,
  disconnectSessionSockets,
};
