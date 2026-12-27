import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const app = require('../src/app');
const prisma = require('../src/lib/prisma');
const { listMatches, getMatchDetail, toSafeCandidatePreview } = require('../src/modules/matching/matching.service');
const { matchesQuerySchema, matchIdParamSchema } = require('../src/modules/matching/matching.validation');

const NOW = new Date();

function makeDbUser(id, overrides = {}) {
  return {
    id,
    email: `${id}@secret.example.com`,
    phone: '+919999999999',
    passwordHash: 'secret-hash',
    status: overrides.status || 'ACTIVE',
    profile: {
      displayName: overrides.displayName || `User ${id}`,
      occupationType: 'Engineer',
      bio: 'Quiet and tidy roommate.',
      visibility: overrides.visibility || 'PUBLIC',
      onboardingCompletedAt: NOW,
      freshnessUpdatedAt: NOW,
      moveWindowStart: new Date('2027-02-01T00:00:00.000Z'),
      moveWindowEnd: new Date('2027-02-15T00:00:00.000Z'),
      moveFlexibilityDays: 5,
      ...(overrides.profile || {}),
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
    schedules: overrides.schedules ?? [
      {
        category: 'Sleep',
        startTime: new Date('2027-01-01T17:30:00.000Z'),
        endTime: new Date('2027-01-02T01:30:00.000Z'),
        dayPattern: 'WEEKDAYS',
        timezone: 'Asia/Kolkata',
        approximate: true,
      },
    ],
  };
}

describe('Matching API protection & validation', () => {
  it('requires authentication on GET /api/v1/matches and /api/v1/matches/:id', async () => {
    const listRes = await request(app).get('/api/v1/matches');
    expect(listRes.status).toBe(401);
    expect(listRes.body.error.code).toBe('AUTH_REQUIRED');

    const detailRes = await request(app).get('/api/v1/matches/00000000-0000-0000-0000-000000000001');
    expect(detailRes.status).toBe(401);
    expect(detailRes.body.error.code).toBe('AUTH_REQUIRED');
  });

  it('validates pagination bounds and UUID params', () => {
    expect(matchesQuerySchema.safeParse({ limit: 51 }).success).toBe(false);
    expect(matchesQuerySchema.safeParse({ minScore: -1 }).success).toBe(false);
    expect(matchesQuerySchema.safeParse({ page: 2, limit: 10, includeConflicts: 'true' }).success).toBe(true);
    expect(matchIdParamSchema.safeParse({ id: 'invalid' }).success).toBe(false);
  });
});

describe('Matching service eligibility, privacy & pagination', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('strips email, phone, passwordHash, and exact schedule timestamps from previews', () => {
    const candidate = makeDbUser('cand-1');
    const preview = toSafeCandidatePreview(candidate, true);
    const json = JSON.stringify(preview);

    expect(preview.displayName).toBe('User cand-1');
    expect(json).not.toContain('secret.example.com');
    expect(json).not.toContain('9999999999');
    expect(json).not.toContain('secret-hash');
    expect(json).not.toContain('startTime');
    expect(json).not.toContain('endTime');
  });

  it('filters out blocked users, incomplete profiles, and must-have conflicts by default', async () => {
    const me = makeDbUser('u-me');
    const goodMatch = makeDbUser('u-good');
    const blockedMatch = makeDbUser('u-blocked');
    const conflictMatch = makeDbUser('u-conflict', {
      lifestylePreferences: [{ category: 'Smoking', level: 'MUST', value: 'yes' }],
    });
    const incompleteMatch = makeDbUser('u-incomplete', {
      profile: { displayName: null },
      lifestylePreferences: [],
      locationPreference: null,
      budgetPreference: null,
      schedules: [],
    });

    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(me);
    vi.spyOn(prisma.block, 'findMany').mockResolvedValue([
      { blockerId: 'u-me', blockedId: 'u-blocked' },
    ]);
    vi.spyOn(prisma.user, 'findMany').mockImplementation(async ({ where }) => {
      const notIn = where.id.notIn;
      return [goodMatch, blockedMatch, conflictMatch, incompleteMatch].filter(
        (u) => !notIn.includes(u.id),
      );
    });
    vi.spyOn(prisma.match, 'upsert').mockImplementation(async ({ create }) => ({
      id: `match-${create.userAId}-${create.userBId}`,
    }));
    vi.spyOn(prisma.connectionRequest, 'findMany').mockResolvedValue([]);

    const defaultRes = await listMatches('u-me', { page: 1, limit: 20 });
    expect(defaultRes.items.map((i) => i.candidate.userId)).toEqual(['u-good']);

    const withConflicts = await listMatches('u-me', { page: 1, limit: 20, includeConflicts: true });
    expect(withConflicts.items.map((i) => i.candidate.userId)).toEqual(['u-good', 'u-conflict']);
  });

  it('denies reading a blocked or unrelated user match detail', async () => {
    const me = makeDbUser('u-me');
    vi.spyOn(prisma.user, 'findUnique').mockImplementation(async ({ where }) => {
      if (where.id === 'u-me') return me;
      return makeDbUser(where.id);
    });
    vi.spyOn(prisma.block, 'findMany').mockResolvedValue([
      { blockerId: 'u-blocked', blockedId: 'u-me' },
    ]);
    vi.spyOn(prisma.match, 'findUnique').mockResolvedValue(null);
    vi.spyOn(prisma.connectionRequest, 'findMany').mockResolvedValue([]);

    await expect(getMatchDetail('u-me', 'u-blocked')).rejects.toMatchObject({
      status: 404,
      code: 'RESOURCE_NOT_FOUND',
    });

    vi.spyOn(prisma.match, 'findUnique').mockResolvedValue({
      id: 'match-other',
      userAId: 'u-other-1',
      userBId: 'u-other-2',
    });

    await expect(getMatchDetail('u-me', 'match-other')).rejects.toMatchObject({
      status: 404,
      code: 'RESOURCE_NOT_FOUND',
    });
  });
});

