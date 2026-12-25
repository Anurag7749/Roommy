import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const {
  DEFAULT_WEIGHTS,
  normalizeWeights,
  getConfiguredWeights,
} = require('../src/modules/matching/weights');
const {
  scoreLocation,
  calculateCompatibility,
} = require('../src/modules/matching/scoring');

describe('Stage 7 configurable matching weights & explainability', () => {
  it('defaults to the initial hypothesis weights summing to 1.0', () => {
    expect(DEFAULT_WEIGHTS).toEqual({
      lifestyle: 0.35,
      schedule: 0.25,
      location: 0.15,
      budget: 0.15,
      moveTimeline: 0.1,
    });
    const sum = Object.values(DEFAULT_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1.0, 5);
  });

  it('normalizes custom weights from env or options without rewriting engine', () => {
    const custom = getConfiguredWeights({
      MATCH_WEIGHT_LIFESTYLE: '50',
      MATCH_WEIGHT_SCHEDULE: '30',
      MATCH_WEIGHT_LOCATION: '10',
      MATCH_WEIGHT_BUDGET: '5',
      MATCH_WEIGHT_MOVE_TIMELINE: '5',
    });
    expect(custom.lifestyle).toBeCloseTo(0.5, 4);
    expect(custom.schedule).toBeCloseTo(0.3, 4);
    expect(custom.location).toBeCloseTo(0.1, 4);
    expect(custom.budget).toBeCloseTo(0.05, 4);
    expect(custom.moveTimeline).toBeCloseTo(0.05, 4);

    // Zero/invalid weights fall back safely
    expect(normalizeWeights({ lifestyle: 0, schedule: 0, location: 0, budget: 0, moveTimeline: 0 })).toEqual(DEFAULT_WEIGHTS);
  });

  it('matches overlapping multi-locality broad areas', () => {
    const a = { locationPreference: { cityId: 'Bengaluru', areaId: 'Indiranagar, Koramangala', level: 'PREFERRED' } };
    const b = { locationPreference: { cityId: 'Bengaluru', areaId: 'Koramangala, HSR Layout', level: 'PREFERRED' } };
    const res = scoreLocation(a, b);
    expect(res.score).toBe(100);
    expect(res.alignments[0].toLowerCase()).toContain('koramangala');
  });

  it('produces sharedPreferences, whyYouMatch, and thingsToDiscuss without leaking private traits', () => {
    const now = new Date('2027-01-15T00:00:00.000Z');
    const a = {
      profile: { freshnessUpdatedAt: now, moveWindowStart: '2027-02-01', moveWindowEnd: '2027-02-20', moveFlexibilityDays: 5 },
      lifestylePreferences: [
        { category: 'Cleanliness', level: 'PREFERRED', value: 'high' },
        { category: 'Smoking', level: 'MUST', value: { choice: 'no', private: true } },
        { category: 'Guests', level: 'PREFERRED', value: 'rare' },
      ],
      locationPreference: { cityId: 'Bengaluru', areaId: 'Indiranagar', level: 'PREFERRED' },
      budgetPreference: { minMonthly: 12000, maxMonthly: 18000, currency: 'INR', period: 'MONTHLY' },
      schedules: [],
    };
    const b = {
      profile: { freshnessUpdatedAt: now, moveWindowStart: '2027-02-05', moveWindowEnd: '2027-02-25', moveFlexibilityDays: 5 },
      lifestylePreferences: [
        { category: 'Cleanliness', level: 'PREFERRED', value: 'high' },
        { category: 'Smoking', level: 'MUST', value: 'no' },
        { category: 'Guests', level: 'PREFERRED', value: 'frequent' },
      ],
      locationPreference: { cityId: 'Bengaluru', areaId: 'Indiranagar', level: 'PREFERRED' },
      budgetPreference: { minMonthly: 13000, maxMonthly: 19000, currency: 'INR', period: 'MONTHLY' },
      schedules: [],
    };

    const res = calculateCompatibility(a, b, { now });
    expect(res.sharedPreferences).toContain('Cleanliness: high');
    expect(JSON.stringify(res.sharedPreferences).toLowerCase()).not.toContain('smoking');
    expect(res.whyYouMatch.length).toBeGreaterThan(0);
    expect(res.thingsToDiscuss.length).toBeGreaterThan(0);
    expect(res.score).toBeGreaterThan(70);

    // Verify custom weight override shifts final score dynamically
    const heavyLocation = calculateCompatibility(a, b, {
      now,
      weights: { lifestyle: 0, schedule: 0, location: 1, budget: 0, moveTimeline: 0 },
    });
    expect(heavyLocation.score).toBe(100);
  });
});
