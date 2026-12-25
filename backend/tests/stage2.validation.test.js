import { describe, it, expect } from 'vitest';
import { updateProfileSchema } from '../src/modules/profile/profile.validation';
import { updatePreferencesSchema } from '../src/modules/preferences/preferences.validation';
import {
  createScheduleSchema,
  updateScheduleSchema,
  scheduleIdParamSchema,
} from '../src/modules/schedules/schedules.validation';

describe('Stage 2 validation schemas', () => {
  it('accepts valid profile updates including pause/resume status', () => {
    expect(updateProfileSchema.safeParse({ displayName: 'Aarav', visibility: 'PRIVATE' }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ status: 'PAUSED' }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ status: 'DELETED' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({}).success).toBe(false);
  });

  it('rejects minMonthly > maxMonthly in budget preferences', () => {
    const res = updatePreferencesSchema.safeParse({
      budgetPreference: { minMonthly: 20000, maxMonthly: 10000 },
    });
    expect(res.success).toBe(false);
  });

  it('accepts zero budget values and expense assumptions', () => {
    const res = updatePreferencesSchema.safeParse({
      budgetPreference: {
        minMonthly: 0,
        maxMonthly: 15000,
        currency: 'inr',
        expenseAssumptions: 'Utilities included',
      },
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.budgetPreference.currency).toBe('INR');
      expect(res.data.budgetPreference.minMonthly).toBe(0);
    }
  });

  it('rejects moveWindowEnd before moveWindowStart', () => {
    const res = updatePreferencesSchema.safeParse({
      movePreference: {
        moveWindowStart: '2027-02-10',
        moveWindowEnd: '2027-02-01',
      },
    });
    expect(res.success).toBe(false);
  });

  it('validates schedule IANA timezone, ISO offset, and ordering', () => {
    expect(
      createScheduleSchema.safeParse({
        category: 'Sleep',
        startTime: '2027-01-01T22:00:00.000Z',
        endTime: '2027-01-02T06:00:00.000Z',
        timezone: 'Asia/Kolkata',
      }).success,
    ).toBe(true);

    expect(
      createScheduleSchema.safeParse({
        category: 'Sleep',
        startTime: '2027-01-01T22:00',
        endTime: '2027-01-02T06:00',
        timezone: 'Asia/Kolkata',
      }).success,
    ).toBe(false);

    expect(
      createScheduleSchema.safeParse({
        category: 'Sleep',
        startTime: '2027-01-01T22:00:00.000Z',
        endTime: '2027-01-02T06:00:00.000Z',
        timezone: 'Mars/Olympus',
      }).success,
    ).toBe(false);

    expect(
      updateScheduleSchema.safeParse({
        startTime: '2027-01-02T08:00:00.000Z',
        endTime: '2027-01-02T06:00:00.000Z',
      }).success,
    ).toBe(false);

    expect(scheduleIdParamSchema.safeParse({ id: 'not-a-uuid' }).success).toBe(false);
    expect(scheduleIdParamSchema.safeParse({ id: '00000000-0000-0000-0000-000000000001' }).success).toBe(true);
  });
});

