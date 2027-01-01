import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const app = require('../src/app');
const prisma = require('../src/lib/prisma');
const { runMaintenanceCycle } = require('../src/jobs/maintenance');
const { sendEmailNotification, sendSmsNotification } = require('../src/lib/notifications');

describe('Stage 6 pilot readiness checks', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('GET /api/v1/health/ready returns 200 when DB responds and 503 safely when unavailable', async () => {
    vi.spyOn(prisma, '$queryRaw').mockResolvedValueOnce([{ '?column?': 1 }]);
    const okRes = await request(app).get('/api/v1/health/ready');
    expect(okRes.status).toBe(200);
    expect(okRes.body).toEqual({ status: 'ready', database: 'ok' });

    vi.spyOn(prisma, '$queryRaw').mockRejectedValueOnce(new Error('postgres://secret:pass@db'));
    const failRes = await request(app).get('/api/v1/health/ready');
    expect(failRes.status).toBe(503);
    expect(failRes.body).toEqual({ status: 'not_ready', database: 'unavailable' });
    expect(JSON.stringify(failRes.body)).not.toContain('secret');
  });

  it('runMaintenanceCycle expires connections, resets, email verifications, sessions and counts stale profiles', async () => {
    vi.spyOn(prisma.connectionRequest, 'updateMany').mockResolvedValue({ count: 2 });
    vi.spyOn(prisma.passwordReset, 'updateMany').mockResolvedValue({ count: 1 });
    vi.spyOn(prisma.emailVerification, 'updateMany').mockResolvedValue({ count: 5 });
    vi.spyOn(prisma.livenessChallenge, 'updateMany').mockResolvedValue({ count: 2 });
    vi.spyOn(prisma.livenessChallenge, 'deleteMany').mockResolvedValue({ count: 0 });
    vi.spyOn(prisma.session, 'updateMany').mockResolvedValue({ count: 3 });
    vi.spyOn(prisma.userProfile, 'count').mockResolvedValue(4);

    const summary = await runMaintenanceCycle(new Date('2027-01-01T00:00:00.000Z'));
    expect(summary).toEqual({
      expiredConnections: 2,
      expiredResets: 1,
      expiredEmailVerifications: 5,
      expiredLivenessChallenges: 2,
      expiredSessions: 3,
      staleProfiles: 4,
      ranAt: '2027-01-01T00:00:00.000Z',
    });
  });

  it('notification adapter defaults to truthful non-sending log provider', async () => {
    const prevProvider = process.env.NOTIFICATION_PROVIDER;
    delete process.env.NOTIFICATION_PROVIDER;
    try {
      const emailRes = await sendEmailNotification({ userId: 'u-1', template: 'welcome' });
      const smsRes = await sendSmsNotification({ userId: 'u-1', template: 'otp' });
      expect(emailRes).toEqual({
        sent: false,
        queued: false,
        status: 'NOT_CONFIGURED',
        category: 'NOT_CONFIGURED',
        provider: 'log',
        error: 'EMAIL_PROVIDER_NOT_CONFIGURED',
      });
      expect(smsRes).toEqual({ sent: false, queued: true, provider: 'log' });
    } finally {
      if (prevProvider === undefined) delete process.env.NOTIFICATION_PROVIDER;
      else process.env.NOTIFICATION_PROVIDER = prevProvider;
    }
  });
});

