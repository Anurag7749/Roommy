import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import net from 'net';
import request from 'supertest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const bcrypt = require('bcryptjs');
const app = require('../src/app');
const prisma = require('../src/lib/prisma');
const { buildEmailContent, escapeHtml, sanitizeActionUrl } = require('../src/lib/emailTemplates');
const {
  sendEmailNotification,
  getEmailProviderStatus,
  getEmailDiagnostics,
  classifyDeliveryError,
  evaluateSmtpDelivery,
  sanitizeSmtpResponse,
  extractEmailDomain,
  maskEmail,
  resetTransporterForTesting,
} = require('../src/lib/notifications');
const {
  register,
  verifyEmail,
  resendVerification,
  login,
  startRecovery,
  confirmRecovery,
} = require('../src/modules/auth/auth.service');
const { hashToken } = require('../src/lib/tokens');

function startLocalSmtpServer({ failAuth = false } = {}) {
  const received = [];
  const server = net.createServer((socket) => {
    let buffer = '';
    let inData = false;
    let current = { from: '', to: [], data: '' };

    socket.write('220 localhost RoommyTestSMTP\r\n');

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');

      if (inData) {
        const endIdx = buffer.indexOf('\r\n.\r\n');
        if (endIdx !== -1) {
          current.data += buffer.slice(0, endIdx);
          buffer = buffer.slice(endIdx + 5);
          inData = false;
          received.push({ ...current });
          current = { from: '', to: [], data: '' };
          socket.write('250 2.0.0 Ok: queued\r\n');
        }
        return;
      }

      let nl;
      while ((nl = buffer.indexOf('\r\n')) !== -1) {
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 2);
        const upper = line.toUpperCase();

        if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
          socket.write('250-localhost\r\n250 AUTH PLAIN LOGIN\r\n');
        } else if (upper.startsWith('AUTH PLAIN')) {
          if (failAuth) {
            socket.write('535 5.7.8 Authentication credentials invalid\r\n');
          } else {
            socket.write('235 2.7.0 Authentication successful\r\n');
          }
        } else if (upper.startsWith('AUTH LOGIN')) {
          socket.write('334 VXNlcm5hbWU6\r\n');
        } else if (upper.startsWith('MAIL FROM:')) {
          current.from = line.slice(10).trim();
          socket.write('250 2.1.0 Ok\r\n');
        } else if (upper.startsWith('RCPT TO:')) {
          current.to.push(line.slice(8).trim());
          socket.write('250 2.1.5 Ok\r\n');
        } else if (upper === 'DATA') {
          inData = true;
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
          break;
        } else if (upper === 'QUIT') {
          socket.write('221 2.0.0 Bye\r\n');
          socket.end();
          return;
        } else if (upper === 'NOOP' || upper === 'RSET') {
          socket.write('250 2.0.0 Ok\r\n');
        } else if (failAuth) {
          socket.write('535 5.7.8 Authentication credentials invalid\r\n');
        } else {
          socket.write('250 2.0.0 Ok\r\n');
        }
      }
    });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        host: '127.0.0.1',
        port: addr.port,
        received,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

describe('Email templates & SMTP delivery', () => {
  const savedEnv = {};
  const envKeys = [
    'NOTIFICATION_PROVIDER',
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_SECURE',
    'SMTP_USER',
    'SMTP_PASS',
    'EMAIL_FROM',
    'EMAIL_FROM_NAME',
    'SMTP_TLS_REJECT_UNAUTHORIZED',
    'APP_URL',
    'NODE_ENV',
  ];

  beforeEach(() => {
    for (const k of envKeys) savedEnv[k] = process.env[k];
    resetTransporterForTesting();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
    resetTransporterForTesting();
  });

  it('builds the required verification email HTML & text and rejects unsafe URLs', () => {
    const url = 'https://roommy.example/verify-email?token=abc123&x=1';
    const content = buildEmailContent('email_verification', { verificationUrl: url, expiresInMinutes: 30 });
    expect(content.subject).toBe('Verify your Roommy account');
    expect(content.text).toContain('Welcome to Roommy!');
    expect(content.text).toContain('Thank you for creating your account.');
    expect(content.text).toContain('Verify My Email');
    expect(content.text).toContain(url);
    expect(content.text).toContain('If you did not create this account, you can ignore this email.');
    expect(content.html).toContain('Verify My Email');
    expect(content.html).toContain('https://roommy.example/verify-email?token=abc123&amp;x=1');
    expect(content.html).toContain('30 minutes');

    expect(sanitizeActionUrl('javascript:alert(1)')).toBe('');
    expect(escapeHtml('<script>x</script>')).toBe('&lt;script&gt;x&lt;/script&gt;');
    expect(() =>
      buildEmailContent('email_verification', { verificationUrl: 'javascript:alert(1)' }),
    ).toThrow();
  });

  it('masks email addresses safely', () => {
    expect(maskEmail('Ananya.Sharma@Gmail.com')).toBe('an***@gmail.com');
    expect(maskEmail('ab@test.com')).toBe('a***@test.com');
  });

  it('reports honest NOT_CONFIGURED status when provider is log or SMTP config is incomplete', async () => {
    process.env.NOTIFICATION_PROVIDER = 'log';
    expect(getEmailProviderStatus().configured).toBe(false);
    process.env.SMTP_HOST = 'smtp.gmail.com';
    const withHostStatus = getEmailProviderStatus();
    expect(withHostStatus.configured).toBe(false);
    expect(withHostStatus.hint).toContain('NOTIFICATION_PROVIDER');
    expect(withHostStatus.missingVars).not.toContain('SMTP_HOST');
    delete process.env.SMTP_HOST;
    const logRes = await sendEmailNotification({
      userId: 'u-1',
      to: 'user@example.com',
      template: 'email_verification',
      metadata: { verificationUrl: 'http://localhost:5173/verify-email?token=x' },
    });
    expect(logRes.sent).toBe(false);
    expect(logRes.status).toBe('NOT_CONFIGURED');

    process.env.NOTIFICATION_PROVIDER = 'smtp';
    delete process.env.SMTP_HOST;
    const incompleteRes = await sendEmailNotification({
      userId: 'u-1',
      to: 'user@example.com',
      template: 'email_verification',
      metadata: { verificationUrl: 'http://localhost:5173/verify-email?token=x' },
    });
    expect(incompleteRes.sent).toBe(false);
    expect(incompleteRes.status).toBe('NOT_CONFIGURED');
  });

  it('delivers real SMTP email over TCP and reports truthful failure on invalid auth', async () => {
    const smtpServer = await startLocalSmtpServer();
    try {
      process.env.NOTIFICATION_PROVIDER = 'smtp';
      process.env.SMTP_HOST = smtpServer.host;
      process.env.SMTP_PORT = String(smtpServer.port);
      process.env.SMTP_SECURE = 'false';
      process.env.SMTP_USER = 'sender@roommy.test';
      process.env.SMTP_PASS = 'test-app-password-only';
      process.env.EMAIL_FROM = 'no-reply@roommy.test';
      process.env.EMAIL_FROM_NAME = 'ROOMMY';

      const ok = await sendEmailNotification({
        userId: 'u-smtp-1',
        to: 'recipient@roommy.test',
        template: 'email_verification',
        metadata: {
          verificationUrl: 'http://localhost:5173/verify-email?token=' + 'a'.repeat(64),
          expiresInMinutes: 30,
        },
      });
      expect(ok.sent).toBe(true);
      expect(ok.status).toBe('SENT');
      expect(smtpServer.received.length).toBe(1);
      expect(smtpServer.received[0].data).toContain('Subject: Verify your Roommy account');
      expect(smtpServer.received[0].data).toContain('Verify My Email');
    } finally {
      await smtpServer.close();
    }

    resetTransporterForTesting();
    const failServer = await startLocalSmtpServer({ failAuth: true });
    try {
      process.env.SMTP_HOST = failServer.host;
      process.env.SMTP_PORT = String(failServer.port);
      process.env.SMTP_USER = 'sender@roommy.test';
      process.env.SMTP_PASS = 'wrong-password';

      const bad = await sendEmailNotification({
        userId: 'u-smtp-2',
        to: 'recipient@roommy.test',
        template: 'email_verification',
        metadata: {
          verificationUrl: 'http://localhost:5173/verify-email?token=' + 'b'.repeat(64),
          expiresInMinutes: 30,
        },
      });
      expect(bad.sent).toBe(false);
      expect(bad.status).toBe('FAILED');
      expect(bad.error).not.toContain('wrong-password');
    } finally {
      await failServer.close();
    }
  });
});

describe('Auth service delivery tracking, recovery & retry consistency', () => {
  const savedEnv = {};
  const envKeys = ['NOTIFICATION_PROVIDER', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'EMAIL_FROM', 'APP_URL', 'NODE_ENV'];

  beforeEach(() => {
    for (const k of envKeys) savedEnv[k] = process.env[k];
    resetTransporterForTesting();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
    resetTransporterForTesting();
  });

  it('register returns truthful emailDelivery.sent=false when email provider is not configured', async () => {
    process.env.NOTIFICATION_PROVIDER = 'log';
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(null);
    const updateEv = vi.fn().mockResolvedValue({});
    vi.spyOn(prisma.emailVerification, 'update').mockImplementation(updateEv);

    const tx = {
      user: {
        create: vi.fn().mockResolvedValue({
          id: 'u-1',
          email: 'testuser@example.com',
          phone: null,
          role: 'USER',
          status: 'ACTIVE',
          emailVerifiedAt: null,
          createdAt: new Date(),
        }),
      },
      consentRecord: { createMany: vi.fn().mockResolvedValue({ count: 3 }) },
      verificationRecord: { create: vi.fn().mockResolvedValue({}) },
      emailVerification: { create: vi.fn().mockResolvedValue({ id: 'ev-1' }) },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(tx));

    const res = await register({
      email: 'TestUser@Example.com',
      password: 'ValidPassword123!',
      acceptTerms: true,
      acceptPrivacy: true,
      confirmAge18: true,
    });

    expect(res.emailDelivery.sent).toBe(false);
    expect(res.emailDelivery.status).toBe('NOT_CONFIGURED');
    expect(res.emailDelivery.maskedEmail).toBe('te***@example.com');
    expect(res.message.toLowerCase()).not.toContain('check your inbox');
    expect(updateEv).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ev-1' },
        data: expect.objectContaining({ deliveryStatus: 'NOT_CONFIGURED' }),
      }),
    );
  });

  it('login includes reason EMAIL_NOT_VERIFIED only when password matches unverified account', async () => {
    const hash = await bcrypt.hash('MatchPass123!', 4);
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: 'u-unv',
      email: 'u@example.com',
      passwordHash: hash,
      status: 'ACTIVE',
      emailVerifiedAt: null,
    });

    await expect(login({ email: 'u@example.com', password: 'WrongPassword!' })).rejects.toMatchObject({
      status: 401,
      message: 'Invalid email or password',
    });
    await expect(login({ email: 'u@example.com', password: 'MatchPass123!' })).rejects.toMatchObject({
      status: 403,
      reason: 'EMAIL_NOT_VERIFIED',
    });
  });

  it('resendVerification allows retry quickly when prior delivery FAILED and blocks immediately when unconfigured', async () => {
    process.env.NOTIFICATION_PROVIDER = 'log';
    const unconf = await resendVerification({ email: 'someone@example.com' });
    expect(unconf.sent).toBe(false);
    expect(unconf.deliveryStatus).toBe('NOT_CONFIGURED');

    const smtpServer = await startLocalSmtpServer();
    try {
      process.env.NOTIFICATION_PROVIDER = 'smtp';
      process.env.SMTP_HOST = smtpServer.host;
      process.env.SMTP_PORT = String(smtpServer.port);
      process.env.SMTP_SECURE = 'false';
      process.env.SMTP_USER = 's@roommy.test';
      process.env.SMTP_PASS = 'pass';
      process.env.EMAIL_FROM = 'no-reply@roommy.test';

      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        id: 'u-fail',
        email: 'retry@roommy.test',
        status: 'ACTIVE',
        emailVerifiedAt: null,
      });
      vi.spyOn(prisma.emailVerification, 'findFirst').mockResolvedValue({
        createdAt: new Date(Date.now() - 15_000), // 15s ago (< 60s normal cooldown, > 10s retry floor)
        deliveryStatus: 'FAILED',
      });
      vi.spyOn(prisma.emailVerification, 'update').mockResolvedValue({});
      const tx = {
        emailVerification: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          create: vi.fn().mockResolvedValue({ id: 'ev-retry' }),
        },
        verificationRecord: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      };
      vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(tx));

      const retried = await resendVerification({ email: 'retry@roommy.test' });
      expect(retried.sent).toBe(true);
      expect(retried.deliveryStatus).toBe('SENT');
      expect(smtpServer.received.length).toBe(1);
    } finally {
      await smtpServer.close();
    }
  });

  it('startRecovery passes resetUrl with token, revokes prior pending resets, and confirmRecovery revokes leftover tokens', async () => {
    process.env.NOTIFICATION_PROVIDER = 'log';
    const unconf = await startRecovery({ email: 'alice@example.com' });
    expect(unconf.requested).toBe(false);
    expect(unconf.emailDelivery.status).toBe('NOT_CONFIGURED');

    const smtpServer = await startLocalSmtpServer();
    try {
      process.env.NOTIFICATION_PROVIDER = 'smtp';
      process.env.SMTP_HOST = smtpServer.host;
      process.env.SMTP_PORT = String(smtpServer.port);
      process.env.SMTP_SECURE = 'false';
      process.env.SMTP_USER = 's@roommy.test';
      process.env.SMTP_PASS = 'pass';
      process.env.EMAIL_FROM = 'no-reply@roommy.test';
      process.env.APP_URL = 'https://roommy.example';

      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        id: 'u-reset',
        email: 'alice@roommy.test',
        status: 'ACTIVE',
      });
      const resetUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
      const resetCreate = vi.fn().mockResolvedValue({ id: 'pr-1' });
      vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) =>
        fn({
          passwordReset: { updateMany: resetUpdateMany, create: resetCreate },
        }),
      );

      const res = await startRecovery({ email: 'alice@roommy.test' });
      expect(res.requested).toBe(true);
      expect(resetUpdateMany).toHaveBeenCalledTimes(1);
      expect(smtpServer.received.length).toBe(1);
      expect(smtpServer.received[0].data).toContain('Subject: Reset your Roommy password');
      expect(smtpServer.received[0].data).toContain('https://roommy.example/reset-password?token=');
    } finally {
      await smtpServer.close();
    }

    // Confirm recovery revokes remaining PENDING tokens
    const rawToken = 'r'.repeat(64);
    vi.spyOn(prisma.passwordReset, 'findUnique').mockResolvedValue({
      id: 'pr-2',
      userId: 'u-reset',
      tokenHash: hashToken(rawToken),
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: 'u-reset', status: 'ACTIVE' },
    });
    const revokePending = vi.fn().mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) =>
      fn({
        passwordReset: { updateMany: revokePending },
        user: { update: vi.fn().mockResolvedValue({}) },
        session: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      }),
    );
    const confirmed = await confirmRecovery({ token: rawToken, newPassword: 'BrandNewPassword123!' });
    expect(confirmed.reset).toBe(true);
    expect(revokePending).toHaveBeenCalledTimes(2);
  });

  it('refuses localhost APP_URL fallback when NODE_ENV=production and APP_URL is unset', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.APP_URL;
    process.env.NOTIFICATION_PROVIDER = 'smtp';
    process.env.SMTP_HOST = '127.0.0.1';
    process.env.SMTP_PORT = '2525';
    process.env.EMAIL_FROM = 'no-reply@roommy.example';

    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: 'u-prod',
      email: 'prod@roommy.example',
      status: 'ACTIVE',
    });
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) =>
      fn({
        passwordReset: {
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
          create: vi.fn().mockResolvedValue({ id: 'pr-prod' }),
        },
      }),
    );

    await expect(startRecovery({ email: 'prod@roommy.example' })).rejects.toMatchObject({
      status: 500,
      message: expect.stringContaining('APP_URL'),
    });
  });

  it('classifies SMTP error categories accurately and returns safe diagnostics without secrets', async () => {
    expect(classifyDeliveryError({ code: 'EAUTH', responseCode: 535 })).toBe('AUTH_FAILED');
    expect(classifyDeliveryError({ code: 'ETIMEDOUT' })).toBe('TIMEOUT');
    expect(classifyDeliveryError({ code: 'ECONNREFUSED' })).toBe('CONNECTION_FAILED');
    expect(classifyDeliveryError({ command: 'MAIL FROM', responseCode: 550 })).toBe('SENDER_REJECTED');
    expect(classifyDeliveryError({ code: 'EENVELOPE', responseCode: 550 })).toBe('RECIPIENT_REJECTED');

    const smtpServer = await startLocalSmtpServer();
    try {
      process.env.NOTIFICATION_PROVIDER = 'smtp';
      process.env.SMTP_HOST = smtpServer.host;
      process.env.SMTP_PORT = String(smtpServer.port);
      process.env.SMTP_SECURE = 'false';
      process.env.SMTP_USER = 'super-secret-user@roommy.test';
      process.env.SMTP_PASS = 'super-secret-pass-value';
      process.env.EMAIL_FROM = 'no-reply@roommy.test';
      process.env.APP_URL = 'https://roommy.example';

      const diag = await getEmailDiagnostics({ checkTransport: true });
      expect(diag.configured).toBe(true);
      expect(diag.senderConfigured).toBe(true);
      expect(diag.transport?.ok).toBe(true);
      expect(diag.transport?.category).toBe('AUTHENTICATED');
      const serialized = JSON.stringify(diag);
      expect(serialized).not.toContain('super-secret-pass-value');
      expect(serialized).not.toContain('super-secret-user@roommy.test');
    } finally {
      await smtpServer.close();
    }
  });

  it('distinguishes TOKEN_INVALID, TOKEN_ALREADY_USED, TOKEN_REVOKED, and TOKEN_EXPIRED', async () => {
    const raw = 'z'.repeat(64);
    vi.spyOn(prisma.emailVerification, 'findUnique').mockResolvedValueOnce(null);
    await expect(verifyEmail({ token: raw })).rejects.toMatchObject({ status: 400, reason: 'TOKEN_INVALID' });

    vi.spyOn(prisma.emailVerification, 'findUnique').mockResolvedValueOnce({
      id: 'ev-used',
      status: 'USED',
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: 'u-1', status: 'ACTIVE' },
    });
    await expect(verifyEmail({ token: raw })).rejects.toMatchObject({ status: 400, reason: 'TOKEN_ALREADY_USED' });

    vi.spyOn(prisma.emailVerification, 'findUnique').mockResolvedValueOnce({
      id: 'ev-rev',
      status: 'REVOKED',
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: 'u-1', status: 'ACTIVE' },
    });
    await expect(verifyEmail({ token: raw })).rejects.toMatchObject({ status: 400, reason: 'TOKEN_REVOKED' });

    vi.spyOn(prisma.emailVerification, 'findUnique').mockResolvedValueOnce({
      id: 'ev-exp',
      status: 'PENDING',
      expiresAt: new Date(Date.now() - 10_000),
      user: { id: 'u-1', status: 'ACTIVE' },
    });
    await expect(verifyEmail({ token: raw })).rejects.toMatchObject({ status: 400, reason: 'TOKEN_EXPIRED' });
  });

  it('strictly rejects rejected, missing-accepted, and deferred SMTP recipients and supports institutional domains', () => {
    expect(extractEmailDomain('STUDENT01@COLLEGE.EDU.IN')).toBe('college.edu.in');
    expect(sanitizeSmtpResponse('250 2.0.0 OK for student01@college.edu.in - gsmtp')).toBe(
      '250 2.0.0 OK for [redacted] - gsmtp',
    );

    const ok = evaluateSmtpDelivery(
      { accepted: ['student01@college.edu.in'], rejected: [], pending: [], response: '250 2.0.0 OK - gsmtp' },
      'student01@college.edu.in',
    );
    expect(ok.ok).toBe(true);
    expect(ok.category).toBe('PROVIDER_ACCEPTED');

    const rejected = evaluateSmtpDelivery(
      { accepted: [], rejected: ['student01@college.edu.in'], pending: [], response: '550 User unknown' },
      'student01@college.edu.in',
    );
    expect(rejected.ok).toBe(false);
    expect(rejected.category).toBe('RECIPIENT_REJECTED');

    const partial = evaluateSmtpDelivery(
      { accepted: ['other@example.com'], rejected: ['student01@college.edu.in'], pending: [] },
      'student01@college.edu.in',
    );
    expect(partial.ok).toBe(false);
    expect(partial.category).toBe('RECIPIENT_REJECTED');

    const missingRecipient = evaluateSmtpDelivery(
      { accepted: ['other@example.com'], rejected: [], pending: [] },
      'student01@college.edu.in',
    );
    expect(missingRecipient.ok).toBe(false);
    expect(missingRecipient.error).toBe('RECIPIENT_NOT_ACCEPTED');

    const deferred = evaluateSmtpDelivery(
      { accepted: ['student01@college.edu.in'], rejected: [], pending: ['student01@college.edu.in'] },
      'student01@college.edu.in',
    );
    expect(deferred.ok).toBe(false);
    expect(deferred.category).toBe('DELIVERY_DEFERRED');
  });

  it('restricts admin email diagnostics and test-email endpoints strictly to ADMIN', async () => {
    const unauthDiag = await request(app).get('/api/v1/admin/email/diagnostics');
    expect(unauthDiag.status).toBe(401);
    const unauthTest = await request(app).post('/api/v1/admin/email/test').send({ to: 'a@example.com' });
    expect(unauthTest.status).toBe(401);

    // Non-admin USER rejected with 403
    vi.spyOn(prisma.session, 'findFirst').mockResolvedValue({
      id: 'sess-user',
      userId: 'u-normal',
      status: 'ACTIVE',
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: 'u-normal', role: 'USER', status: 'ACTIVE', emailVerifiedAt: new Date(), profile: { onboardingCompletedAt: new Date() } },
    });
    const userDiag = await request(app).get('/api/v1/admin/email/diagnostics').set('Cookie', ['rm_session=tok-user']);
    expect(userDiag.status).toBe(403);
    const userTest = await request(app)
      .post('/api/v1/admin/email/test')
      .set('Cookie', ['rm_session=tok-user'])
      .send({ to: 'a@example.com' });
    expect(userTest.status).toBe(403);

    // ADMIN allowed and sends real loopback SMTP test email
    const smtpServer = await startLocalSmtpServer();
    try {
      process.env.NOTIFICATION_PROVIDER = 'smtp';
      process.env.SMTP_HOST = smtpServer.host;
      process.env.SMTP_PORT = String(smtpServer.port);
      process.env.SMTP_SECURE = 'false';
      process.env.SMTP_USER = 'admin-sender@roommy.test';
      process.env.SMTP_PASS = 'admin-secret-pw';
      process.env.EMAIL_FROM = 'no-reply@roommy.test';

      vi.spyOn(prisma.session, 'findFirst').mockResolvedValue({
        id: 'sess-admin',
        userId: 'u-admin',
        status: 'ACTIVE',
        expiresAt: new Date(Date.now() + 60_000),
        user: { id: 'u-admin', role: 'ADMIN', status: 'ACTIVE', emailVerifiedAt: new Date(), profile: { onboardingCompletedAt: new Date() } },
      });
      vi.spyOn(prisma.auditLog, 'create').mockResolvedValue({});

      const diagRes = await request(app)
        .get('/api/v1/admin/email/diagnostics?checkTransport=true')
        .set('Cookie', ['rm_session=tok-admin']);
      expect(diagRes.status).toBe(200);
      expect(diagRes.body.email.configured).toBe(true);
      expect(diagRes.body.email.transport.ok).toBe(true);
      expect(JSON.stringify(diagRes.body)).not.toContain('admin-secret-pw');

      const testRes = await request(app)
        .post('/api/v1/admin/email/test')
        .set('Cookie', ['rm_session=tok-admin'])
        .send({ to: 'qa-inbox@roommy.test' });
      expect(testRes.status).toBe(200);
      expect(testRes.body.sent).toBe(true);
      expect(testRes.body.category).toBe('PROVIDER_ACCEPTED');
      expect(testRes.body.maskedRecipient).toBe('qa***@roommy.test');
      expect(smtpServer.received.length).toBe(1);
      expect(smtpServer.received[0].data).toContain('Subject: ROOMMY SMTP Test Email');
    } finally {
      await smtpServer.close();
    }
  });
});
