import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { compareSchedules, classifyCategory } = require('../src/modules/schedules/scheduleCompatibility');
const { scoreSchedule } = require('../src/modules/matching/scoring');

describe('Schedule compatibility engine (Stage 6)', () => {
  it('classifies activity categories accurately', () => {
    expect(classifyCategory('Sleep')).toBe('sleep');
    expect(classifyCategory('Work from home')).toBe('wfh');
    expect(classifyCategory('College')).toBe('work');
    expect(classifyCategory('Study')).toBe('work');
    expect(classifyCategory('Exercise')).toBe('active');
    expect(classifyCategory('Quiet hours')).toBe('quiet');
    expect(classifyCategory('Personal time')).toBe('personal');
  });

  it('aligns identical overnight sleep and work routines across timezones', () => {
    const a = [
      { category: 'Sleep', startTime: '2027-01-04T17:30:00.000Z', endTime: '2027-01-05T01:30:00.000Z', dayPattern: 'WEEKDAYS', timezone: 'Asia/Kolkata' },
      { category: 'Work', startTime: '2027-01-04T04:00:00.000Z', endTime: '2027-01-04T12:00:00.000Z', dayPattern: 'WEEKDAYS', timezone: 'Asia/Kolkata' },
    ];
    const b = [
      { category: 'Sleep', startTime: '2027-01-04T17:30:00.000Z', endTime: '2027-01-05T01:30:00.000Z', dayPattern: 'WEEKDAYS', timezone: 'UTC' },
      { category: 'Work', startTime: '2027-01-04T04:00:00.000Z', endTime: '2027-01-04T12:00:00.000Z', dayPattern: 'WEEKDAYS', timezone: 'UTC' },
    ];

    const res = compareSchedules(a, b, { displayTimezone: 'Asia/Kolkata' });
    expect(res.sleepScore).toBe(100);
    expect(res.workScore).toBe(100);
    expect(res.quietScore).toBe(100);
    expect(res.overallScore).toBe(100);
    expect(res.conflictHours).toBe(0);
    expect(res.sharedFreeHours).toBe(88); // 168 - 5*(8+8)
    expect(res.weeklyGrid.MON.length).toBe(24);
  });

  it('detects quiet/sleep vs active conflicts (night owl vs early riser)', () => {
    const earlyRiser = [
      { category: 'Sleep', startTime: '2027-01-04T16:30:00.000Z', endTime: '2027-01-05T00:30:00.000Z', dayPattern: 'WEEKDAYS', timezone: 'UTC' },
    ];
    const nightOwlActive = [
      { category: 'Sleep', startTime: '2027-01-04T21:30:00.000Z', endTime: '2027-01-05T05:30:00.000Z', dayPattern: 'WEEKDAYS', timezone: 'UTC' },
      { category: 'Exercise', startTime: '2027-01-04T17:00:00.000Z', endTime: '2027-01-04T19:00:00.000Z', dayPattern: 'WEEKDAYS', timezone: 'UTC' },
    ];

    const res = compareSchedules(earlyRiser, nightOwlActive, { displayTimezone: 'UTC' });
    expect(res.sleepScore).toBeLessThan(40);
    expect(res.conflictHours).toBeGreaterThanOrEqual(10); // 2h * 5 weekdays
    expect(res.conflicts.length).toBeGreaterThan(0);
    expect(JSON.stringify(res)).not.toContain('17:00:00');
  });

  it('merges overlapping schedule blocks for the same user without double counting', () => {
    const overlapping = [
      { category: 'Work', startTime: '2027-01-04T09:00:00.000Z', endTime: '2027-01-04T13:00:00.000Z', dayPattern: 'WEEKDAYS', timezone: 'UTC' },
      { category: 'Study', startTime: '2027-01-04T11:00:00.000Z', endTime: '2027-01-04T15:00:00.000Z', dayPattern: 'WEEKDAYS', timezone: 'UTC' },
    ];
    const single = [
      { category: 'Work', startTime: '2027-01-04T09:00:00.000Z', endTime: '2027-01-04T15:00:00.000Z', dayPattern: 'WEEKDAYS', timezone: 'UTC' },
    ];
    const res = compareSchedules(overlapping, single, { displayTimezone: 'UTC' });
    expect(res.workScore).toBe(100);
    expect(res.sharedFreeHours).toBe(138); // 168 - 5*6
  });

  it('excludes HIDDEN schedules from matching score calculation', () => {
    const a = {
      profile: { scheduleVisibility: 'HIDDEN' },
      schedules: [{ category: 'Sleep', startTime: '2027-01-04T17:30:00.000Z', endTime: '2027-01-05T01:30:00.000Z', dayPattern: 'WEEKDAYS', timezone: 'UTC' }],
    };
    const b = {
      profile: { scheduleVisibility: 'SUMMARY' },
      schedules: [{ category: 'Sleep', startTime: '2027-01-04T17:30:00.000Z', endTime: '2027-01-05T01:30:00.000Z', dayPattern: 'WEEKDAYS', timezone: 'UTC' }],
    };
    const res = scoreSchedule(a, b);
    expect(res.score).toBeNull();
    expect(res.status).toBe('UNKNOWN');
  });
});
