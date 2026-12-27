const crypto = require('crypto');
const { OAuth2Client } = require('google-auth-library');
const { ApiError, unauthorized, forbidden, badRequest, ERROR_CODES } = require('../../lib/errors');
const { hashToken } = require('../../lib/tokens');
const { normalizeEmail } = require('./auth.validation');

const VALID_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);
const GOOGLE_PROVIDER = 'GOOGLE';

// Bounded in-memory replay cache mapping sha256(idToken) -> expiry timestamp (ms).
// Prevents replay of the same signed Google ID token within its validity window.
const usedTokenHashes = new Map();
const MAX_REPLAY_CACHE_SIZE = 10_000;

let cachedClient = null;
let cachedClientId = null;

function getGoogleClientId() {
  return (process.env.GOOGLE_CLIENT_ID || '').trim();
}

function getOAuthClient() {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new ApiError(503, ERROR_CODES.INTERNAL_ERROR, 'Google Sign-In is not configured on this server.');
  }
  if (!cachedClient || cachedClientId !== clientId) {
    cachedClient = new OAuth2Client(clientId);
    cachedClientId = clientId;
  }
  return { client: cachedClient, clientId };
}

function pruneReplayCache(nowMs = Date.now()) {
  if (usedTokenHashes.size < MAX_REPLAY_CACHE_SIZE) return;
  for (const [k, expMs] of usedTokenHashes.entries()) {
    if (expMs <= nowMs) {
      usedTokenHashes.delete(k);
    }
  }
}

function sanitizeHttpsUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function sanitizeDisplayName(rawName) {
  if (typeof rawName !== 'string') return null;
  const trimmed = rawName.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 2) return null;
  return trimmed.slice(0, 50);
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

/**
 * Verifies a Google ID token strictly on the backend:
 *  - Signature against Google's public certs (via google-auth-library)
 *  - Audience === GOOGLE_CLIENT_ID
 *  - Issuer in accounts.google.com / https://accounts.google.com
 *  - Expiration (exp > now)
 *  - Non-empty stable sub identifier
 *  - Valid normalized email with email_verified === true
 *  - Optional nonce match against HttpOnly cookie hash (CSRF / replay protection)
 *  - Single-use token replay check within token validity window
 */
async function verifyGoogleIdToken(idToken, { expectedNonceHash = null, checkReplay = true } = {}) {
  if (typeof idToken !== 'string' || idToken.trim().length < 20) {
    throw badRequest('Invalid Google credential');
  }

  const { client, clientId } = getOAuthClient();
  const tokenStr = idToken.trim();
  const nowSec = Math.floor(Date.now() / 1000);
  const tokenKey = hashToken(tokenStr);

  if (checkReplay) {
    const existingExp = usedTokenHashes.get(tokenKey);
    if (existingExp && existingExp > Date.now()) {
      throw unauthorized('This Google sign-in token has already been used. Please try again.');
    }
  }

  let payload;
  try {
    const ticket = await client.verifyIdToken({
      idToken: tokenStr,
      audience: clientId,
    });
    payload = ticket.getPayload();
  } catch {
    throw unauthorized('Invalid or expired Google token. Please try again.');
  }

  if (!payload || typeof payload !== 'object') {
    throw unauthorized('Invalid Google token payload.');
  }

  if (!VALID_ISSUERS.has(payload.iss)) {
    throw unauthorized('Invalid Google token issuer.');
  }

  if (payload.aud !== clientId) {
    throw unauthorized('Invalid Google token audience.');
  }

  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw unauthorized('Google token has expired. Please try again.');
  }

  if (typeof payload.sub !== 'string' || payload.sub.trim().length === 0) {
    throw unauthorized('Google token is missing account identifier.');
  }

  const email = normalizeEmail(payload.email);
  if (!email || !email.includes('@')) {
    throw unauthorized('Google account did not provide a valid email address.');
  }

  if (payload.email_verified !== true) {
    throw forbidden('Your Google email address must be verified before continuing.');
  }

  if (expectedNonceHash) {
    if (typeof payload.nonce !== 'string' || !payload.nonce.trim()) {
      throw unauthorized('Missing OAuth nonce. Please restart Google sign-in.');
    }
    const receivedHash = hashToken(payload.nonce.trim());
    if (!timingSafeEqualHex(receivedHash, expectedNonceHash)) {
      throw unauthorized('Invalid OAuth nonce. Please restart Google sign-in.');
    }
  }

  if (checkReplay) {
    pruneReplayCache();
    usedTokenHashes.set(tokenKey, payload.exp * 1000);
  }

  return {
    provider: GOOGLE_PROVIDER,
    sub: payload.sub.trim(),
    email,
    emailVerified: true,
    name: sanitizeDisplayName(payload.name),
    picture: sanitizeHttpsUrl(payload.picture),
    expMs: payload.exp * 1000,
  };
}

function clearReplayCacheForTesting() {
  usedTokenHashes.clear();
}

module.exports = {
  GOOGLE_PROVIDER,
  getGoogleClientId,
  verifyGoogleIdToken,
  sanitizeHttpsUrl,
  sanitizeDisplayName,
  clearReplayCacheForTesting,
};
