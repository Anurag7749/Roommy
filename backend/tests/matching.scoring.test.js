import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const {
  SCORE_VERSION,
  STALE_WEIGHT_FACTOR,
  intervalOverlap,
  scoreLifestyle,
  scoreSchedule,
  scoreLocation,
  scoreBudget,
  scoreMoveTimeline,
  calculateCompatibility,
} = require('../src/modules/matching/scoring');

const FRESH_DATE = new Date('2027-01-15T00:00:00.000Z');
const STALE_DATE = new Date('2026-06-01T00:00:00.000Z');

function makeUser(overrides = {}) {
  return {
    id: overrides.id || 'u-a',
    status: 'ACTIVE',
    profile: {
      displayName: 'Test User',
      visibility: 'PUBLIC',
      freshnessUpdatedAt: FRESH_DATE,
      moveWindowStart: new Date('2027-02-01T00:00:00.000Z'),
      moveWindowEnd: new Date('2027-02-15T00:00:00.000Z'),
      moveFlexibilityDays: 5,
      ...(overrides.profile || {}),
    },
    lifestylePreferences: overrides.lifestylePreferences ?? [],
    locationPreference: overrides.locationPreference ?? null,
    budgetPreference: overrides.budgetPreference ?? null,
    schedules: overrides.schedules ?? [],
  };
}

describe('Matching scoring engine (deterministic, TR-007 / TR-008 / BR-04)', () => {
  it('calculates exact interval overlap', () => {
    expect(intervalOverlap(0, 10, 5, 15)).toBe(5);
    expect(intervalOverlap(0, 5, 10, 15)).toBe(0);
    expect(intervalOverlap(2, 8, 3, 6)).toBe(3);
  });

  it('produces identical deterministic score for the same input and version', () => {
    const a = makeUser({
      id: 'u-1',
      lifestylePreferences: [{ category: 'Cleanliness', level: 'MUST', value: 'high' }],
      locationPreference: { cityId: 'Bengaluru', areaId: 'Indiranagar', level: 'MUST' },
      budgetPreference: { minMonthly: 10000, maxMonthly: 15000, currency: 'INR', period: 'MONTHLY' },
      schedules: [
        {
          category: 'Sleep',
          startTime: '2027-01-01T17:30:00.000Z', // 23:00 IST
          endTime: '2027-01-02T01:30:00.000Z',   // 07:00 IST
          dayPattern: 'WEEKDAYS',
          timezone: 'Asia/Kolkata',
        },
      ],
    });
    const b = makeUser({
      id: 'u-2',
      lifestylePreferences: [{ category: 'cleanliness', level: 'PREFERRED', value: 'high' }],
      locationPreference: { cityId: 'bengaluru', areaId: 'indiranagar', level: 'PREFERRED' },
      budgetPreference: { minMonthly: 10000, maxMonthly: 15000, currency: 'INR', period: 'MONTHLY' },
      schedules: [
        {
          category: 'sleep',
          startTime: '2027-01-01T17:30:00.000Z',
          endTime: '2027-01-02T01:30:00.000Z',
          dayPattern: 'WEEKDAYS',
          timezone: 'UTC',
        },
      ],
    });

    const first = calculateCompatibility(a, b, { now: FRESH_DATE });
    const second = calculateCompatibility(a, b, { now: FRESH_DATE });

    expect(first).toEqual(second);
    expect(first.score).toBe(100);
    expect(first.coverage).toBe(100);
    expect(first.scoreVersion).toBe(SCORE_VERSION);
    expect(first.isStale).toBe(false);
    expect(first.mustHaveConflicts).toEqual([]);
  });

  it('never treats missing data as 100 and reports accurate coverage', () => {
    const a = makeUser({ id: 'u-1', profile: { moveWindowStart: null, moveWindowEnd: null } });
    const b = makeUser({ id: 'u-2', profile: { moveWindowStart: null, moveWindowEnd: null } });

    const res = calculateCompatibility(a, b, { now: FRESH_DATE });
    expect(res.score).toBeNull();
    expect(res.coverage).toBe(0);
    expect(res.categoryScores).toEqual({
      lifestyle: null,
      schedule: null,
      location: null,
      budget: null,
      moveTimeline: null,
    });
    expect(res.unknowns.length).toBeGreaterThanOrEqual(5);
  });

  it('down-weights and flags stale profiles (>90 days)', () => {
    const a = makeUser({
      id: 'u-1',
      locationPreference: { cityId: 'Bengaluru', areaId: 'Koramangala', level: 'PREFERRED' },
    });
    const b = makeUser({
      id: 'u-2',
      profile: { freshnessUpdatedAt: STALE_DATE },
      locationPreference: { cityId: 'Bengaluru', areaId: 'Koramangala', level: 'PREFERRED' },
    });

    const res = calculateCompatibility(a, b, { now: FRESH_DATE });
    expect(res.isStale).toBe(true);
    expect(res.freshnessFactor).toBe(STALE_WEIGHT_FACTOR);
    expect(res.score).toBe(70); // 100 * 0.7
    expect(res.coverage).toBe(25); // location (15%) + moveTimeline (10%)
  });

  it('aligns overnight schedule blocks across different IANA timezones', () => {
    const a = makeUser({
      schedules: [
        {
          category: 'Sleep',
          startTime: '2027-01-01T16:30:00.000Z', // 22:00 IST
          endTime: '2027-01-02T00:30:00.000Z',   // 06:00 IST next day
          dayPattern: 'WEEKDAYS',
          timezone: 'Asia/Kolkata',
        },
      ],
    });
    const b = makeUser({
      schedules: [
        {
          category: 'Sleep',
          startTime: '2027-01-01T16:30:00.000Z',
          endTime: '2027-01-02T00:30:00.000Z',
          dayPattern: 'WEEKDAYS',
          timezone: 'UTC',
        },
      ],
    });
    const c = makeUser({
      schedules: [
        {
          category: 'Sleep',
          startTime: '2027-01-01T08:00:00.000Z',
          endTime: '2027-01-01T16:00:00.000Z',
          dayPattern: 'WEEKDAYS',
          timezone: 'UTC',
        },
      ],
    });

    expect(scoreSchedule(a, b).score).toBe(100);
    expect(scoreSchedule(a, c).score).toBe(0);
  });

  it('handles dayPattern WEEKDAYS vs WEEKENDS cleanly', () => {
    const a = makeUser({
      schedules: [
        {
          category: 'Quiet hours',
          startTime: '2027-01-04T20:00:00.000Z',
          endTime: '2027-01-05T02:00:00.000Z',
          dayPattern: 'WEEKDAYS',
          timezone: 'UTC',
        },
      ],
    });
    const b = makeUser({
      schedules: [
        {
          category: 'Quiet hours',
          startTime: '2027-01-02T20:00:00.000Z',
          endTime: '2027-01-03T02:00:00.000Z',
          dayPattern: 'WEEKENDS',
          timezone: 'UTC',
        },
      ],
    });

    expect(scoreSchedule(a, b).score).toBe(0);
  });

  it('flags lifestyle must-have conflicts and differentiates preferred/flexible mismatches', () => {
    const a = makeUser({
      lifestylePreferences: [{ category: 'Smoking', level: 'MUST', value: 'no' }],
    });
    const b = makeUser({
      lifestylePreferences: [{ category: 'Smoking', level: 'FLEXIBLE', value: 'yes' }],
    });

    const mustRes = scoreLifestyle(a, b);
    expect(mustRes.score).toBe(0);
    expect(mustRes.mustHaveConflicts.length).toBe(1);

    const c = makeUser({
      lifestylePreferences: [{ category: 'Guests', level: 'PREFERRED', value: 'rare' }],
    });
    const d = makeUser({
      lifestylePreferences: [{ category: 'Guests', level: 'FLEXIBLE', value: 'frequent' }],
    });
    const prefRes = scoreLifestyle(c, d);
    expect(prefRes.score).toBe(30);
    expect(prefRes.mustHaveConflicts).toEqual([]);
  });

  it('scores budget intervals and treats currency mismatch as UNKNOWN', () => {
    const a = makeUser({ budgetPreference: { minMonthly: 10000, maxMonthly: 20000, currency: 'INR', period: 'MONTHLY' } });
    const b = makeUser({ budgetPreference: { minMonthly: 15000, maxMonthly: 25000, currency: 'INR', period: 'MONTHLY' } });
    const c = makeUser({ budgetPreference: { minMonthly: 10000, maxMonthly: 20000, currency: 'USD', period: 'MONTHLY' } });
    const d = makeUser({ budgetPreference: { minMonthly: 0, maxMonthly: 0, currency: 'INR', period: 'MONTHLY' } });

    expect(scoreBudget(a, b).score).toBeCloseTo(33.33, 1); // overlap 5k / union 15k
    expect(scoreBudget(a, c).score).toBeNull();
    expect(scoreBudget(a, c).status).toBe('UNKNOWN');
    expect(scoreBudget(d, d).score).toBe(100);
  });

  it('scores location broad area and flags MUST city/area conflicts', () => {
    const a = makeUser({ locationPreference: { cityId: 'Bengaluru', areaId: 'Indiranagar', level: 'MUST' } });
    const b = makeUser({ locationPreference: { cityId: 'Bengaluru', areaId: 'Koramangala', level: 'FLEXIBLE' } });
    const c = makeUser({ locationPreference: { cityId: 'Pune', areaId: 'Baner', level: 'FLEXIBLE' } });
    const d = makeUser({ locationPreference: { cityId: 'Bengaluru', areaId: null, level: 'FLEXIBLE' } });

    expect(scoreLocation(a, b).score).toBe(25);
    expect(scoreLocation(a, b).mustHaveConflicts.length).toBe(1);
    expect(scoreLocation(a, c).score).toBe(0);
    expect(scoreLocation(a, c).mustHaveConflicts.length).toBe(1);
    expect(scoreLocation(a, d).score).toBe(60);
  });

  it('scores move timeline with flexibility expansion and 60-day decay', () => {
    const a = makeUser({
      profile: {
        moveWindowStart: new Date('2027-02-01T00:00:00.000Z'),
        moveWindowEnd: new Date('2027-02-05T00:00:00.000Z'),
        moveFlexibilityDays: 10,
      },
    });
    const b = makeUser({
      profile: {
        moveWindowStart: new Date('2027-02-12T00:00:00.000Z'),
        moveWindowEnd: new Date('2027-02-15T00:00:00.000Z'),
        moveFlexibilityDays: 0,
      },
    });
    const c = makeUser({
      profile: {
        moveWindowStart: new Date('2027-03-17T00:00:00.000Z'), // 30 days after Feb 15
        moveWindowEnd: new Date('2027-03-20T00:00:00.000Z'),
        moveFlexibilityDays: 0,
      },
    });

    expect(scoreMoveTimeline(a, b).score).toBe(100);
    expect(scoreMoveTimeline(a, c).score).toBe(50);
  });

  it('never uses prohibited claims like "perfect roommate" or "safe match"', () => {
    const a = makeUser({
      locationPreference: { cityId: 'Bengaluru', areaId: 'HSR', level: 'MUST' },
      budgetPreference: { minMonthly: 12000, maxMonthly: 18000, currency: 'INR', period: 'MONTHLY' },
    });
    const res = calculateCompatibility(a, a, { now: FRESH_DATE });
    const text = JSON.stringify(res).toLowerCase();
    expect(text).not.toContain('perfect roommate');
    expect(text).not.toContain('safe match');
  });
});

