import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const prisma = require('../src/lib/prisma');
const { scoreLifestyle, scoreBudget, SCORE_VERSION } = require('../src/modules/matching/scoring');
const { listMessages } = require('../src/modules/messaging/messaging.service');
const { canTransitionReport } = require('../src/modules/admin/admin.service');
const { declineGroupInvite, leaveGroup } = require('../src/modules/groups/groups.service');
const { submitReport } = require('../src/modules/safety/safety.service');
const { isValidUuid, parseCookies } = require('../src/realtime/socket');

describe('Audit upgrade regressions (Stages 1–6)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('uses scoring version v1.1 with case-insensitive lifestyle values and open-ended budgets', () => {
    expect(SCORE_VERSION).toBe('v1.1');

    const a = { lifestylePreferences: [{ category: 'Smoking', level: 'MUST', value: ' No ' }] };
    const b = { lifestylePreferences: [{ category: 'smoking', level: 'PREFERRED', value: 'no' }] };
    expect(scoreLifestyle(a, b).score).toBe(100);

    const open = { budgetPreference: { minMonthly: 10000, maxMonthly: null, currency: 'INR', period: 'MONTHLY' } };
    const bounded = { budgetPreference: { minMonthly: 12000, maxMonthly: 18000, currency: 'INR', period: 'MONTHLY' } };
    expect(scoreBudget(open, bounded).score).toBe(100);
  });

  it('fetches latest messages first on page 1 and returns them chronologically', async () => {
    vi.spyOn(prisma.conversation, 'findUnique').mockResolvedValue({
      id: 'conv-1',
      status: 'ACTIVE',
      connection: { senderId: 'u-1', recipientId: 'u-2', status: 'ACCEPTED' },
      members: [{ userId: 'u-1', leftAt: null }],
    });
    vi.spyOn(prisma.block, 'findFirst').mockResolvedValue(null);
    const findSpy = vi.spyOn(prisma.message, 'findMany').mockResolvedValue([
      { id: 'm-3', conversationId: 'conv-1', senderId: 'u-1', body: 'newest', moderationStatus: 'VISIBLE', createdAt: new Date(3000) },
      { id: 'm-2', conversationId: 'conv-1', senderId: 'u-2', body: 'older', moderationStatus: 'VISIBLE', createdAt: new Date(2000) },
    ]);
    vi.spyOn(prisma.message, 'count').mockResolvedValue(3);

    const res = await listMessages('u-1', 'conv-1', { page: 1, limit: 2 });
    expect(findSpy).toHaveBeenCalledWith(expect.objectContaining({ orderBy: { createdAt: 'desc' } }));
    expect(res.items.map((m) => m.id)).toEqual(['m-2', 'm-3']);
  });

  it('enforces report moderation state machine transitions', () => {
    expect(canTransitionReport('OPEN', 'REVIEWING')).toBe(true);
    expect(canTransitionReport('OPEN', 'RESOLVED')).toBe(true);
    expect(canTransitionReport('REVIEWING', 'DISMISSED')).toBe(true);
    expect(canTransitionReport('RESOLVED', 'REVIEWING')).toBe(false);
    expect(canTransitionReport('DISMISSED', 'RESOLVED')).toBe(false);
  });

  it('validates report targets exist before creating a report', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(null);
    await expect(
      submitReport('u-1', { targetType: 'USER', targetId: '00000000-0000-0000-0000-000000000099', category: 'Spam' }),
    ).rejects.toMatchObject({ status: 404, code: 'RESOURCE_NOT_FOUND' });

    vi.spyOn(prisma.message, 'findUnique').mockResolvedValue({
      id: 'msg-1',
      conversation: { members: [] },
    });
    await expect(
      submitReport('u-outsider', { targetType: 'MESSAGE', targetId: 'msg-1', category: 'Abuse' }),
    ).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });

  it('declines group invite and transfers ownership when OWNER leaves', async () => {
    vi.spyOn(prisma.groupMember, 'findUnique').mockResolvedValue({ groupId: 'g-1', userId: 'u-2', status: 'INVITED' });
    const declineUpdate = vi.spyOn(prisma.groupMember, 'update').mockResolvedValue({});
    expect(await declineGroupInvite('u-2', 'g-1')).toEqual({ declined: true });
    expect(declineUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'DECLINED' }) }));

    vi.spyOn(prisma.groupMember, 'findUnique').mockResolvedValue({ groupId: 'g-1', userId: 'u-owner', status: 'ACTIVE', role: 'OWNER' });
    vi.spyOn(prisma.groupMember, 'findMany').mockResolvedValue([{ userId: 'u-next', role: 'MEMBER', status: 'ACTIVE' }]);
    const transferSpy = vi.spyOn(prisma.groupMember, 'update').mockResolvedValue({});
    await leaveGroup('u-owner', 'g-1');
    expect(transferSpy).toHaveBeenCalledWith(expect.objectContaining({
      where: { groupId_userId: { groupId: 'g-1', userId: 'u-next' } },
      data: { role: 'OWNER' },
    }));
  });

  it('safely handles malformed cookies and validates UUIDs on sockets', () => {
    expect(parseCookies('bad=%E0%A4%A; rm_session=ok')).toEqual({ bad: '%E0%A4%A', rm_session: 'ok' });
    expect(isValidUuid('00000000-0000-0000-0000-000000000001')).toBe(true);
    expect(isValidUuid('not-a-uuid')).toBe(false);
  });

  it('scores private smoking preference while hiding category name from explanation text', () => {
    const a = { lifestylePreferences: [{ category: 'Smoking', level: 'MUST', value: { choice: 'no', private: true } }] };
    const b = { lifestylePreferences: [{ category: 'Smoking', level: 'PREFERRED', value: 'yes' }] };
    const res = scoreLifestyle(a, b);
    expect(res.score).toBe(0);
    expect(res.mustHaveConflicts.length).toBe(1);
    expect(JSON.stringify(res).toLowerCase()).not.toContain('smoking');
  });
});
