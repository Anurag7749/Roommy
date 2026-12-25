const { Server } = require('socket.io');
const prisma = require('../lib/prisma');
const logger = require('../lib/logger');
const { hashToken } = require('../lib/tokens');
const { SESSION_COOKIE_NAME } = require('../middleware/auth');

let ioInstance = null;

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

function roomName(conversationId) {
  return `conversation:${conversationId}`;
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
        user: { select: { id: true, status: true } },
      },
    });

    if (!session || session.expiresAt <= new Date() || !session.user || session.user.status === 'DELETED') {
      return next(new Error('AUTH_REQUIRED'));
    }

    socket.data.userId = session.userId;
    return next();
  } catch (err) {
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
    logger.info({ userId, socketId: socket.id }, 'socket_connected');

    socket.on('conversation:join', async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const conversationId = payload?.conversationId;
        if (typeof conversationId !== 'string') {
          return reply({ ok: false, error: { code: 'VALIDATION_ERROR', message: 'conversationId is required' } });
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
      if (typeof payload?.conversationId === 'string') {
        socket.leave(roomName(payload.conversationId));
      }
    });

    socket.on('message:send', async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const conversationId = payload?.conversationId;
        const body = typeof payload?.body === 'string' ? payload.body.trim() : '';
        if (!conversationId || !body || body.length > 2000) {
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
  authenticateSocket,
  initSocket,
  emitToConversation,
  disconnectRoomForUsers,
};

