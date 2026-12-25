const { forbidden } = require('../lib/errors');

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function getAllowedOrigins() {
  const raw = process.env.CORS_ORIGIN || 'http://localhost:5173';
  const configured = raw
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return new Set(configured);
}

/**
 * Defense-in-depth CSRF protection for cookie-authenticated state-changing requests.
 * Rejects requests carrying a disallowed Origin header while allowing same-origin
 * requests and non-browser API clients without an Origin header (still gated by SameSite=Lax).
 */
function csrfOriginGuard(req, res, next) {
  if (!STATE_CHANGING_METHODS.has(req.method)) {
    return next();
  }
  const origin = req.get('origin');
  if (!origin) {
    return next();
  }
  const normalized = origin.trim().replace(/\/+$/, '');
  const allowed = getAllowedOrigins();
  if (!allowed.has(normalized)) {
    return next(forbidden('Cross-origin state-changing request blocked'));
  }
  return next();
}

module.exports = { csrfOriginGuard, getAllowedOrigins };
