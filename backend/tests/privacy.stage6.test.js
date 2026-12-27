import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const app = require('../src/app');
const prisma = require('../src/lib/prisma');
const { CURRENT_CONSENT_NOTICE_VERSION } = require('../src/lib/constants');
const { listVerificationRecords, listAuditLogs } = require('../src/modules/admin/admin.service');
const { deleteMyAccount, getAuthorizedPhoto } = require('../src/modules/profile/profile.service');
const { createSignedPhotoUrl } = require('../src/lib/photoStorage');

describe('Stage 6: Photo privacy, verification records, RBAC & account deletion', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('uses updated consent notice version 2026-12-v2', () => {
    expect(CURRENT_CONSENT_NOTICE_VERSION).toBe('2026-12-v2');
  });

  it('requires auth (401) on admin verification records endpoint', async () => {
    const res = await request(app).get('/api/v1/admin/verification-records');
    expect(res.status).toBe(401);
  });

  it('audits admin views of verification records and audit logs', async () => {
    vi.spyOn(prisma.verificationRecord, 'findMany').mockResolvedValue([
      {
        id: 'vr-1',
        userId: 'u-1',
        type: 'EMAIL',
        status: 'VERIFIED',
        providerRef: null,
        checkedAt: new Date(),
        completedAt: new Date(),
        expiresAt: null,
        createdAt: new Date(),
      },
    ]);
    vi.spyOn(prisma.verificationRecord, 'count').mockResolvedValue(1);
    const auditSpy = vi.spyOn(prisma.auditLog, 'create').mockResolvedValue({});

    const vrRes = await listVerificationRecords('admin-1', { page: 1, limit: 20 });
    expect(vrRes.items).toHaveLength(1);
    expect(auditSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          actorId: 'admin-1',
          action: 'ADMIN_VERIFICATION_RECORDS_VIEWED',
        }),
      }),
    );

    vi.spyOn(prisma.auditLog, 'findMany').mockResolvedValue([]);
    vi.spyOn(prisma.auditLog, 'count').mockResolvedValue(0);
    await listAuditLogs('admin-1', { page: 1, limit: 20 });
    expect(auditSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          actorId: 'admin-1',
          action: 'ADMIN_AUDIT_LOGS_VIEWED',
        }),
      }),
    );
  });

  it('deletes verification records, liveness challenges, consents, OAuth links, and clears avatar on account deletion', async () => {
    const tx = {
      userProfile: {
        findUnique: vi.fn().mockResolvedValue({ avatarUrl: null }),
        updateMany: vi.fn().mockResolvedValue({}),
      },
      user: { update: vi.fn().mockResolvedValue({}) },
      lifestylePreference: { deleteMany: vi.fn().mockResolvedValue({}) },
      locationPreference: { deleteMany: vi.fn().mockResolvedValue({}) },
      budgetPreference: { deleteMany: vi.fn().mockResolvedValue({}) },
      schedule: { deleteMany: vi.fn().mockResolvedValue({}) },
      oAuthAccount: { deleteMany: vi.fn().mockResolvedValue({}) },
      verificationRecord: { deleteMany: vi.fn().mockResolvedValue({}) },
      livenessChallenge: { deleteMany: vi.fn().mockResolvedValue({}) },
      consentRecord: { deleteMany: vi.fn().mockResolvedValue({}) },
      session: { updateMany: vi.fn().mockResolvedValue({}) },
      passwordReset: { updateMany: vi.fn().mockResolvedValue({}) },
      emailVerification: { updateMany: vi.fn().mockResolvedValue({}) },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(tx));

    const res = await deleteMyAccount('u-del-1');
    expect(res).toEqual({ deleted: true });
    expect(tx.oAuthAccount.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u-del-1' } });
    expect(tx.verificationRecord.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u-del-1' } });
    expect(tx.livenessChallenge.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u-del-1' } });
    expect(tx.consentRecord.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u-del-1' } });
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ actorId: null, action: 'ACCOUNT_DELETED' }),
      }),
    );
  });

  it('denies blocked peer access to a valid signed private photo URL (403)', async () => {
    const key = `${'b'.repeat(48)}.webp`;
    const url = createSignedPhotoUrl(`photo:${key}`, 120);
    const parsed = new URL(`http://localhost${url}`);
    vi.spyOn(prisma.userProfile, 'findFirst').mockResolvedValue({
      userId: 'u-owner',
      avatarUrl: `photo:${key}`,
      visibility: 'PUBLIC',
      showAvatar: true,
      onboardingCompletedAt: new Date(),
      user: { id: 'u-owner', status: 'ACTIVE' },
    });
    vi.spyOn(prisma.block, 'findFirst').mockResolvedValue({ id: 'blk-1' });

    await expect(
      getAuthorizedPhoto('u-blocked-peer', key, parsed.searchParams.get('exp'), parsed.searchParams.get('sig')),
    ).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });
});
