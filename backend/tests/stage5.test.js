import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const app = require('../src/app');
const prisma = require('../src/lib/prisma');
const { requireRole } = require('../src/middleware/auth');
const {
  calculateGroupPairwise,
  getGroupDetail,
  joinGroup,
  leaveGroup,
} = require('../src/modules/groups/groups.service');
const { blockUser, submitReport } = require('../src/modules/safety/safety.service');
const { applyReportAction } = require('../src/modules/admin/admin.service');

const NOW = new Date();

function makeMember(id, overrides = {}) {
  return {
    userId: id,
    role: overrides.role || 'MEMBER',
    status: overrides.status || 'ACTIVE',
    joinedAt: NOW,
    user: {
      id,
      profile: {
        displayName: overrides.displayName || id,
        visibility: 'PUBLIC',
        freshnessUpdatedAt: NOW,
        moveWindowStart: new Date('2027-02-01T00:00:00.000Z'),
        moveWindowEnd: new Date('2027-02-15T00:00:00.000Z'),
        moveFlexibilityDays: 5,
      },
      lifestylePreferences: overrides.lifestylePreferences ?? [
        { category: 'Smoking', level: 'MUST', value: 'no' },
      ],
      locationPreference: overrides.locationPreference ?? {
        cityId: 'Bengaluru',
        areaId: 'Indiranagar',
        level: 'PREFERRED',
      },
      budgetPreference: overrides.budgetPreference ?? {
        minMonthly: 12000,
        maxMonthly: 18000,
        currency: 'INR',
        period: 'MONTHLY',
      },
      schedules: [],
    },
  };
}

describe('Stage 5 route protection (401 without session)', () => {
  it.each([
    ['get', '/api/v1/groups'],
    ['post', '/api/v1/groups'],
    ['get', '/api/v1/groups/00000000-0000-0000-0000-000000000001'],
    ['post', '/api/v1/groups/00000000-0000-0000-0000-000000000001/invites'],
    ['post', '/api/v1/groups/00000000-0000-0000-0000-000000000001/join'],
    ['post', '/api/v1/groups/00000000-0000-0000-0000-000000000001/leave'],
    ['get', '/api/v1/blocks'],
    ['post', '/api/v1/blocks'],
    ['delete', '/api/v1/blocks/00000000-0000-0000-0000-000000000001'],
    ['get', '/api/v1/reports/mine'],
    ['post', '/api/v1/reports'],
    ['get', '/api/v1/admin/reports'],
    ['post', '/api/v1/admin/reports/00000000-0000-0000-0000-000000000001/action'],
    ['get', '/api/v1/admin/audit-logs'],
  ])('returns AUTH_REQUIRED for %s %s', async (method, path) => {
    const res = await request(app)[method](path);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('AUTH_REQUIRED');
  });
});

describe('Groups pairwise scoring & membership isolation (BR-08 / PRD-AC-06 / TR-011)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('calculates all n(n-1)/2 unique pairs and surfaces lowest pair and conflicts', () => {
    const m1 = makeMember('u-1', { displayName: 'Aarav' });
    const m2 = makeMember('u-2', { displayName: 'Diya' });
    const m3 = makeMember('u-3', {
      displayName: 'Kabir',
      lifestylePreferences: [{ category: 'Smoking', level: 'MUST', value: 'yes' }],
    });

    const result = calculateGroupPairwise([m1, m2, m3], { now: NOW });
    expect(result.memberCount).toBe(3);
    expect(result.expectedPairCount).toBe(3);
    expect(result.pairs.length).toBe(3);
    expect(result.hasCriticalConflicts).toBe(true);
    expect(result.criticalConflicts.length).toBe(2);
    expect(result.lowestPair.score).toBeLessThan(100);
  });

  it('denies access to group details for non-members and LEFT members', async () => {
    vi.spyOn(prisma.group, 'findUnique').mockResolvedValue({
      id: 'g-1',
      members: [
        makeMember('u-owner', { role: 'OWNER', status: 'ACTIVE' }),
        makeMember('u-former', { role: 'MEMBER', status: 'LEFT' }),
        makeMember('u-invited', { role: 'MEMBER', status: 'INVITED' }),
      ],
    });

    await expect(getGroupDetail('u-outsider', 'g-1')).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    await expect(getGroupDetail('u-former', 'g-1')).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    await expect(getGroupDetail('u-invited', 'g-1')).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });

  it('requires explicit invitation to join and enforces maxMembers', async () => {
    const txNoInvite = {
      group: {
        findUnique: vi.fn().mockResolvedValue({ id: 'g-1', status: 'ACTIVE', maxMembers: 2, members: [] }),
      },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(txNoInvite));
    await expect(joinGroup('u-uninvited', 'g-1')).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });

    const txFull = {
      group: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'g-1',
          status: 'ACTIVE',
          maxMembers: 2,
          members: [
            { userId: 'u-1', status: 'ACTIVE' },
            { userId: 'u-2', status: 'ACTIVE' },
            { userId: 'u-3', status: 'INVITED' },
          ],
        }),
      },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(txFull));
    await expect(joinGroup('u-3', 'g-1')).rejects.toMatchObject({ status: 409, code: 'CONFLICT' });
  });

  it('marks member LEFT when leaving group', async () => {
    vi.spyOn(prisma.groupMember, 'findUnique').mockResolvedValue({ groupId: 'g-1', userId: 'u-2', status: 'ACTIVE', role: 'MEMBER' });
    const updateSpy = vi.spyOn(prisma.groupMember, 'update').mockResolvedValue({});
    vi.spyOn(prisma.groupMember, 'findMany').mockResolvedValue([{ userId: 'u-owner', role: 'OWNER', status: 'ACTIVE' }]);

    const res = await leaveGroup('u-2', 'g-1');
    expect(res).toEqual({ left: true });
    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'LEFT' }),
      }),
    );
  });
});

describe('Safety, RBAC & audit trail (BR-07 / PRD-AC-08 / TR-013)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects self-block and self-report', async () => {
    await expect(blockUser('u-1', { blockedId: 'u-1' })).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
    });
    await expect(
      submitReport('u-1', { targetType: 'USER', targetId: 'u-1', category: 'Spam' }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  });

  it('revokes connections, closes conversations, revokes contact shares, and logs audit on block', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({ id: 'u-2', status: 'ACTIVE' });
    const tx = {
      block: { upsert: vi.fn().mockResolvedValue({ id: 'blk-1', blockerId: 'u-1', blockedId: 'u-2' }) },
      connectionRequest: {
        findMany: vi.fn().mockResolvedValue([{ id: 'conn-1', conversation: { id: 'conv-1' } }]),
        update: vi.fn().mockResolvedValue({}),
      },
      contactShare: { updateMany: vi.fn().mockResolvedValue({}) },
      conversation: { update: vi.fn().mockResolvedValue({}) },
      conversationMember: { updateMany: vi.fn().mockResolvedValue({}) },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(tx));

    const res = await blockUser('u-1', { blockedId: 'u-2' });
    expect(res.block.id).toBe('blk-1');
    expect(tx.connectionRequest.update).toHaveBeenCalledTimes(1);
    expect(tx.conversation.update).toHaveBeenCalledWith({
      where: { id: 'conv-1' },
      data: { status: 'CLOSED' },
    });
    expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
  });

  it('enforces RBAC deny-by-default with requireRole', () => {
    const middleware = requireRole(['MODERATOR', 'ADMIN']);

    let captured = null;
    middleware({ user: { role: 'USER' } }, {}, (err) => {
      captured = err;
    });
    expect(captured).toMatchObject({ status: 403, code: 'FORBIDDEN' });

    let allowedErr = undefined;
    middleware({ user: { role: 'MODERATOR' } }, {}, (err) => {
      allowedErr = err;
    });
    expect(allowedErr).toBeUndefined();
  });

  it('removes reported message and records audit log on moderator action', async () => {
    const tx = {
      report: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'rep-1',
          targetType: 'MESSAGE',
          targetId: 'msg-1',
          resolutionNote: null,
        }),
        update: vi.fn().mockResolvedValue({ id: 'rep-1', status: 'RESOLVED' }),
      },
      message: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(tx));

    const res = await applyReportAction('mod-1', 'rep-1', {
      status: 'RESOLVED',
      resolutionNote: 'Confirmed harassment',
      messageModerationStatus: 'REMOVED',
    });
    expect(res.report.status).toBe('RESOLVED');
    expect(tx.message.updateMany).toHaveBeenCalledWith({
      where: { id: 'msg-1' },
      data: { moderationStatus: 'REMOVED' },
    });
    expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
  });
});

