const authService = require('./auth.service');
const { getGoogleClientId } = require('./google.service');
const { generateToken, hashToken } = require('../../lib/tokens');
const { SESSION_COOKIE_NAME, OAUTH_NONCE_COOKIE_NAME } = require('../../lib/constants');

function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  };
}

function setSessionCookie(res, token) {
  res.cookie(SESSION_COOKIE_NAME, token, {
    ...cookieOptions(),
    maxAge: authService.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE_NAME, cookieOptions());
}

function setNonceCookie(res, nonce) {
  res.cookie(OAUTH_NONCE_COOKIE_NAME, hashToken(nonce), {
    ...cookieOptions(),
    maxAge: 10 * 60 * 1000,
  });
}

function readAndClearNonceCookie(req, res) {
  const hash = req.cookies ? req.cookies[OAUTH_NONCE_COOKIE_NAME] : null;
  res.clearCookie(OAUTH_NONCE_COOKIE_NAME, cookieOptions());
  return hash || null;
}

async function getGoogleNonce(req, res) {
  const nonce = generateToken(24);
  setNonceCookie(res, nonce);
  return res.json({
    nonce,
    enabled: Boolean(getGoogleClientId()),
    clientId: getGoogleClientId() || null,
  });
}

async function register(req, res, next) {
  try {
    const result = await authService.register(req.body);
    // Do NOT create or attach an authenticated session before email verification completes.
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

async function verifyEmail(req, res, next) {
  try {
    const result = await authService.verifyEmail(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

async function resendVerification(req, res, next) {
  try {
    const result = await authService.resendVerification(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const { user, token } = await authService.login(req.body);
    setSessionCookie(res, token);
    return res.status(200).json({ user });
  } catch (err) {
    return next(err);
  }
}

async function googleSignup(req, res, next) {
  try {
    const expectedNonceHash = readAndClearNonceCookie(req, res);
    const { user, token, onboardingRequired, prefilled } = await authService.googleSignup(req.body, {
      expectedNonceHash,
    });
    setSessionCookie(res, token);
    return res.status(201).json({ user, onboardingRequired, prefilled });
  } catch (err) {
    return next(err);
  }
}

async function googleLogin(req, res, next) {
  try {
    const expectedNonceHash = readAndClearNonceCookie(req, res);
    const { user, token } = await authService.googleLogin(req.body, { expectedNonceHash });
    setSessionCookie(res, token);
    return res.status(200).json({ user });
  } catch (err) {
    return next(err);
  }
}

async function listOAuthAccounts(req, res, next) {
  try {
    const result = await authService.listLinkedOAuthAccounts(req.userId);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function linkGoogle(req, res, next) {
  try {
    const expectedNonceHash = readAndClearNonceCookie(req, res);
    const result = await authService.linkGoogleAccount(req.userId, req.body, { expectedNonceHash });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

async function unlinkGoogle(req, res, next) {
  try {
    const result = await authService.unlinkGoogleAccount(req.userId);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

async function logout(req, res, next) {
  try {
    const token = req.cookies ? req.cookies[SESSION_COOKIE_NAME] : undefined;
    const result = await authService.logout({ token });
    clearSessionCookie(res);
    return res.json({ revoked: result.revoked });
  } catch (err) {
    return next(err);
  }
}

async function recovery(req, res, next) {
  try {
    const result = await authService.startRecovery(req.body);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function confirmRecovery(req, res, next) {
  try {
    const result = await authService.confirmRecovery(req.body);
    clearSessionCookie(res);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function me(req, res, next) {
  try {
    const user = await authService.getCurrentUser(req.userId);
    return res.json({ user });
  } catch (err) {
    return next(err);
  }
}

async function listSessions(req, res, next) {
  try {
    const sessions = await authService.listActiveSessions(req.userId, req.session.id);
    return res.json({ sessions });
  } catch (err) {
    return next(err);
  }
}

async function revokeSession(req, res, next) {
  try {
    const result = await authService.revokeSessionById(req.userId, req.params.id);
    if (req.params.id === req.session.id) {
      clearSessionCookie(res);
    }
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function revokeOthers(req, res, next) {
  try {
    const result = await authService.revokeOtherSessions(req.userId, req.session.id);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function revokeAll(req, res, next) {
  try {
    const result = await authService.revokeAllSessions(req.userId);
    clearSessionCookie(res);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function changePassword(req, res, next) {
  try {
    const result = await authService.changePassword(req.userId, req.session.id, req.body);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function verificationStatus(req, res, next) {
  try {
    const verification = await authService.getVerificationStatus(req.userId);
    return res.json({ verification });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getGoogleNonce,
  register,
  verifyEmail,
  resendVerification,
  login,
  googleSignup,
  googleLogin,
  listOAuthAccounts,
  linkGoogle,
  unlinkGoogle,
  logout,
  recovery,
  confirmRecovery,
  me,
  listSessions,
  revokeSession,
  revokeOthers,
  revokeAll,
  changePassword,
  verificationStatus,
  clearSessionCookie,
};
