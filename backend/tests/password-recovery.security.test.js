import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import net from 'net';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const bcrypt = require('bcryptjs');
const prisma = require('../src/lib/prisma');
const { generateToken, hashToken, compareTokenHashes } = require('../src/lib/tokens');
const { resetTransporterForTesting } = require('../src/lib/notifications');
const { startRecovery, confirmRecovery } = require('../src/modules/auth/auth.service');

function startCaptureSmtp({ failAuth = false } = {}) {
  const received = [];
  const server = net.createServer((socket) => {
    let buffer = '';
    let inData = false;
    let body = '';
    socket.write('220 localhost RoommyRecoveryTestSMTP\r\n');
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      if (inData) {
        const endIdx = buffer.indexOf('\r\n.\r\n');
        if (endIdx !== -1) {
          body += buffer.slice(0, endIdx);
          buffer = buffer.slice(endIdx + 5);
          inData = false;
          received.push(body);
          body = '';
          socket.write('250 2.0.0 Ok\r\n');
        }
        return;
      }
      let nl;
      while ((nl = buffer.indexOf('\r\n')) !== -1) {
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 2);
        const upper = line.toUpperCase();
        if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
          socket.write('250-localhost\r\n250 AUTH PLAIN\r\n');
        } else if (upper.startsWith('AUTH PLAIN')) {
          socket.write(failAuth ? '535 5.7.8 Invalid credentials\r\n' : '235 2.7.0 Ok\r\n');
        } else if (upper === 'DATA') {
          inData = true;
          socket.write('354 End with <CR><LF>.<CR><LF>\r\n');
          break;
        } else if (upper === 'QUIT') {
          socket.write('221 Bye\r\n');
          socket.end();
          return;
        } else {
          socket.write('250 Ok\r\n');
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

describe('Password recovery token security', () => {
  const savedEnv = {};
  const envKeys = ['NOTIFICATION_PROVIDER', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'EMAIL_FROM', 'APP_URL'];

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

  it('generates 256-bit random tokens and compares SHA-256 hashes safely', () => {
    const t1 = generateToken();
    const t2 = generateToken();
    expect(t1).toMatch(/^[a-f0-9]{64}$/);
    expect(t1).not.toBe(t2);
    expect(compareTokenHashes(hashToken(t1), hashToken(t1))).toBe(true);
    expect(compareTokenHashes(hashToken(t1), hashToken(t2))).toBe(false);
    expect(compareTokenHashes(hashToken(t1), 'short')).toBe(false);
  });

  it('stores only SHA-256 hash with exact 60-minute expiry and emails raw token only', async () => {
    const smtp = await startCaptureSmtp();
    try {
      process.env.NOTIFICATION_PROVIDER = 'smtp';
      process.env.SMTP_HOST = smtp.host;
      process.env.SMTP_PORT = String(smtp.port);
      process.env.SMTP_SECURE = 'false';
      process.env.SMTP_USER = 'sender@roommy.test';
      process.env.SMTP_PASS = 'pass';
      process.env.EMAIL_FROM = 'no-reply@roommy.test';
      process.env.APP_URL = 'https://roommy.example';

      let storedRow = null;
      const before = Date.now();
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        id: 'u-sec-1',
        email: 'user@roommy.test',
        status: 'ACTIVE',
      });
      vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) =>
        fn({
          passwordReset: {
            updateMany: vi.fn().mockResolvedValue({ count: 0 }),
            create: vi.fn().mockImplementation(async ({ data }) => {
              storedRow = { id: 'pr-sec-1', ...data };
              return storedRow;
            }),
          },
        }),
      );

      const res = await startRecovery({ email: 'user@roommy.test' });
      const after = Date.now();
      expect(res.requested).toBe(true);
      expect(JSON.stringify(res)).not.toContain('token=');
      expect(smtp.received.length).toBe(1);

      // Decode quoted-printable soft line breaks / '=' escapes inserted by SMTP MIME encoding
      const decodedBody = smtp.received[0].replace(/=\r?\n/g, '').replace(/=3D/gi, '=');
      const match = decodedBody.match(/reset-password\?token=([a-f0-9]{64})/);
      expect(match).not.toBeNull();
      const rawTokenFromEmail = match[1];

      // Stored tokenHash is SHA-256 of emailed token, NEVER raw token
      expect(storedRow.tokenHash).toBe(hashToken(rawTokenFromEmail));
      expect(storedRow.tokenHash).not.toBe(rawTokenFromEmail);

      // Expiry is exactly 60 minutes from generation
      const expiresMs = storedRow.expiresAt.getTime();
      expect(expiresMs).toBeGreaterThanOrEqual(before + 60 * 60 * 1000 - 100);
      expect(expiresMs).toBeLessThanOrEqual(after + 60 * 60 * 1000 + 100);
    } finally {
      await smtp.close();
    }
  });

  it('revokes unsent PENDING reset token when email delivery fails', async () => {
    const smtp = await startCaptureSmtp({ failAuth: true });
    try {
      process.env.NOTIFICATION_PROVIDER = 'smtp';
      process.env.SMTP_HOST = smtp.host;
      process.env.SMTP_PORT = String(smtp.port);
      process.env.SMTP_SECURE = 'false';
      process.env.SMTP_USER = 'sender@roommy.test';
      process.env.SMTP_PASS = 'bad';
      process.env.EMAIL_FROM = 'no-reply@roommy.test';

      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        id: 'u-sec-fail',
        email: 'fail@roommy.test',
        status: 'ACTIVE',
      });
      vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) =>
        fn({
          passwordReset: {
            updateMany: vi.fn().mockResolvedValue({ count: 0 }),
            create: vi.fn().mockResolvedValue({ id: 'pr-unsent' }),
          },
        }),
      );
      const revokeSpy = vi.spyOn(prisma.passwordReset, 'updateMany').mockResolvedValue({ count: 1 });

      await expect(startRecovery({ email: 'fail@roommy.test' })).rejects.toMatchObject({ status: 503 });
      expect(revokeSpy).toHaveBeenCalledWith({
        where: { id: 'pr-unsent', status: 'PENDING' },
        data: { status: 'REVOKED' },
      });
    } finally {
      await smtp.close();
    }
  });

  it('rejects missing, mismatched hash, expired, and already-used tokens', async () => {
    const raw = 'a'.repeat(64);
    vi.spyOn(prisma.passwordReset, 'findUnique').mockResolvedValueOnce(null);
    await expect(confirmRecovery({ token: raw, newPassword: 'NewStrongPassword1!' })).rejects.toMatchObject({ status: 400 });

    // Mismatched hash caught by timing-safe comparison
    vi.spyOn(prisma.passwordReset, 'findUnique').mockResolvedValueOnce({
      id: 'pr-mis',
      userId: 'u-1',
      tokenHash: hashToken('b'.repeat(64)),
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: 'u-1', status: 'ACTIVE' },
    });
    await expect(confirmRecovery({ token: raw, newPassword: 'NewStrongPassword1!' })).rejects.toMatchObject({ status: 400 });

    // Expired token
    vi.spyOn(prisma.passwordReset, 'findUnique').mockResolvedValueOnce({
      id: 'pr-exp',
      userId: 'u-1',
      tokenHash: hashToken(raw),
      status: 'PENDING',
      expiresAt: new Date(Date.now() - 1000),
      user: { id: 'u-1', status: 'ACTIVE' },
    });
    await expect(confirmRecovery({ token: raw, newPassword: 'NewStrongPassword1!' })).rejects.toMatchObject({ status: 400 });

    // Already-used token
    vi.spyOn(prisma.passwordReset, 'findUnique').mockResolvedValueOnce({
      id: 'pr-used',
      userId: 'u-1',
      tokenHash: hashToken(raw),
      status: 'USED',
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: 'u-1', status: 'ACTIVE' },
    });
    await expect(confirmRecovery({ token: raw, newPassword: 'NewStrongPassword1!' })).rejects.toMatchObject({ status: 400 });
  });

  it('allows only one winner on concurrent reset attempts and writes audit log without secrets', async () => {
    const raw = 'c'.repeat(64);
    let status = 'PENDING';
    const auditCalls = [];
    const sessionRevokeCalls = [];
    let updatedPasswordHash = null;

    vi.spyOn(prisma.passwordReset, 'findUnique').mockResolvedValue({
      id: 'pr-race',
      userId: 'u-race',
      tokenHash: hashToken(raw),
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: 'u-race', status: 'ACTIVE' },
    });
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) =>
      fn({
        passwordReset: {
          updateMany: vi.fn().mockImplementation(async ({ where, data }) => {
            if (where.id === 'pr-race' && where.status === 'PENDING' && data.status === 'USED') {
              if (status === 'PENDING') {
                status = 'USED';
                return { count: 1 };
              }
              return { count: 0 };
            }
            return { count: 0 };
          }),
        },
        user: {
          update: vi.fn().mockImplementation(async ({ data }) => {
            updatedPasswordHash = data.passwordHash;
            return {};
          }),
        },
        session: {
          updateMany: vi.fn().mockImplementation(async (args) => {
            sessionRevokeCalls.push(args);
            return { count: 2 };
          }),
        },
        auditLog: {
          create: vi.fn().mockImplementation(async ({ data }) => {
            auditCalls.push(data);
            return {};
          }),
        },
      }),
    );

    const results = await Promise.allSettled([
      confirmRecovery({ token: raw, newPassword: 'FirstResetPassword1!' }),
      confirmRecovery({ token: raw, newPassword: 'SecondResetPassword1!' }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
    expect(rejected[0].reason.status).toBe(400);
    expect(sessionRevokeCalls.length).toBe(1);
    expect(await bcrypt.compare('FirstResetPassword1!', updatedPasswordHash) || await bcrypt.compare('SecondResetPassword1!', updatedPasswordHash)).toBe(true);
    expect(auditCalls.length).toBe(1);
    expect(auditCalls[0].action).toBe('PASSWORD_RESET_COMPLETED');
    expect(JSON.stringify(auditCalls[0])).not.toContain(raw);
    expect(JSON.stringify(auditCalls[0])).not.toContain(hashToken(raw));
  });
});
