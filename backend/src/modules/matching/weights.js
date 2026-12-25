const DEFAULT_WEIGHTS = Object.freeze({
  lifestyle: 0.35,
  schedule: 0.25,
  location: 0.15,
  budget: 0.15,
  moveTimeline: 0.1,
});

function parseWeight(envVal, fallback) {
  if (envVal === undefined || envVal === null || envVal === '') return fallback;
  const num = Number(envVal);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

/**
 * Normalizes a weight map so positive weights sum cleanly to 1.0.
 * Falls back to DEFAULT_WEIGHTS if total is zero or invalid.
 */
function normalizeWeights(rawWeights = DEFAULT_WEIGHTS) {
  const keys = Object.keys(DEFAULT_WEIGHTS);
  const clean = {};
  let total = 0;

  for (const key of keys) {
    const val = Number(rawWeights[key]);
    const safe = Number.isFinite(val) && val >= 0 ? val : DEFAULT_WEIGHTS[key];
    clean[key] = safe;
    total += safe;
  }

  if (total <= 0) {
    return { ...DEFAULT_WEIGHTS };
  }

  const normalized = {};
  for (const key of keys) {
    normalized[key] = Math.round((clean[key] / total) * 10000) / 10000;
  }
  return Object.freeze(normalized);
}

function getConfiguredWeights(env = process.env) {
  return normalizeWeights({
    lifestyle: parseWeight(env.MATCH_WEIGHT_LIFESTYLE, DEFAULT_WEIGHTS.lifestyle),
    schedule: parseWeight(env.MATCH_WEIGHT_SCHEDULE, DEFAULT_WEIGHTS.schedule),
    location: parseWeight(env.MATCH_WEIGHT_LOCATION, DEFAULT_WEIGHTS.location),
    budget: parseWeight(env.MATCH_WEIGHT_BUDGET, DEFAULT_WEIGHTS.budget),
    moveTimeline: parseWeight(env.MATCH_WEIGHT_MOVE_TIMELINE, DEFAULT_WEIGHTS.moveTimeline),
  });
}

const SCORE_VERSION = 'v1.1';
const STALE_DAYS = Number(process.env.MATCH_STALE_DAYS || 90);
const STALE_WEIGHT_FACTOR = Number(process.env.MATCH_STALE_WEIGHT_FACTOR || 0.7);

module.exports = {
  DEFAULT_WEIGHTS,
  SCORE_VERSION,
  STALE_DAYS,
  STALE_WEIGHT_FACTOR,
  normalizeWeights,
  getConfiguredWeights,
};
