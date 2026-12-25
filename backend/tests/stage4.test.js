import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const app = require('../src/app');
const prisma = require('../src/lib/prisma');
const {
  canTransition,
  buildPeerView,
  sendConnectionRequest,
  acceptConnection,
  declineConnection,
  revokeConnection,
  updateContactConsent,
} = require('../src/modules/connections/connections.service');
const {
  assertConversationAccess,
  sendMessage,
} = require('../src/modules/messaging/messaging.service');
const {
  parseCookies,
  authenticateSocket,
} = require('../src/realtime/socket');

describe('Stage 4 route protection (401 without session)', () => {
  it.each([
    ['get', '/api/v1/connections'],
    ['post', '/api/v1/connections'],
    ['post', '/api/v1/connections/00000000-0000-0000-0000-000000000001/accept'],
    ['post', '/api/v1/connections/00000000-0000-0000-0000-000000000001/decline'],
    ['post', '/api/v1/connections/00000000-0000-0000-0000-000000000001/revoke'],
    ['put', '/api/v1/connections/00000000-0000-0000-0000-000000000001/contact-consent'],
    ['get', '/api/v1/conversations'],
    ['get', '/api/v1/conversations/00000000-0000-0000-0000-000000000001/messages'],
    ['post', '/api/v1/conversations/00000000-0000-0000-0000-000000000001/messages'],
  ])('returns AUTH_REQUIRED for %s %s', async (method, path) => {
    const res = await request(app)[method](path);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('AUTH_REQUIRED');
  });
});

describe('Connection state machine & contact consent (PRD-AC-02 / TR-006 / TR-010)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('enforces valid state transitions only', () => {
    expect(canTransition('PENDING', 'ACCEPTED')).toBe(true);
    expect(canTransition('PENDING', 'DECLINED')).toBe(true);
    expect(canTransition('PENDING', 'EXPIRED')).toBe(true);
    expect(canTransition('PENDING', 'REVOKED')).toBe(true);
    expect(canTransition('ACCEPTED', 'REVOKED')).toBe(true);
    expect(canTransition('ACCEPTED', 'DECLINED')).toBe(false);
    expect(canTransition('DECLINED', 'ACCEPTED')).toBe(false);
    expect(canTransition('EXPIRED', 'ACCEPTED')).toBe(false);
    expect(canTransition('REVOKED', 'ACCEPTED')).toBe(false);
  });

  it('never discloses email/phone solely because connection is ACCEPTED', () => {
    const peer = {
      id: 'u-peer',
      email: 'peer@example.com',
      phone: '+919876543210',
      profile: { displayName: 'Peer', occupationType: 'Engineer' },
      locationPreference: { cityId: 'Bengaluru', areaId: 'Indiranagar' },
    };

    const none = buildPeerView(peer, [], 'ACCEPTED', false);
    expect(none.sharedContact).toEqual({ email: null, phone: null });

    const emailOnly = buildPeerView(
      peer,
      [{ fieldType: 'EMAIL', consentStatus: 'GRANTED' }],
      'ACCEPTED',
      false,
    );
    expect(emailOnly.sharedContact).toEqual({ email: 'peer@example.com', phone: null });

    const revoked = buildPeerView(
      peer,
      [
        { fieldType: 'EMAIL', consentStatus: 'REVOKED' },
        { fieldType: 'PHONE', consentStatus: 'GRANTED' },
      ],
      'ACCEPTED',
      false,
    );
    expect(revoked.sharedContact).toEqual({ email: null, phone: '+919876543210' });

    const blocked = buildPeerView(
      peer,
      [
        { fieldType: 'EMAIL', consentStatus: 'GRANTED' },
        { fieldType: 'PHONE', consentStatus: 'GRANTED' },
      ],
      'ACCEPTED',
      true,
    );
    expect(blocked.sharedContact).toEqual({ email: null, phone: null });
  });

  it('rejects self-request, blocked users, and duplicate requests', async () => {
    await expect(sendConnectionRequest('u-1', { recipientId: 'u-1' })).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
    });

    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({ id: 'u-2', status: 'ACTIVE' });
    vi.spyOn(prisma.block, 'findFirst').mockResolvedValue({ id: 'blk-1' });
    await expect(sendConnectionRequest('u-1', { recipientId: 'u-2' })).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });

    vi.spyOn(prisma.block, 'findFirst').mockResolvedValue(null);
    vi.spyOn(prisma.connectionRequest, 'findFirst').mockResolvedValue({ id: 'conn-dup', status: 'PENDING' });
    await expect(sendConnectionRequest('u-1', { recipientId: 'u-2' })).rejects.toMatchObject({
      status: 409,
      code: 'CONFLICT',
    });
  });

  it('creates conversation and both members transactionally on accept', async () => {
    const tx = {
      connectionRequest: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({
            id: 'conn-1',
            senderId: 'u-1',
            recipientId: 'u-2',
            status: 'PENDING',
            expiresAt: new Date(Date.now() + 60_000),
            sender: { id: 'u-1', status: 'ACTIVE' },
            recipient: { id: 'u-2', status: 'ACTIVE' },
          })
          .mockResolvedValueOnce({
            id: 'conn-1',
            senderId: 'u-1',
            recipientId: 'u-2',
            status: 'ACCEPTED',
            createdAt: new Date(),
            expiresAt: new Date(Date.now() + 60_000),
            decidedAt: new Date(),
            sender: { id: 'u-1', email: 'a@x.com', phone: null, status: 'ACTIVE', profile: { displayName: 'A' }, locationPreference: null },
            recipient: { id: 'u-2', email: 'b@x.com', phone: null, status: 'ACTIVE', profile: { displayName: 'B' }, locationPreference: null },
            conversation: { id: 'conv-1', status: 'ACTIVE' },
            contactShares: [],
          }),
        update: vi.fn().mockResolvedValue({}),
      },
      block: { findFirst: vi.fn().mockResolvedValue(null) },
      conversation: { upsert: vi.fn().mockResolvedValue({ id: 'conv-1', status: 'ACTIVE' }) },
      conversationMember: { upsert: vi.fn().mockResolvedValue({}) },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(tx));

    const result = await acceptConnection('u-2', 'conn-1');
    expect(result.status).toBe('ACCEPTED');
    expect(result.conversationId).toBe('conv-1');
    expect(result.peer.sharedContact).toEqual({ email: null, phone: null });
    expect(tx.conversation.upsert).toHaveBeenCalledTimes(1);
    expect(tx.conversationMember.upsert).toHaveBeenCalledTimes(2);
  });

  it('prevents sender from accepting or declining their own request', async () => {
    vi.spyOn(prisma.connectionRequest, 'findUnique').mockResolvedValue({
      id: 'conn-1',
      senderId: 'u-1',
      recipientId: 'u-2',
      status: 'PENDING',
    });

    await expect(declineConnection('u-1', 'conn-1')).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });
  });

  it('revokes conversation membership and contact shares on disconnect', async () => {
    const tx = {
      connectionRequest: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({
            id: 'conn-1',
            senderId: 'u-1',
            recipientId: 'u-2',
            status: 'ACCEPTED',
            conversation: { id: 'conv-1' },
          })
          .mockResolvedValueOnce({
            id: 'conn-1',
            senderId: 'u-1',
            recipientId: 'u-2',
            status: 'REVOKED',
            createdAt: new Date(),
            expiresAt: new Date(),
            decidedAt: new Date(),
            sender: { id: 'u-1', email: 'a@x.com', phone: null, status: 'ACTIVE', profile: { displayName: 'A' }, locationPreference: null },
            recipient: { id: 'u-2', email: 'b@x.com', phone: null, status: 'ACTIVE', profile: { displayName: 'B' }, locationPreference: null },
            conversation: { id: 'conv-1', status: 'CLOSED' },
            contactShares: [],
          }),
        update: vi.fn().mockResolvedValue({}),
      },
      conversation: { update: vi.fn().mockResolvedValue({}) },
      conversationMember: { updateMany: vi.fn().mockResolvedValue({}) },
      contactShare: { updateMany: vi.fn().mockResolvedValue({}) },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(tx));

    const res = await revokeConnection('u-1', 'conn-1');
    expect(res.status).toBe('REVOKED');
    expect(res.conversationId).toBeNull();
    expect(tx.conversation.update).toHaveBeenCalledWith({
      where: { id: 'conv-1' },
      data: { status: 'CLOSED' },
    });
    expect(tx.contactShare.updateMany).toHaveBeenCalledTimes(1);
  });

  it('requires accepted connection to grant contact consent', async () => {
    vi.spyOn(prisma.connectionRequest, 'findUnique').mockResolvedValue({
      id: 'conn-1',
      senderId: 'u-1',
      recipientId: 'u-2',
      status: 'PENDING',
    });

    await expect(
      updateContactConsent('u-1', 'conn-1', { fieldType: 'EMAIL', consentStatus: 'GRANTED' }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'CONFLICT',
    });
  });
});

describe('Messaging authorization & Socket.IO auth (PRD-AC-01 / TR-009 / TR-011)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects non-members, revoked connections, and blocked pairs', async () => {
    vi.spyOn(prisma.conversation, 'findUnique').mockResolvedValue({
      id: 'conv-1',
      status: 'ACTIVE',
      connection: { senderId: 'u-1', recipientId: 'u-2', status: 'ACCEPTED' },
      members: [],
    });
    await expect(assertConversationAccess('u-3', 'conv-1')).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });

    vi.spyOn(prisma.conversation, 'findUnique').mockResolvedValue({
      id: 'conv-1',
      status: 'ACTIVE',
      connection: { senderId: 'u-1', recipientId: 'u-2', status: 'REVOKED' },
      members: [{ userId: 'u-1', leftAt: null }],
    });
    await expect(sendMessage('u-1', 'conv-1', { body: 'hi' })).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });

    vi.spyOn(prisma.conversation, 'findUnique').mockResolvedValue({
      id: 'conv-1',
      status: 'ACTIVE',
      connection: { senderId: 'u-1', recipientId: 'u-2', status: 'ACCEPTED' },
      members: [{ userId: 'u-1', leftAt: null }],
    });
    vi.spyOn(prisma.block, 'findFirst').mockResolvedValue({ id: 'blk-1' });
    await expect(sendMessage('u-1', 'conv-1', { body: 'hi' })).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });
  });

  it('parses session cookies and rejects unauthenticated sockets', async () => {
    expect(parseCookies('foo=bar; rm_session=abc123')).toEqual({
      foo: 'bar',
      rm_session: 'abc123',
    });

    const err = await new Promise((resolve) => {
      authenticateSocket({ handshake: { headers: {} }, data: {} }, resolve);
    });
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe('AUTH_REQUIRED');
  });
});

