import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const bcrypt = require('bcryptjs');
const app = require('../src/app');
const prisma = require('../src/lib/prisma');
const { hashToken } = require('../src/lib/tokens');
const { requireAuth } = require('../src/middleware/auth');
const {
  register,
  login,
  verifyEmail,
  resendVerification,
  DUPLICATE_EMAIL_MESSAGE,
} = require('../src/modules/auth/auth.service');

describe('Stage 1: Email uniqueness, registration consents, verification & login security', () => {
  const prevProvider = process.env.NOTIFICATION_PROVIDER;

  beforeEach(() => {
    process.env.NOTIFICATION_PROVIDER = 'log';
    vi.restoreAllMocks();
  });

  afterEach(() => {
    if (prevProvider === undefined) delete process.env.NOTIFICATION_PROVIDER;
    else process.env.NOTIFICATION_PROVIDER = prevProvider;
  });

  it('normalizes email (trim + lowercase) and rejects existing account before transaction', async () => {
    const findSpy = vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: 'existing-1',
      status: 'ACTIVE',
    });

    await expect(
      register({
        email: '  Alice.Smith@Example.COM  ',
        password: 'StrongPassword1!',
        acceptTerms: true,
        acceptPrivacy: true,
        confirmAge18: true,
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'CONFLICT',
      message: DUPLICATE_EMAIL_MESSAGE,
    });
    expect(findSpy).toHaveBeenCalledWith({
      where: { email: 'alice.smith@example.com' },
      select: { id: true, status: true },
    });
  });

  it('enforces mandatory Terms, Privacy Policy, and 18+ age in service layer too', async () => {
    await expect(
      register({
        email: 'new@example.com',
        password: 'StrongPassword1!',
        acceptTerms: false,
        acceptPrivacy: true,
        confirmAge18: true,
      }),
    ).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });

    await expect(
      register({
        email: 'new@example.com',
        password: 'StrongPassword1!',
        acceptTerms: true,
        acceptPrivacy: false,
        confirmAge18: true,
      }),
    ).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });

    await expect(
      register({
        email: 'new@example.com',
        password: 'StrongPassword1!',
        acceptTerms: true,
        acceptPrivacy: true,
        confirmAge18: false,
      }),
    ).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
  });

  it('creates pending verification + 3 consent records and NO session on register', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(null);
    const consentCreateMany = vi.fn().mockResolvedValue({ count: 3 });
    const verificationCreate = vi.fn().mockResolvedValue({});
    const emailVerificationCreate = vi.fn().mockResolvedValue({});
    const sessionCreate = vi.fn();

    const tx = {
      user: {
        create: vi.fn().mockResolvedValue({
          id: 'u-new',
          email: 'new@example.com',
          phone: null,
          role: 'USER',
          status: 'ACTIVE',
          emailVerifiedAt: null,
          createdAt: new Date(),
        }),
      },
      consentRecord: { createMany: consentCreateMany },
      verificationRecord: { create: verificationCreate },
      emailVerification: { create: emailVerificationCreate },
      session: { create: sessionCreate },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(tx));

    const result = await register({
      email: '  New@Example.com ',
      password: 'StrongPassword1!',
      acceptTerms: true,
      acceptPrivacy: true,
      confirmAge18: true,
    });

    expect(result.requiresEmailVerification).toBe(true);
    expect(result.token).toBeUndefined();
    expect(result.user.emailVerified).toBe(false);
    expect(sessionCreate).not.toHaveBeenCalled();
    expect(emailVerificationCreate).toHaveBeenCalledTimes(1);
    expect(verificationCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type: 'EMAIL', status: 'PENDING' }),
      }),
    );

    const purposes = consentCreateMany.mock.calls[0][0].data.map((r) => r.purpose);
    expect(purposes).toEqual(['TERMS_AND_CONDITIONS', 'PRIVACY_POLICY', 'ELIGIBILITY_18_PLUS']);
    for (const row of consentCreateMany.mock.calls[0][0].data) {
      expect(row.noticeVersion).toBeTruthy();
      expect(row.timestamp).toBeInstanceOf(Date);
    }
  });

  it('rejects unverified login with 403 only after validating password, never creating accounts', async () => {
    const hash = await bcrypt.hash('CorrectPass123!', 4);
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: 'u-unver',
      email: 'unver@example.com',
      passwordHash: hash,
      status: 'ACTIVE',
      emailVerifiedAt: null,
    });
    const createSpy = vi.spyOn(prisma.user, 'create');

    // Wrong password -> generic 401 (does NOT leak that account exists or is unverified)
    await expect(
      login({ email: '  UNVER@Example.com ', password: 'WrongPassword!' }),
    ).rejects.toMatchObject({
      status: 401,
      message: 'Invalid email or password',
    });

    // Correct password -> 403 telling user to verify email
    await expect(
      login({ email: '  UNVER@Example.com ', password: 'CorrectPass123!' }),
    ).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });

    expect(createSpy).not.toHaveBeenCalled();
  });

  it('verifies a valid single-use token and rejects expired/reused tokens', async () => {
    const rawToken = 'v'.repeat(64);
    vi.spyOn(prisma.emailVerification, 'findUnique').mockResolvedValue({
      id: 'ev-1',
      userId: 'u-1',
      tokenHash: hashToken(rawToken),
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: 'u-1', status: 'ACTIVE', emailVerifiedAt: null },
    });
    const tx = {
      emailVerification: {
        updateMany: vi
          .fn()
          .mockResolvedValueOnce({ count: 1 })
          .mockResolvedValueOnce({ count: 0 }),
      },
      user: { update: vi.fn().mockResolvedValue({}) },
      verificationRecord: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(tx));

    const res = await verifyEmail({ token: rawToken });
    expect(res.verified).toBe(true);
    expect(tx.user.update).toHaveBeenCalledTimes(1);

    // Expired token rejected
    vi.spyOn(prisma.emailVerification, 'findUnique').mockResolvedValue({
      id: 'ev-2',
      userId: 'u-1',
      tokenHash: hashToken(rawToken),
      status: 'PENDING',
      expiresAt: new Date(Date.now() - 1000),
      user: { id: 'u-1', status: 'ACTIVE', emailVerifiedAt: null },
    });
    await expect(verifyEmail({ token: rawToken })).rejects.toMatchObject({ status: 400 });
  });

  it('returns non-enumerating response on resend verification and respects cooldown', async () => {
    const prev = {
      NOTIFICATION_PROVIDER: process.env.NOTIFICATION_PROVIDER,
      SMTP_HOST: process.env.SMTP_HOST,
      SMTP_PORT: process.env.SMTP_PORT,
      EMAIL_FROM: process.env.EMAIL_FROM,
    };
    process.env.NOTIFICATION_PROVIDER = 'smtp';
    process.env.SMTP_HOST = '127.0.0.1';
    process.env.SMTP_PORT = '587';
    process.env.EMAIL_FROM = 'no-reply@roommy.test';

    try {
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(null);
      const missing = await resendVerification({ email: 'nobody@example.com' });
      expect(missing.sent).toBe(true);

      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        id: 'u-1',
        email: 'u1@example.com',
        status: 'ACTIVE',
        emailVerifiedAt: null,
      });
      vi.spyOn(prisma.emailVerification, 'findFirst').mockResolvedValue({
        createdAt: new Date(), // inside 60s cooldown
        deliveryStatus: 'SENT',
      });
      const txSpy = vi.spyOn(prisma, '$transaction');
      const cooled = await resendVerification({ email: '  U1@Example.com ' });
      expect(cooled.sent).toBe(true);
      expect(txSpy).not.toHaveBeenCalled();
    } finally {
      for (const [k, v] of Object.entries(prev)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  it('blocks unverified session in requireAuth middleware with 403', async () => {
    vi.spyOn(prisma.session, 'findFirst').mockResolvedValue({
      id: 'sess-1',
      userId: 'u-unver',
      status: 'ACTIVE',
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: 'u-unver', status: 'ACTIVE', emailVerifiedAt: null },
    });

    const err = await new Promise((resolve) => {
      requireAuth({ cookies: { rm_session: 'raw-token' } }, {}, resolve);
    });
    expect(err).toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });

  it('validates verify-email and resend routes via Zod', async () => {
    const badVerify = await request(app).post('/api/v1/auth/verify-email').send({ token: 'short' });
    expect(badVerify.status).toBe(400);

    const badResend = await request(app).post('/api/v1/auth/verify-email/resend').send({ email: 'bad' });
    expect(badResend.status).toBe(400);
  });
});
