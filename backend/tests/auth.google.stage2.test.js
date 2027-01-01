import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { OAuth2Client } = require('google-auth-library');
const app = require('../src/app');
const prisma = require('../src/lib/prisma');
const { hashToken } = require('../src/lib/tokens');
const googleService = require('../src/modules/auth/google.service');
const authService = require('../src/modules/auth/auth.service');

const TEST_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';

function mockGooglePayload(overrides = {}) {
  const futureExp = Math.floor(Date.now() / 1000) + 3600;
  return {
    iss: 'https://accounts.google.com',
    aud: TEST_CLIENT_ID,
    exp: futureExp,
    sub: 'google-sub-123456',
    email: 'Jane.Doe@Gmail.com',
    email_verified: true,
    name: 'Jane Doe',
    picture: 'https://lh3.googleusercontent.com/a/avatar.png',
    ...overrides,
  };
}

function stubVerifyIdToken(payloadOrError) {
  return vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockImplementation(async () => {
    if (payloadOrError instanceof Error) {
      throw payloadOrError;
    }
    return { getPayload: () => payloadOrError };
  });
}

describe('Stage 2: Google ID token verification security', () => {
  const prevClientId = process.env.GOOGLE_CLIENT_ID;

  beforeEach(() => {
    process.env.GOOGLE_CLIENT_ID = TEST_CLIENT_ID;
    googleService.clearReplayCacheForTesting();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env.GOOGLE_CLIENT_ID = prevClientId;
  });

  it('rejects invalid signature, wrong issuer, wrong audience, expired, unverified email, and missing sub', async () => {
    stubVerifyIdToken(new Error('Invalid signature'));
    await expect(googleService.verifyGoogleIdToken('t'.repeat(40))).rejects.toMatchObject({ status: 401 });

    stubVerifyIdToken(mockGooglePayload({ iss: 'https://evil.example' }));
    await expect(googleService.verifyGoogleIdToken('t'.repeat(40) + '1')).rejects.toMatchObject({ status: 401 });

    stubVerifyIdToken(mockGooglePayload({ aud: 'other-app.apps.googleusercontent.com' }));
    await expect(googleService.verifyGoogleIdToken('t'.repeat(40) + '2')).rejects.toMatchObject({ status: 401 });

    stubVerifyIdToken(mockGooglePayload({ exp: Math.floor(Date.now() / 1000) - 60 }));
    await expect(googleService.verifyGoogleIdToken('t'.repeat(40) + '3')).rejects.toMatchObject({ status: 401 });

    stubVerifyIdToken(mockGooglePayload({ email_verified: false }));
    await expect(googleService.verifyGoogleIdToken('t'.repeat(40) + '4')).rejects.toMatchObject({ status: 403 });

    stubVerifyIdToken(mockGooglePayload({ sub: '' }));
    await expect(googleService.verifyGoogleIdToken('t'.repeat(40) + '5')).rejects.toMatchObject({ status: 401 });
  });

  it('enforces nonce matching (CSRF) and single-use replay protection', async () => {
    const rawNonce = 'nonce-abc-1234567890';
    const expectedNonceHash = hashToken(rawNonce);

    stubVerifyIdToken(mockGooglePayload({ nonce: 'wrong-nonce' }));
    await expect(
      googleService.verifyGoogleIdToken('n'.repeat(40), { expectedNonceHash }),
    ).rejects.toMatchObject({ status: 401 });

    const token = 'r'.repeat(45);
    stubVerifyIdToken(mockGooglePayload({ nonce: rawNonce }));
    const verified = await googleService.verifyGoogleIdToken(token, { expectedNonceHash });
    expect(verified.email).toBe('jane.doe@gmail.com');

    // Replaying the exact same ID token must be rejected
    await expect(
      googleService.verifyGoogleIdToken(token, { expectedNonceHash }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it('sanitizes non-https picture URLs and handles missing name', async () => {
    stubVerifyIdToken(mockGooglePayload({ name: undefined, picture: 'javascript:alert(1)' }));
    const result = await googleService.verifyGoogleIdToken('s'.repeat(45));
    expect(result.name).toBeNull();
    expect(result.picture).toBeNull();
  });
});

describe('Stage 2: Google Sign Up vs Google Login & Explicit Linking', () => {
  const prevClientId = process.env.GOOGLE_CLIENT_ID;
  const prevProvider = process.env.NOTIFICATION_PROVIDER;

  beforeEach(() => {
    process.env.GOOGLE_CLIENT_ID = TEST_CLIENT_ID;
    process.env.NOTIFICATION_PROVIDER = 'log';
    googleService.clearReplayCacheForTesting();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env.GOOGLE_CLIENT_ID = prevClientId;
    if (prevProvider === undefined) delete process.env.NOTIFICATION_PROVIDER;
    else process.env.NOTIFICATION_PROVIDER = prevProvider;
  });

  it('Google Sign Up creates new Google-only account, prefills info, and requires manual name if missing', async () => {
    stubVerifyIdToken(mockGooglePayload({ sub: 'sub-new-1', name: undefined }));
    vi.spyOn(prisma.oAuthAccount, 'findUnique').mockResolvedValue(null);
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(null);

    const tx = {
      user: {
        create: vi.fn().mockResolvedValue({
          id: 'u-google-1',
          email: 'jane.doe@gmail.com',
          phone: null,
          role: 'USER',
          status: 'ACTIVE',
          passwordHash: null,
          emailVerifiedAt: new Date(),
          createdAt: new Date(),
        }),
      },
      consentRecord: { createMany: vi.fn().mockResolvedValue({ count: 3 }) },
      verificationRecord: { create: vi.fn().mockResolvedValue({}) },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
      session: { create: vi.fn().mockResolvedValue({ id: 'sess-g1' }) },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(tx));

    const res = await authService.googleSignup({
      idToken: 'g'.repeat(50),
      acceptTerms: true,
      acceptPrivacy: true,
      confirmAge18: true,
    });

    expect(res.onboardingRequired).toBe(true);
    expect(res.user.hasPassword).toBe(false);
    expect(res.user.emailVerified).toBe(true);
    expect(res.prefilled.email).toBe('jane.doe@gmail.com');
    expect(res.prefilled.displayName).toBeNull();
    expect(res.prefilled.needsDisplayName).toBe(true);
    expect(res.prefilled.avatarUrl).toBe('https://lh3.googleusercontent.com/a/avatar.png');
    expect(res.token).toBeTruthy();
  });

  it('Google Sign Up rejects existing email without auto-linking or creating duplicate', async () => {
    stubVerifyIdToken(mockGooglePayload({ sub: 'sub-dup-email', email: 'existing@example.com' }));
    vi.spyOn(prisma.oAuthAccount, 'findUnique').mockResolvedValue(null);
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({ id: 'u-existing', status: 'ACTIVE' });
    const txSpy = vi.spyOn(prisma, '$transaction');

    await expect(
      authService.googleSignup({
        idToken: 'd'.repeat(50),
        acceptTerms: true,
        acceptPrivacy: true,
        confirmAge18: true,
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'CONFLICT',
      message: authService.DUPLICATE_EMAIL_MESSAGE,
    });
    expect(txSpy).not.toHaveBeenCalled();
  });

  it('Google Login authenticates linked account and NEVER creates or auto-links unregistered account', async () => {
    // 1. Unlinked Google account (even if email belongs to password user) -> 404 exact message
    stubVerifyIdToken(mockGooglePayload({ sub: 'sub-unlinked' }));
    vi.spyOn(prisma.oAuthAccount, 'findUnique').mockResolvedValue(null);
    const createSpy = vi.spyOn(prisma.user, 'create');

    await expect(authService.googleLogin({ idToken: 'u'.repeat(50) })).rejects.toMatchObject({
      status: 404,
      code: 'RESOURCE_NOT_FOUND',
      message: 'No Roommy account found with this Google account. Please sign up first.',
    });
    expect(createSpy).not.toHaveBeenCalled();

    // 2. Linked Google account -> 200 session issued
    stubVerifyIdToken(mockGooglePayload({ sub: 'sub-linked' }));
    vi.spyOn(prisma.oAuthAccount, 'findUnique').mockResolvedValue({
      id: 'oa-1',
      provider: 'GOOGLE',
      providerAccountId: 'sub-linked',
      user: {
        id: 'u-linked',
        email: 'jane.doe@gmail.com',
        phone: null,
        role: 'USER',
        status: 'ACTIVE',
        passwordHash: null,
        emailVerifiedAt: new Date(),
        createdAt: new Date(),
      },
    });
    vi.spyOn(prisma.session, 'create').mockResolvedValue({ id: 'sess-ok' });

    const res = await authService.googleLogin({ idToken: 'l'.repeat(50) });
    expect(res.user.id).toBe('u-linked');
    expect(res.token).toBeTruthy();
  });

  it('prevents password login and changePassword on Google-only accounts (passwordHash: null)', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: 'u-gonly',
      email: 'gonly@example.com',
      passwordHash: null,
      status: 'ACTIVE',
      emailVerifiedAt: new Date(),
    });

    await expect(authService.login({ email: 'gonly@example.com', password: '' })).rejects.toMatchObject({ status: 401 });
    await expect(authService.login({ email: 'gonly@example.com', password: 'anypassword123' })).rejects.toMatchObject({ status: 401 });
    await expect(
      authService.changePassword('u-gonly', 's1', { currentPassword: 'password123', newPassword: 'newpassword123' }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('supports explicit authenticated linking and prevents unlinking Google-only lockout', async () => {
    stubVerifyIdToken(mockGooglePayload({ sub: 'sub-to-link', email: 'other@gmail.com' }));
    vi.spyOn(prisma.oAuthAccount, 'findUnique').mockResolvedValue(null);
    const tx = {
      oAuthAccount: {
        create: vi.fn().mockResolvedValue({ provider: 'GOOGLE', email: 'other@gmail.com', createdAt: new Date() }),
      },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(tx));

    const linked = await authService.linkGoogleAccount('u-pass', { idToken: 'k'.repeat(50) });
    expect(linked.linked).toBe(true);
    expect(linked.account.provider).toBe('GOOGLE');
    expect(JSON.stringify(linked)).not.toContain('sub-to-link');

    // Lockout protection: cannot unlink Google when passwordHash is null
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({ id: 'u-gonly', passwordHash: null });
    await expect(authService.unlinkGoogleAccount('u-gonly')).rejects.toMatchObject({ status: 400 });
  });

  it('protects OAuth linking endpoints with requireAuth (401) and validates nonce endpoint', async () => {
    for (const [method, url] of [
      ['get', '/api/v1/auth/oauth'],
      ['post', '/api/v1/auth/google/link'],
      ['delete', '/api/v1/auth/google/link'],
    ]) {
      const res = await request(app)[method](url);
      expect(res.status).toBe(401);
    }

    const nonceRes = await request(app).get('/api/v1/auth/google/nonce');
    expect(nonceRes.status).toBe(200);
    expect(nonceRes.body.nonce).toBeTruthy();
    expect(nonceRes.headers['set-cookie']).toBeTruthy();
  });
});
