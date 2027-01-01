import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const prisma = require('../src/lib/prisma');
const { updateMyPreferences } = require('../src/modules/preferences/preferences.service');
const { updateMyProfile, deleteMyAccount } = require('../src/modules/profile/profile.service');
const { updateSchedule, deleteSchedule } = require('../src/modules/schedules/schedules.service');
const { register, login, confirmRecovery } = require('../src/modules/auth/auth.service');
const { hashToken } = require('../src/lib/tokens');

describe('Service behavior & authorization invariants', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('preferences.service returns created lifestyle rows and preserves 0 budget', async () => {
    const createdRows = [{ id: 'lp-1', category: 'Cleanliness', level: 'MUST', value: null }];
    const tx = {
      lifestylePreference: {
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
        createMany: vi.fn().mockResolvedValue({ count: 1 }),
        findMany: vi.fn().mockResolvedValue(createdRows),
      },
      locationPreference: {
        upsert: vi.fn().mockResolvedValue({ id: 'loc-1', cityId: 'Bengaluru', areaId: 'Indiranagar', level: 'MUST' }),
        findUnique: vi.fn(),
      },
      budgetPreference: {
        upsert: vi.fn().mockResolvedValue({
          id: 'bud-1',
          minMonthly: 0,
          maxMonthly: 15000,
          currency: 'INR',
          period: 'MONTHLY',
          expenseAssumptions: null,
        }),
        findUnique: vi.fn(),
      },
      userProfile: {
        upsert: vi.fn().mockResolvedValue({
          moveWindowStart: null,
          moveWindowEnd: null,
          moveFlexibilityDays: 7,
        }),
      },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(tx));

    const result = await updateMyPreferences('user-1', {
      lifestylePreferences: [{ category: 'Cleanliness', level: 'MUST' }],
      locationPreference: { cityId: 'Bengaluru', areaId: 'Indiranagar', level: 'MUST' },
      budgetPreference: { minMonthly: 0, maxMonthly: 15000, currency: 'INR', period: 'MONTHLY' },
      movePreference: { moveFlexibilityDays: 7 },
    });

    expect(result.lifestylePreferences).toEqual(createdRows);
    expect(tx.budgetPreference.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ minMonthly: 0 }),
        update: expect.objectContaining({ minMonthly: 0 }),
      }),
    );
    expect(result.budgetPreference.minMonthly).toBe(0);
    expect(tx.locationPreference.upsert).toHaveBeenCalledTimes(1);
  });

  it('preferences.service does not wipe lifestylePreferences when omitted', async () => {
    const existingRows = [{ id: 'lp-1', category: 'Quiet', level: 'PREFERRED' }];
    const tx = {
      lifestylePreference: {
        deleteMany: vi.fn(),
        createMany: vi.fn(),
        findMany: vi.fn().mockResolvedValue(existingRows),
      },
      locationPreference: { findUnique: vi.fn().mockResolvedValue(null), upsert: vi.fn() },
      budgetPreference: { findUnique: vi.fn().mockResolvedValue(null), upsert: vi.fn() },
      userProfile: {
        upsert: vi.fn().mockResolvedValue({
          moveWindowStart: null,
          moveWindowEnd: null,
          moveFlexibilityDays: null,
        }),
      },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(tx));

    const result = await updateMyPreferences('user-1', {
      movePreference: { moveFlexibilityDays: 10 },
    });

    expect(tx.lifestylePreference.deleteMany).not.toHaveBeenCalled();
    expect(result.lifestylePreferences).toEqual(existingRows);
  });

  it('profile.service upserts profile and updates status', async () => {
    const tx = {
      user: {
        update: vi.fn().mockResolvedValue({ status: 'PAUSED' }),
        findUnique: vi.fn(),
      },
      userProfile: {
        upsert: vi.fn().mockResolvedValue({ userId: 'user-1', displayName: 'Aarav', visibility: 'HIDDEN' }),
      },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(tx));

    const result = await updateMyProfile('user-1', { status: 'PAUSED', visibility: 'HIDDEN' });
    expect(tx.userProfile.upsert).toHaveBeenCalledTimes(1);
    expect(result.accountStatus).toBe('PAUSED');
  });

  it('profile.service deleteMyAccount anonymizes email and revokes sessions', async () => {
    const tx = {
      user: { update: vi.fn().mockResolvedValue({}) },
      userProfile: { updateMany: vi.fn().mockResolvedValue({}) },
      lifestylePreference: { deleteMany: vi.fn().mockResolvedValue({}) },
      locationPreference: { deleteMany: vi.fn().mockResolvedValue({}) },
      budgetPreference: { deleteMany: vi.fn().mockResolvedValue({}) },
      schedule: { deleteMany: vi.fn().mockResolvedValue({}) },
      session: { updateMany: vi.fn().mockResolvedValue({}) },
      passwordReset: { updateMany: vi.fn().mockResolvedValue({}) },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(tx));

    const result = await deleteMyAccount('user-1');
    expect(result).toEqual({ deleted: true });
    expect(tx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'deleted-user-1@deleted.local',
          phone: null,
          status: 'DELETED',
        }),
      }),
    );
    expect(tx.session.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', status: 'ACTIVE' },
      data: { status: 'REVOKED' },
    });
  });

  it('schedules.service rejects updating/deleting another user schedule (BOLA)', async () => {
    vi.spyOn(prisma.schedule, 'findFirst').mockResolvedValue(null);

    await expect(updateSchedule('user-2', 'sched-owned-by-user-1', { category: 'Hack' })).rejects.toMatchObject({
      status: 404,
      code: 'RESOURCE_NOT_FOUND',
    });
    await expect(deleteSchedule('user-2', 'sched-owned-by-user-1')).rejects.toMatchObject({
      status: 404,
      code: 'RESOURCE_NOT_FOUND',
    });
  });

  it('auth.service maps duplicate email P2002 to 409 CONFLICT', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(null);
    vi.spyOn(prisma, '$transaction').mockRejectedValue({ code: 'P2002', meta: { target: ['email'] } });

    await expect(
      register({
        email: 'dup@example.com',
        password: 'password123',
        acceptTerms: true,
        acceptPrivacy: true,
        confirmAge18: true,
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'CONFLICT',
      message: 'An account with this email already exists. Please log in.',
    });
  });

  it('auth.service rejects DELETED users on login', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: 'u-1',
      email: 'deleted@example.com',
      status: 'DELETED',
      passwordHash: '$2a$10$abcdefghijklmnopqrstuv',
    });

    await expect(
      login({ email: 'deleted@example.com', password: 'password123' }),
    ).rejects.toMatchObject({
      status: 401,
      code: 'AUTH_REQUIRED',
    });
  });

  it('auth.service confirmRecovery revokes all active sessions', async () => {
    const rawToken = 'b'.repeat(64);
    vi.spyOn(prisma.passwordReset, 'findUnique').mockResolvedValue({
      id: 'rst-1',
      userId: 'user-1',
      tokenHash: hashToken(rawToken),
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: 'user-1', status: 'ACTIVE' },
    });
    const tx = {
      user: { update: vi.fn().mockResolvedValue({}) },
      passwordReset: {
        updateMany: vi
          .fn()
          .mockResolvedValueOnce({ count: 1 })
          .mockResolvedValueOnce({ count: 0 }),
      },
      session: { updateMany: vi.fn().mockResolvedValue({}) },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(tx));

    const result = await confirmRecovery({ token: rawToken, newPassword: 'newpassword123' });
    expect(result).toEqual({ reset: true });
    expect(tx.passwordReset.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'USED' }),
      }),
    );
    expect(tx.session.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', status: 'ACTIVE' },
      data: { status: 'REVOKED' },
    });
  });
});
