const {
  WEEK_MINUTES,
  expandBlockToWeeklyUtc,
  intervalOverlap,
  mergeIntervals,
  totalIntervalLength,
} = require('../matching/scoring');

const DAY_KEYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const DISPLAY_DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

function classifyCategory(category) {
  const c = String(category || '').trim().toLowerCase();
  if (c.includes('sleep') || c.includes('rest')) return 'sleep';
  if (c.includes('quiet')) return 'quiet';
  if (c.includes('work from home') || c === 'wfh' || c.includes('remote')) return 'wfh';
  if (c.includes('work') || c.includes('office') || c.includes('job') || c.includes('college') || c.includes('study') || c.includes('class')) {
    return 'work';
  }
  if (c.includes('exercise') || c.includes('gym') || c.includes('workout') || c.includes('sport')) return 'active';
  if (c.includes('personal')) return 'personal';
  return 'other';
}

function collectIntervals(schedules, predicate = () => true) {
  const list = [];
  for (const block of schedules || []) {
    if (!predicate(block)) continue;
    list.push(...expandBlockToWeeklyUtc(block));
  }
  return mergeIntervals(list);
}

function complementIntervals(mergedBusy) {
  if (!mergedBusy.length) return [[0, WEEK_MINUTES]];
  const free = [];
  let cursor = 0;
  for (const [start, end] of mergedBusy) {
    if (start > cursor) {
      free.push([cursor, start]);
    }
    cursor = Math.max(cursor, end);
  }
  if (cursor < WEEK_MINUTES) {
    free.push([cursor, WEEK_MINUTES]);
  }
  return free;
}

function intersectIntervalSets(setA, setB) {
  const out = [];
  for (const [aStart, aEnd] of setA) {
    for (const [bStart, bEnd] of setB) {
      const start = Math.max(aStart, bStart);
      const end = Math.min(aEnd, bEnd);
      if (end > start) out.push([start, end]);
    }
  }
  return mergeIntervals(out);
}

function overlapMinutes(setA, setB) {
  let sum = 0;
  for (const [aStart, aEnd] of setA) {
    for (const [bStart, bEnd] of setB) {
      sum += intervalOverlap(aStart, aEnd, bStart, bEnd);
    }
  }
  return sum;
}

function jaccardScore(setA, setB) {
  const totalA = totalIntervalLength(setA);
  const totalB = totalIntervalLength(setB);
  if (totalA === 0 || totalB === 0) return null;
  const ov = overlapMinutes(setA, setB);
  const union = totalA + totalB - ov;
  return union > 0 ? Math.round((ov / union) * 1000) / 10 : 0;
}

/**
 * Shift a UTC-minute [0, 10080) interval check into the viewer's timezone offset
 * so the visual weekly grid renders cleanly in the viewer's local day/hour layout.
 */
function getDisplayOffsetMinutes(timeZone = 'Asia/Kolkata') {
  try {
    const sample = new Date('2027-01-04T12:00:00.000Z');
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    const map = {};
    for (const p of formatter.formatToParts(sample)) map[p.type] = p.value;
    const asUtc = Date.UTC(
      Number(map.year),
      Number(map.month) - 1,
      Number(map.day),
      Number(map.hour) % 24,
      Number(map.minute),
      Number(map.second),
    );
    return Math.round((asUtc - sample.getTime()) / 60000);
  } catch {
    return 0;
  }
}

function buildWeeklyGrid({ busyA, busyB, quietA, quietB, activeA, activeB, displayTimezone }) {
  const offset = getDisplayOffsetMinutes(displayTimezone);
  const grid = {};
  for (const d of DISPLAY_DAYS) {
    grid[d] = [];
  }

  for (const dayKey of DISPLAY_DAYS) {
    const dayIdx = DAY_KEYS.indexOf(dayKey);
    for (let hour = 0; hour < 24; hour += 1) {
      const localStart = dayIdx * 1440 + hour * 60;
      let utcStart = (localStart - offset) % WEEK_MINUTES;
      if (utcStart < 0) utcStart += WEEK_MINUTES;
      const utcEnd = utcStart + 60;
      const slot = utcEnd > WEEK_MINUTES
        ? [[utcStart, WEEK_MINUTES], [0, utcEnd - WEEK_MINUTES]]
        : [[utcStart, utcEnd]];

      const aBusy = overlapMinutes(busyA, slot) >= 30;
      const bBusy = overlapMinutes(busyB, slot) >= 30;
      const conflict =
        (overlapMinutes(quietA, slot) >= 20 && overlapMinutes(activeB, slot) >= 20) ||
        (overlapMinutes(quietB, slot) >= 20 && overlapMinutes(activeA, slot) >= 20);

      let status = 'shared_free';
      if (conflict) {
        status = 'potential_conflict';
      } else if (aBusy && bBusy) {
        status = 'aligned_busy';
      } else if (aBusy || bBusy) {
        status = 'mixed';
      }

      grid[dayKey].push(status);
    }
  }
  return grid;
}

/**
 * Privacy-safe schedule compatibility comparison between two users.
 * Never returns exact peer start/end timestamps or movement labels.
 */
function compareSchedules(schedulesA = [], schedulesB = [], { displayTimezone = 'Asia/Kolkata' } = {}) {
  const allA = collectIntervals(schedulesA);
  const allB = collectIntervals(schedulesB);

  const sleepA = collectIntervals(schedulesA, (s) => classifyCategory(s.category) === 'sleep');
  const sleepB = collectIntervals(schedulesB, (s) => classifyCategory(s.category) === 'sleep');

  const workA = collectIntervals(schedulesA, (s) => ['work', 'wfh'].includes(classifyCategory(s.category)));
  const workB = collectIntervals(schedulesB, (s) => ['work', 'wfh'].includes(classifyCategory(s.category)));

  const wfhA = totalIntervalLength(collectIntervals(schedulesA, (s) => classifyCategory(s.category) === 'wfh'));
  const wfhB = totalIntervalLength(collectIntervals(schedulesB, (s) => classifyCategory(s.category) === 'wfh'));

  const quietA = collectIntervals(schedulesA, (s) => ['sleep', 'quiet'].includes(classifyCategory(s.category)));
  const quietB = collectIntervals(schedulesB, (s) => ['sleep', 'quiet'].includes(classifyCategory(s.category)));

  const activeA = collectIntervals(schedulesA, (s) => ['active', 'other', 'personal', 'work'].includes(classifyCategory(s.category)));
  const activeB = collectIntervals(schedulesB, (s) => ['active', 'other', 'personal', 'work'].includes(classifyCategory(s.category)));

  const freeA = complementIntervals(allA);
  const freeB = complementIntervals(allB);
  const sharedFree = intersectIntervalSets(freeA, freeB);
  const sharedFreeHours = Math.round((totalIntervalLength(sharedFree) / 60) * 10) / 10;

  const sleepScore = jaccardScore(sleepA, sleepB);
  const workScore = jaccardScore(workA, workB);

  // Quiet-hour compatibility: penalize active/noisy overlap with the other person's sleep/quiet windows
  const quietTotal = totalIntervalLength(quietA) + totalIntervalLength(quietB);
  const conflictAB = overlapMinutes(quietA, activeB);
  const conflictBA = overlapMinutes(quietB, activeA);
  const totalConflictMinutes = conflictAB + conflictBA;
  const totalConflictHours = Math.round((totalConflictMinutes / 60) * 10) / 10;

  let quietScore = null;
  if (quietTotal > 0 && (allA.length > 0 && allB.length > 0)) {
    const ratio = totalConflictMinutes / Math.max(quietTotal, 60);
    quietScore = Math.max(0, Math.min(100, Math.round((1 - ratio * 1.5) * 1000) / 10));
  }

  // Overall composite schedule score across available dimensions
  const weighted = [];
  if (sleepScore !== null) weighted.push({ weight: 0.4, score: sleepScore });
  if (workScore !== null) weighted.push({ weight: 0.25, score: workScore });
  if (quietScore !== null) weighted.push({ weight: 0.35, score: quietScore });
  const weightSum = weighted.reduce((acc, w) => acc + w.weight, 0);
  const overallScore =
    weightSum > 0
      ? Math.round((weighted.reduce((acc, w) => acc + w.score * w.weight, 0) / weightSum) * 10) / 10
      : null;

  const explanations = [];
  const differences = [];
  const conflicts = [];

  if (allA.length === 0 || allB.length === 0) {
    differences.push('One or both users have not added recurring schedule blocks yet.');
  } else {
    if (sharedFreeHours >= 20) {
      explanations.push(`About ${sharedFreeHours} hrs/week of shared free time across both routines.`);
    } else {
      differences.push(`Limited shared free time (${sharedFreeHours} hrs/week) based on declared blocks.`);
    }

    if (sleepScore !== null) {
      if (sleepScore >= 75) {
        explanations.push(`Sleep schedules align closely (${Math.round(sleepScore)}% overlap).`);
      } else if (sleepScore >= 45) {
        differences.push(`Moderate sleep timing overlap (${Math.round(sleepScore)}%).`);
      } else {
        conflicts.push(`Sleep schedules differ significantly (${Math.round(sleepScore)}% overlap).`);
      }
    } else {
      differences.push('Sleep blocks are missing for one or both users.');
    }

    if (workScore !== null) {
      if (workScore >= 65) {
        explanations.push(`Similar work/study hours (${Math.round(workScore)}% overlap).`);
      } else {
        differences.push(`Different work/study schedules (${Math.round(workScore)}% overlap).`);
      }
    }

    if ((wfhA > 0 && wfhB === 0) || (wfhB > 0 && wfhA === 0)) {
      differences.push('One user declared work-from-home hours while the other did not.');
    } else if (wfhA > 0 && wfhB > 0) {
      explanations.push('Both users have daytime work-from-home routines—good to align call etiquette.');
    }

    if (totalConflictHours >= 2) {
      conflicts.push(`Active routine overlaps with the other person’s quiet/sleep hours (~${totalConflictHours} hrs/week).`);
    } else if (quietScore !== null && quietScore >= 85) {
      explanations.push('Quiet hours and sleep windows have minimal conflict with active blocks.');
    }
  }

  return {
    overallScore,
    sharedFreeHours,
    sleepScore,
    workScore,
    quietScore,
    conflictHours: totalConflictHours,
    explanations,
    differences,
    conflicts,
    displayTimezone,
    weeklyGrid:
      allA.length > 0 && allB.length > 0
        ? buildWeeklyGrid({
            busyA: allA,
            busyB: allB,
            quietA,
            quietB,
            activeA,
            activeB,
            displayTimezone,
          })
        : null,
  };
}

module.exports = {
  classifyCategory,
  compareSchedules,
};
