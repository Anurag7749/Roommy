const {
  SCORE_VERSION,
  STALE_DAYS,
  STALE_WEIGHT_FACTOR,
  normalizeWeights,
  getConfiguredWeights,
} = require('./weights');
const WEEK_MINUTES = 7 * 24 * 60;

const SCORING_WEIGHTS = getConfiguredWeights();

const DAY_INDEX = {
  SUN: 0,
  MON: 1,
  TUE: 2,
  WED: 3,
  THU: 4,
  FRI: 5,
  SAT: 6,
};

function intervalOverlap(aStart, aEnd, bStart, bEnd) {
  const start = Math.max(aStart, bStart);
  const end = Math.min(aEnd, bEnd);
  return Math.max(0, end - start);
}

function normalizeString(value) {
  if (typeof value !== 'string') return '';
  return value.trim().toLowerCase();
}

function parseDays(dayPattern, fallbackDate, timezone) {
  const normalized = normalizeString(dayPattern || '').toUpperCase();
  if (!normalized || normalized === 'DAILY') {
    return [0, 1, 2, 3, 4, 5, 6];
  }
  if (normalized === 'WEEKDAYS') {
    return [1, 2, 3, 4, 5];
  }
  if (normalized === 'WEEKENDS') {
    return [0, 6];
  }
  const tokens = normalized
    .split(/[,\s]+/)
    .map((t) => DAY_INDEX[t.slice(0, 3)])
    .filter((d) => d !== undefined);
  if (tokens.length > 0) {
    return [...new Set(tokens)];
  }
  const localDay = getLocalParts(fallbackDate, timezone).weekday;
  return [localDay];
}

function getLocalParts(date, timeZone) {
  const safeTz = timeZone || 'UTC';
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(date);
  const map = {};
  for (const part of parts) {
    map[part.type] = part.value;
  }
  const hour = Number(map.hour) % 24;
  const minute = Number(map.minute);
  const second = Number(map.second);
  const weekday = DAY_INDEX[(map.weekday || 'Sun').slice(0, 3).toUpperCase()] ?? 0;

  // Offset in minutes such that: localTime - offsetMinutes = UTC
  const asUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    hour,
    minute,
    second,
  );
  const offsetMinutes = Math.round((asUtc - date.getTime()) / 60000);

  return { hour, minute, weekday, offsetMinutes };
}

function mergeIntervals(intervals) {
  if (intervals.length <= 1) return intervals;
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  const merged = [sorted[0]];
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr[0] <= prev[1]) {
      prev[1] = Math.max(prev[1], curr[1]);
    } else {
      merged.push([curr[0], curr[1]]);
    }
  }
  return merged;
}

function totalIntervalLength(intervals) {
  return intervals.reduce((sum, [s, e]) => sum + Math.max(0, e - s), 0);
}

function expandBlockToWeeklyUtc(block) {
  const start = new Date(block.startTime);
  const end = new Date(block.endTime);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    return [];
  }

  const durationMinutes = Math.min(24 * 60, (end.getTime() - start.getTime()) / 60000);
  const tz = block.timezone || 'UTC';
  const local = getLocalParts(start, tz);
  const localStartMin = local.hour * 60 + local.minute;
  const days = parseDays(block.dayPattern, start, tz);

  const result = [];
  for (const day of days) {
    const localWeeklyStart = day * 1440 + localStartMin;
    let utcStart = localWeeklyStart - local.offsetMinutes;
    let utcEnd = utcStart + durationMinutes;

    // Normalize into [0, WEEK_MINUTES)
    while (utcStart < 0) {
      utcStart += WEEK_MINUTES;
      utcEnd += WEEK_MINUTES;
    }
    while (utcStart >= WEEK_MINUTES) {
      utcStart -= WEEK_MINUTES;
      utcEnd -= WEEK_MINUTES;
    }

    if (utcEnd > WEEK_MINUTES) {
      result.push([utcStart, WEEK_MINUTES]);
      result.push([0, utcEnd - WEEK_MINUTES]);
    } else {
      result.push([utcStart, utcEnd]);
    }
  }
  return result;
}

function groupSchedulesByCategory(schedules) {
  const map = new Map();
  for (const block of schedules || []) {
    const cat = normalizeString(block.category);
    if (!cat) continue;
    const intervals = expandBlockToWeeklyUtc(block);
    if (intervals.length === 0) continue;
    if (!map.has(cat)) {
      map.set(cat, []);
    }
    map.get(cat).push(...intervals);
  }
  for (const [cat, intervals] of map.entries()) {
    map.set(cat, mergeIntervals(intervals));
  }
  return map;
}

function unwrapLifestyleValue(value) {
  if (value && typeof value === 'object' && !Array.isArray(value) && 'choice' in value) {
    return { raw: value.choice, isPrivate: Boolean(value.private) };
  }
  return { raw: value, isPrivate: false };
}

function normalizeLifestyleValue(value) {
  const { raw } = unwrapLifestyleValue(value);
  if (typeof raw === 'string') {
    return raw.trim().toLowerCase();
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const sorted = {};
    for (const key of Object.keys(raw).sort()) {
      sorted[key] = normalizeLifestyleValue(raw[key]);
    }
    return sorted;
  }
  return raw;
}

function valuesMatch(valA, valB) {
  return JSON.stringify(normalizeLifestyleValue(valA)) === JSON.stringify(normalizeLifestyleValue(valB));
}

function scoreLifestyle(userA, userB) {
  const alignments = [];
  const differences = [];
  const unknowns = [];
  const mustHaveConflicts = [];
  const sharedPreferences = [];

  const mapA = new Map();
  for (const pref of userA.lifestylePreferences || []) {
    const key = normalizeString(pref.category);
    if (key) mapA.set(key, pref);
  }
  const mapB = new Map();
  for (const pref of userB.lifestylePreferences || []) {
    const key = normalizeString(pref.category);
    if (key) mapB.set(key, pref);
  }

  const allCategories = [...new Set([...mapA.keys(), ...mapB.keys()])].sort();
  if (allCategories.length === 0) {
    unknowns.push('Lifestyle preferences are not provided by either user.');
    return { score: null, status: 'UNKNOWN', alignments, differences, unknowns, mustHaveConflicts };
  }

  const scores = [];
  for (const category of allCategories) {
    const a = mapA.get(category);
    const b = mapB.get(category);
    if (!a || !b) {
      unknowns.push(`Lifestyle "${category}" is only declared by one user.`);
      continue;
    }

    const unwrappedA = unwrapLifestyleValue(a.value);
    const unwrappedB = unwrapLifestyleValue(b.value);
    const hasValA = unwrappedA.raw !== null && unwrappedA.raw !== undefined && unwrappedA.raw !== '';
    const hasValB = unwrappedB.raw !== null && unwrappedB.raw !== undefined && unwrappedB.raw !== '';
    const isPrivatePref = unwrappedA.isPrivate || unwrappedB.isPrivate;
    const displayLabel = isPrivatePref ? 'a private preference' : `lifestyle "${category}"`;

    if (!hasValA && !hasValB) {
      scores.push(75);
      alignments.push(`Both declared ${displayLabel}.`);
      continue;
    }
    if (!hasValA || !hasValB) {
      unknowns.push(`Preference value is missing for one user (${displayLabel}).`);
      continue;
    }

    const sameValue = valuesMatch(a.value, b.value);
    if (sameValue) {
      scores.push(100);
      alignments.push(`Aligned on ${displayLabel}.`);
      if (!isPrivatePref) {
        const prettyVal = String(unwrappedA.raw).replace(/_/g, ' ');
        sharedPreferences.push(`${a.category}: ${prettyVal}`);
      }
    } else if (a.level === 'MUST' || b.level === 'MUST') {
      scores.push(0);
      const conflictText = `Must-have conflict on ${displayLabel}.`;
      mustHaveConflicts.push(conflictText);
      differences.push(conflictText);
    } else if (a.level === 'PREFERRED' || b.level === 'PREFERRED') {
      scores.push(30);
      differences.push(`Preferred difference on ${displayLabel}.`);
    } else {
      scores.push(60);
      differences.push(`Flexible difference on ${displayLabel}.`);
    }
  }

  if (scores.length === 0) {
    return { score: null, status: 'UNKNOWN', alignments, differences, unknowns, mustHaveConflicts };
  }

  const avg = Math.round((scores.reduce((sum, s) => sum + s, 0) / scores.length) * 100) / 100;
  return { score: avg, status: 'KNOWN', alignments, differences, unknowns, mustHaveConflicts, sharedPreferences };
}

function scoreSchedule(userA, userB) {
  const alignments = [];
  const differences = [];
  const unknowns = [];

  if (userA.profile?.scheduleVisibility === 'HIDDEN' || userB.profile?.scheduleVisibility === 'HIDDEN') {
    unknowns.push('One or both users chose to keep their schedule private.');
    return { score: null, status: 'UNKNOWN', alignments, differences, unknowns, mustHaveConflicts: [] };
  }

  const mapA = groupSchedulesByCategory(userA.schedules);
  const mapB = groupSchedulesByCategory(userB.schedules);

  const allCategories = [...new Set([...mapA.keys(), ...mapB.keys()])].sort();
  if (allCategories.length === 0) {
    unknowns.push('Recurring schedules are not provided by either user.');
    return { score: null, status: 'UNKNOWN', alignments, differences, unknowns, mustHaveConflicts: [] };
  }

  const categoryScores = [];
  for (const cat of allCategories) {
    const aIntervals = mapA.get(cat);
    const bIntervals = mapB.get(cat);
    if (!aIntervals || !bIntervals) {
      unknowns.push(`Schedule block "${cat}" is only provided by one user.`);
      continue;
    }

    let overlapMinutes = 0;
    for (const [aStart, aEnd] of aIntervals) {
      for (const [bStart, bEnd] of bIntervals) {
        overlapMinutes += intervalOverlap(aStart, aEnd, bStart, bEnd);
      }
    }

    const totalA = totalIntervalLength(aIntervals);
    const totalB = totalIntervalLength(bIntervals);
    const union = totalA + totalB - overlapMinutes;
    const ratio = union > 0 ? Math.round((overlapMinutes / union) * 10000) / 100 : 0;
    categoryScores.push(ratio);

    if (ratio >= 70) {
      alignments.push(`Strong schedule overlap for "${cat}" (${Math.round(ratio)}%).`);
    } else if (ratio >= 40) {
      alignments.push(`Moderate schedule overlap for "${cat}" (${Math.round(ratio)}%).`);
    } else {
      differences.push(`Low schedule overlap for "${cat}" (${Math.round(ratio)}%).`);
    }
  }

  if (categoryScores.length === 0) {
    return { score: null, status: 'UNKNOWN', alignments, differences, unknowns, mustHaveConflicts: [] };
  }

  const avg = Math.round((categoryScores.reduce((sum, s) => sum + s, 0) / categoryScores.length) * 100) / 100;
  return { score: avg, status: 'KNOWN', alignments, differences, unknowns, mustHaveConflicts: [] };
}

function scoreLocation(userA, userB) {
  const alignments = [];
  const differences = [];
  const unknowns = [];
  const mustHaveConflicts = [];

  const locA = userA.locationPreference;
  const locB = userB.locationPreference;
  const cityA = normalizeString(locA?.cityId);
  const cityB = normalizeString(locB?.cityId);

  if (!cityA || !cityB) {
    unknowns.push('Target city is missing for one or both users.');
    return { score: null, status: 'UNKNOWN', alignments, differences, unknowns, mustHaveConflicts };
  }

  if (cityA !== cityB) {
    const isMust = locA?.level === 'MUST' || locB?.level === 'MUST';
    if (isMust) {
      const text = 'Must-have conflict on target city.';
      mustHaveConflicts.push(text);
      differences.push(text);
    } else {
      differences.push('Different target cities.');
    }
    return { score: 0, status: 'KNOWN', alignments, differences, unknowns, mustHaveConflicts };
  }

  const areasA = String(locA?.areaId || '')
    .split(',')
    .map((s) => normalizeString(s))
    .filter(Boolean);
  const areasB = String(locB?.areaId || '')
    .split(',')
    .map((s) => normalizeString(s))
    .filter(Boolean);

  if (areasA.length === 0 || areasB.length === 0) {
    alignments.push('Same target city.');
    unknowns.push('Broad target area is missing for one or both users.');
    return { score: 60, status: 'KNOWN', alignments, differences, unknowns, mustHaveConflicts };
  }

  const areaSetB = new Set(areasB);
  const overlapAreas = areasA.filter((a) => areaSetB.has(a));
  if (overlapAreas.length > 0) {
    alignments.push(
      overlapAreas.length === 1
        ? `Same target city and broad area (${overlapAreas[0]}).`
        : 'Same target city and overlapping broad areas.',
    );
    return { score: 100, status: 'KNOWN', alignments, differences, unknowns, mustHaveConflicts };
  }

  const isMust = locA?.level === 'MUST' || locB?.level === 'MUST';
  if (isMust) {
    const text = 'Same city, but must-have conflict on broad target area.';
    mustHaveConflicts.push(text);
    differences.push(text);
    return { score: 25, status: 'KNOWN', alignments, differences, unknowns, mustHaveConflicts };
  }

  alignments.push('Same target city.');
  differences.push('Different broad target areas.');
  return { score: 50, status: 'KNOWN', alignments, differences, unknowns, mustHaveConflicts };
}

function normalizeBudgetRange(budget) {
  if (!budget) return null;
  const hasMin = budget.minMonthly !== null && budget.minMonthly !== undefined;
  const hasMax = budget.maxMonthly !== null && budget.maxMonthly !== undefined;
  if (!hasMin && !hasMax) return null;

  const min = hasMin ? Number(budget.minMonthly) : 0;
  const max = hasMax ? Number(budget.maxMonthly) : Number.POSITIVE_INFINITY;
  if (!Number.isFinite(min) || (hasMax && !Number.isFinite(max)) || max < min) return null;
  return {
    min,
    max,
    openMax: !hasMax,
    currency: normalizeString(budget.currency || 'INR').toUpperCase(),
    period: normalizeString(budget.period || 'MONTHLY').toUpperCase(),
    expenseAssumptions: budget.expenseAssumptions || null,
  };
}

function scoreBudget(userA, userB) {
  const alignments = [];
  const differences = [];
  const unknowns = [];

  const budA = normalizeBudgetRange(userA.budgetPreference);
  const budB = normalizeBudgetRange(userB.budgetPreference);

  if (!budA || !budB) {
    unknowns.push('Monthly budget range is missing for one or both users.');
    return { score: null, status: 'UNKNOWN', alignments, differences, unknowns, mustHaveConflicts: [] };
  }

  if (budA.currency !== budB.currency || budA.period !== budB.period) {
    unknowns.push('Budget currency or period differs between users and cannot be directly compared.');
    return { score: null, status: 'UNKNOWN', alignments, differences, unknowns, mustHaveConflicts: [] };
  }

  let score;
  if (budA.openMax || budB.openMax) {
    if (budA.openMax && budB.openMax) {
      score = 100;
    } else {
      const openMin = budA.openMax ? budA.min : budB.min;
      const bounded = budA.openMax ? budB : budA;
      if (bounded.max >= openMin) {
        score = 100;
      } else {
        const gap = openMin - bounded.max;
        const scale = Math.max(openMin, 1000);
        score = Math.max(0, Math.round((1 - gap / scale) * 10000) / 100);
      }
    }
    unknowns.push('One or both users omitted a maximum budget cap.');
  } else {
    const overlap = intervalOverlap(budA.min, budA.max, budB.min, budB.max);
    const union = Math.max(budA.max, budB.max) - Math.min(budA.min, budB.min);

    if (budA.min === budA.max && budB.min === budB.max && budA.min === budB.min) {
      score = 100;
    } else if (overlap > 0 && union > 0) {
      score = Math.round((overlap / union) * 10000) / 100;
    } else {
      const gap = Math.max(budA.min - budB.max, budB.min - budA.max);
      const midpoint = (budA.min + budA.max + budB.min + budB.max) / 4;
      const scale = Math.max(midpoint, 1000);
      score = Math.max(0, Math.round((1 - gap / scale) * 10000) / 100);
    }
  }

  if (score >= 70) {
    alignments.push(`Monthly budgets overlap closely (${budA.currency}).`);
  } else if (score > 0) {
    differences.push(`Partial budget gap between declared ${budA.currency} ranges.`);
  } else {
    differences.push(`Monthly budgets do not overlap (${budA.currency}).`);
  }

  if (budA.expenseAssumptions || budB.expenseAssumptions) {
    unknowns.push('Verify included expense assumptions directly before deciding.');
  }

  return { score, status: 'KNOWN', alignments, differences, unknowns, mustHaveConflicts: [] };
}

function scoreMoveTimeline(userA, userB) {
  const alignments = [];
  const differences = [];
  const unknowns = [];

  const profA = userA.profile;
  const profB = userB.profile;

  const hasA = profA?.moveWindowStart && profA?.moveWindowEnd;
  const hasB = profB?.moveWindowStart && profB?.moveWindowEnd;

  if (!hasA || !hasB) {
    unknowns.push('Move-in window is missing for one or both users.');
    return { score: null, status: 'UNKNOWN', alignments, differences, unknowns, mustHaveConflicts: [] };
  }

  const msPerDay = 24 * 60 * 60 * 1000;
  const flexA = Number(profA.moveFlexibilityDays || 0) * msPerDay;
  const flexB = Number(profB.moveFlexibilityDays || 0) * msPerDay;

  const startA = new Date(profA.moveWindowStart).getTime() - flexA;
  const endA = new Date(profA.moveWindowEnd).getTime() + flexA;
  const startB = new Date(profB.moveWindowStart).getTime() - flexB;
  const endB = new Date(profB.moveWindowEnd).getTime() + flexB;

  const overlap = Math.min(endA, endB) - Math.max(startA, startB);
  if (overlap >= 0) {
    alignments.push('Move-in windows overlap.');
    return { score: 100, status: 'KNOWN', alignments, differences, unknowns, mustHaveConflicts: [] };
  }

  const gapDays = Math.ceil(Math.abs(overlap) / msPerDay);
  const score = Math.max(0, Math.round((1 - gapDays / 60) * 10000) / 100);
  differences.push(`Move-in windows are ${gapDays} days apart.`);
  return { score, status: 'KNOWN', alignments, differences, unknowns, mustHaveConflicts: [] };
}

function isProfileStale(profile, now = new Date()) {
  if (!profile?.freshnessUpdatedAt) return true;
  const ageMs = now.getTime() - new Date(profile.freshnessUpdatedAt).getTime();
  return ageMs > STALE_DAYS * 24 * 60 * 60 * 1000;
}

function calculateCompatibility(userA, userB, options = {}) {
  const now = options.now || new Date();
  const activeWeights = options.weights ? normalizeWeights(options.weights) : getConfiguredWeights();

  const categories = {
    lifestyle: scoreLifestyle(userA, userB),
    schedule: scoreSchedule(userA, userB),
    location: scoreLocation(userA, userB),
    budget: scoreBudget(userA, userB),
    moveTimeline: scoreMoveTimeline(userA, userB),
  };

  let knownWeight = 0;
  let weightedSum = 0;
  const alignments = [];
  const differences = [];
  const unknowns = [];
  const mustHaveConflicts = [];

  for (const [name, weight] of Object.entries(activeWeights)) {
    const cat = categories[name];
    if (cat.score !== null) {
      knownWeight += weight;
      weightedSum += cat.score * weight;
    }
    alignments.push(...cat.alignments);
    differences.push(...cat.differences);
    unknowns.push(...cat.unknowns);
    mustHaveConflicts.push(...cat.mustHaveConflicts);
  }

  const staleA = isProfileStale(userA.profile, now);
  const staleB = isProfileStale(userB.profile, now);
  const isStale = staleA || staleB;

  if (isStale) {
    unknowns.push(`Profile freshness is older than ${STALE_DAYS} days and score is flagged as stale.`);
  }

  const baseScore = knownWeight > 0 ? weightedSum / knownWeight : null;
  const adjustedScore =
    baseScore !== null
      ? Math.round((isStale ? baseScore * STALE_WEIGHT_FACTOR : baseScore) * 100) / 100
      : null;

  const sharedPreferences = categories.lifestyle.sharedPreferences || [];
  const whyYouMatch = alignments.slice(0, 5);
  const thingsToDiscuss = [...differences, ...unknowns.filter((u) => !u.includes('expense assumptions'))].slice(0, 5);

  return {
    score: adjustedScore,
    scoreVersion: SCORE_VERSION,
    weights: { ...activeWeights },
    coverage: Math.round(knownWeight * 100),
    isStale,
    freshnessFactor: isStale ? STALE_WEIGHT_FACTOR : 1,
    categoryScores: {
      lifestyle: categories.lifestyle.score,
      schedule: categories.schedule.score,
      location: categories.location.score,
      budget: categories.budget.score,
      moveTimeline: categories.moveTimeline.score,
    },
    sharedPreferences,
    whyYouMatch,
    thingsToDiscuss,
    alignments,
    differences,
    unknowns,
    mustHaveConflicts,
    calculatedAt: now.toISOString(),
  };
}

module.exports = {
  SCORE_VERSION,
  STALE_DAYS,
  STALE_WEIGHT_FACTOR,
  SCORING_WEIGHTS,
  WEEK_MINUTES,
  intervalOverlap,
  mergeIntervals,
  totalIntervalLength,
  expandBlockToWeeklyUtc,
  scoreLifestyle,
  scoreSchedule,
  scoreLocation,
  scoreBudget,
  scoreMoveTimeline,
  isProfileStale,
  calculateCompatibility,
};

