import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const app = require('../src/app');
const prisma = require('../src/lib/prisma');
const {
  listActiveSessions,
  revokeSessionById,
  getVerificationStatus,
} = require('../src/modules/auth/auth.service');
const { csrfOriginGuard } = require('../src/middleware/csrf');
const { compareWithPeer } = require('../src/modules/schedules/schedules.service');
const { sendConnectionRequest } = require('../src/modules/connections/connections.service');
const { sendMessage } = require('../src/modules/messaging/messaging.service');

describe('Stage 9 Security & Trust Centre verification', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('requires authentication on all session, password, and verification endpoints', async () => {
    const endpoints = [
      ['get', '/api/v1/auth/sessions'],
      ['delete', '/api/v1/auth/sessions/00000000-0000-0000-0000-000000000001'],
      ['post', '/api/v1/auth/sessions/revoke-others'],
      ['post', '/api/v1/auth/change-password'],
      ['get', '/api/v1/auth/verification'],
    ];
    for (const [method, url] of endpoints) {
      const res = await request(app)[method](url);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('AUTH_REQUIRED');
    }
  });

  it('blocks cross-origin state-changing CSRF requests and allows trusted origin', async () => {
    let blockedErr = null;
    csrfOriginGuard(
      { method: 'POST', get: (h) => (h.toLowerCase() === 'origin' ? 'https://evil.example' : undefined) },
      {},
      (err) => { blockedErr = err; },
    );
    expect(blockedErr).toMatchObject({ status: 403, code: 'FORBIDDEN' });

    let allowedErr = undefined;
    csrfOriginGuard(
      { method: 'POST', get: (h) => (h.toLowerCase() === 'origin' ? 'http://localhost:5173' : undefined) },
      {},
      (err) => { allowedErr = err; },
    );
    expect(allowedErr).toBeUndefined();

    // GET requests and non-browser clients (no Origin) are permitted
    let getErr = undefined;
    csrfOriginGuard(
      { method: 'GET', get: () => 'https://evil.example' },
      {},
      (err) => { getErr = err; },
    );
    expect(getErr).toBeUndefined();
  });

  it('never exposes tokenHash or providerRef in session & verification responses', async () => {
    vi.spyOn(prisma.session, 'findMany').mockResolvedValue([
      {
        id: 'sess-1',
        createdAt: new Date('2027-01-01T00:00:00.000Z'),
        lastSeenAt: new Date('2027-01-01T00:00:00.000Z'),
        expiresAt: new Date('2027-02-01T00:00:00.000Z'),
      },
    ]);
    const sessions = await listActiveSessions('u-1', 'sess-1');
    expect(sessions[0].isCurrent).toBe(true);
    expect(JSON.stringify(sessions)).not.toContain('tokenHash');

    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      emailVerifiedAt: null,
      phoneVerifiedAt: null,
    });
    vi.spyOn(prisma.verificationRecord, 'findMany').mockResolvedValue([
      { id: 'v-1', type: 'EMAIL', status: 'PENDING', checkedAt: new Date(), expiresAt: null },
    ]);
    const verification = await getVerificationStatus('u-1');
    expect(JSON.stringify(verification)).not.toContain('providerRef');
  });

  it('prevents revoking another user session (BOLA)', async () => {
    vi.spyOn(prisma.session, 'findFirst').mockResolvedValue(null);
    await expect(revokeSessionById('u-attacker', 'sess-victim')).rejects.toMatchObject({
      status: 404,
      code: 'RESOURCE_NOT_FOUND',
    });
  });

  it('enforces block restrictions across connections, messaging, and schedule comparison', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({ id: 'u-2', status: 'ACTIVE' });
    vi.spyOn(prisma.block, 'findFirst').mockResolvedValue({ id: 'blk-1' });

    await expect(sendConnectionRequest('u-1', { recipientId: 'u-2' })).rejects.toMatchObject({ status: 403 });
    await expect(compareWithPeer('u-1', 'u-2')).rejects.toMatchObject({ status: 404 });

    vi.spyOn(prisma.conversation, 'findUnique').mockResolvedValue({
      id: 'conv-1',
      status: 'ACTIVE',
      connection: { senderId: 'u-1', recipientId: 'u-2', status: 'ACCEPTED' },
      members: [{ userId: 'u-1', leftAt: null }],
    });
    await expect(sendMessage('u-1', 'conv-1', { body: 'blocked test' })).rejects.toMatchObject({ status: 403 });
  });

  it('rejects malformed UUIDs / SQL-injection-like payloads via Zod validation', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: "' OR 1=1 --", password: 'password123' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('sets CSP and security headers via Helmet', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});
