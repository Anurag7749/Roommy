import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const app = require('../src/app');
const prisma = require('../src/lib/prisma');
const { hashToken } = require('../src/lib/tokens');
const { requireAuth } = require('../src/middleware/auth');
const { authenticateSocket } = require('../src/realtime/socket');
const { compareWithPeer } = require('../src/modules/schedules/schedules.service');

describe('Complete Auth & Authorization Audit tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks incomplete onboarding accounts from comparing schedules with peers (403)', async () => {
    vi.spyOn(prisma.session, 'findFirst').mockResolvedValue({
      id: 'sess-inc',
      userId: 'u-inc',
      status: 'ACTIVE',
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: 'u-inc',
        email: 'inc@example.com',
        role: 'USER',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        profile: { onboardingCompletedAt: null, visibility: 'HIDDEN' },
      },
    });

    const res = await request(app)
      .get('/api/v1/schedules/compare/00000000-0000-0000-0000-000000000002')
      .set('Cookie', ['rm_session=tok-inc']);
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/onboarding/i);
  });

  it('rejects comparing schedules against a peer who has not completed onboarding', async () => {
    vi.spyOn(prisma.block, 'findFirst').mockResolvedValue(null);
    vi.spyOn(prisma.user, 'findUnique')
      .mockResolvedValueOnce({ id: 'u-me', schedules: [] })
      .mockResolvedValueOnce({
        id: 'u-peer',
        status: 'ACTIVE',
        profile: {
          displayName: 'Incomplete Peer',
          visibility: 'PUBLIC',
          scheduleVisibility: 'SUMMARY',
          onboardingCompletedAt: null,
        },
        schedules: [],
      });
    vi.spyOn(prisma.connectionRequest, 'findFirst').mockResolvedValue(null);

    await expect(compareWithPeer('u-me', 'u-peer')).rejects.toMatchObject({ status: 404 });
  });

  it('rejects non-ACTIVE/PAUSED accounts in requireAuth and authenticateSocket', async () => {
    vi.spyOn(prisma.session, 'findFirst').mockResolvedValue({
      id: 'sess-susp',
      userId: 'u-susp',
      status: 'ACTIVE',
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: 'u-susp',
        status: 'SUSPENDED',
        emailVerifiedAt: new Date(),
        profile: { onboardingCompletedAt: new Date() },
      },
    });

    const httpErr = await new Promise((resolve) => {
      requireAuth({ cookies: { rm_session: 'tok-susp' } }, {}, resolve);
    });
    expect(httpErr).toMatchObject({ status: 403, reason: 'ACCOUNT_INACTIVE' });

    const sockErr = await new Promise((resolve) => {
      authenticateSocket({ handshake: { headers: { cookie: 'rm_session=tok-susp' } }, data: {} }, resolve);
    });
    expect(sockErr).toBeInstanceOf(Error);
    expect(sockErr.message).toBe('ACCOUNT_INACTIVE');
  });

  it('supports POST /api/v1/auth/sessions/revoke-all (logout all devices) and clears cookie', async () => {
    const unauth = await request(app).post('/api/v1/auth/sessions/revoke-all');
    expect(unauth.status).toBe(401);

    vi.spyOn(prisma.session, 'findFirst').mockResolvedValue({
      id: 'sess-all-1',
      userId: 'u-all',
      tokenHash: hashToken('tok-all'),
      status: 'ACTIVE',
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: 'u-all',
        email: 'all@example.com',
        role: 'USER',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        profile: { onboardingCompletedAt: new Date(), visibility: 'PUBLIC' },
      },
    });
    const sessionUpdateMany = vi.fn().mockResolvedValue({ count: 3 });
    const auditCreate = vi.fn().mockResolvedValue({});
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) =>
      fn({
        session: { updateMany: sessionUpdateMany },
        auditLog: { create: auditCreate },
      }),
    );

    const res = await request(app)
      .post('/api/v1/auth/sessions/revoke-all')
      .set('Cookie', ['rm_session=tok-all']);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ revoked: true, revokedCount: 3 });
    expect(sessionUpdateMany).toHaveBeenCalledWith({
      where: { userId: 'u-all', status: 'ACTIVE' },
      data: { status: 'REVOKED' },
    });
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'ALL_SESSIONS_REVOKED' }),
      }),
    );
    expect((res.headers['set-cookie'] || []).join(';')).toMatch(/rm_session=;/);
  });

  it('rejects revoked sessions on protected endpoints (401)', async () => {
    vi.spyOn(prisma.session, 'findFirst').mockResolvedValue(null);
    const res = await request(app).get('/api/v1/auth/me').set('Cookie', ['rm_session=revoked-token']);
    expect(res.status).toBe(401);
  });

  it('enforces strict ADMIN-only RBAC on audit logs, verification records, and email diagnostics', async () => {
    vi.spyOn(prisma.session, 'findFirst').mockResolvedValue({
      id: 'sess-mod',
      userId: 'u-mod',
      status: 'ACTIVE',
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: 'u-mod',
        role: 'MODERATOR',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        profile: { onboardingCompletedAt: new Date() },
      },
    });

    for (const url of [
      '/api/v1/admin/audit-logs',
      '/api/v1/admin/verification-records',
      '/api/v1/admin/email/diagnostics',
    ]) {
      const res = await request(app).get(url).set('Cookie', ['rm_session=tok-mod']);
      expect(res.status).toBe(403);
    }
  });
});
