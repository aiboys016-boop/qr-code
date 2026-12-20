const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { getJwtSecret } = require('../lib/secret');
const prisma = require('../lib/prisma');

const JWT_SECRET = getJwtSecret();
const TOKEN_COOKIE = 'nodedr_session';
// This is a single-till, physically-trusted device (see README) — once
// signed in, a shopkeeper shouldn't have to re-enter their password every
// shift just because 12 hours passed. A long-lived session here is the
// "same device" side of that; verifyPassword() below is the "except for
// important actions" side — sensitive routes re-check the password inline
// rather than relying on session length for protection.
const TOKEN_TTL = '30d';
const TOKEN_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

// Fingerprint of the current password hash. Changing the password (or the owner resetting a
// staff password) changes it, so every older session — a lost phone, an ex-employee's tablet —
// stops working at once instead of staying valid for 30 days.
const passwordStamp = (hash) => require('crypto').createHash('sha256').update(String(hash || '')).digest('base64url').slice(0, 16);

function issueToken(user) {
  return jwt.sign({ sub: user.id, email: user.email, role: user.role, pwv: passwordStamp(user.password) }, JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: TOKEN_TTL,
  });
}

// Demo patch: also accept "Authorization: Bearer <token>" so login works even
// where the browser blocks cookies inside an embedded preview iframe.
function getToken(req) {
  const c = req.cookies?.[TOKEN_COOKIE];
  if (c) return c;
  const h = req.headers?.authorization || '';
  if (h.startsWith('Bearer ')) return h.slice(7).trim() || null;
  return null;
}

// Demo patch: DEMO_AUTOLOGIN=1 -> with no session at all, act as the first admin.
async function demoUserId() {
  if (process.env.DEMO_AUTOLOGIN !== '1') return null;
  const u = await prisma.user.findFirst({ where: { role: 'admin', active: true }, orderBy: { id: 'asc' } });
  return u ? u.id : null;
}

function setSessionCookie(res, token) {
  res.setHeader('X-Session-Token', token);
  res.cookie(TOKEN_COOKIE, token, {
    httpOnly: true,
    sameSite: 'none',
    secure: true,
    partitioned: true,
    maxAge: TOKEN_MAX_AGE_MS,
    path: '/',
  });
}

function clearSessionCookie(res) {
  res.setHeader('X-Session-Clear', '1');
  res.clearCookie(TOKEN_COOKIE, { path: '/', sameSite: 'none', secure: true, partitioned: true });
}

// Verifies the session cookie AND re-checks the user still exists and is
// active on every request, so a deactivated account is locked out
// immediately rather than staying valid until the token expires.
async function requireAuth(req, res, next) {
  const token = getToken(req);
  let payload;
  if (!token) {
    const demoId = await demoUserId();
    if (!demoId) return res.status(401).json({ error: 'Not authenticated' });
    payload = { sub: demoId };
  } else {
    try {
      payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
      payload.fromToken = true;
    } catch {
      const demoId = await demoUserId();
      if (!demoId) return res.status(401).json({ error: 'Invalid or expired session' });
      payload = { sub: demoId };
    }
  }

  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (user && payload.fromToken && payload.pwv !== passwordStamp(user.password)) {
    clearSessionCookie(res);
    return res.status(401).json({ error: 'Password was changed — please sign in again' });
  }
  if (!user || !user.active) {
    clearSessionCookie(res);
    return res.status(401).json({ error: 'Account not found or disabled' });
  }

  // A franchisor is a read-only hub viewer: only the consolidated hub views
  // and their own session endpoints — never this shop's customers, bills or
  // settings, and never any write.
  if (user.role === 'franchisor') {
    const allowed = req.baseUrl === '/api/hub' || req.baseUrl === '/api/auth';
    const isRead = ['GET', 'HEAD'].includes(req.method) || req.path === '/logout';
    if (!allowed || !isRead) return res.status(403).json({ error: 'Franchisor accounts are read-only and limited to the hub views' });
  }

  req.user = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    permissions: user.permissions ? user.permissions.split(',').filter(Boolean) : [],
    maxDiscountPercent: user.maxDiscountPercent,
  };
  next();
}

// Non-blocking session check: returns the token payload if a valid session
// cookie is present, else null. Unlike requireAuth it never responds — for
// endpoints that serve BOTH logged-in and anonymous callers different data
// (e.g. GET /api/settings hides tax identifiers from anonymous LAN clients).
function readSession(req) {
  const token = getToken(req);
  if (!token) return process.env.DEMO_AUTOLOGIN === '1' ? { sub: 1, demo: true } : null;
  try {
    return jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
}

// Granular rights for non-admins (see User.permissions). Admins pass every
// check; a franchisor is read-only everywhere and so only ever passes
// 'reports'. Usage: router.post('/x', requirePerm('returns'), handler).
const PERMISSIONS = ['discount', 'returns', 'reports', 'inventory', 'customers', 'orders', 'purchasing'];
function hasPerm(user, perm) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'franchisor') return perm === 'reports';
  return user.permissions.includes(perm);
}
function requirePerm(perm) {
  return (req, res, next) => {
    if (!hasPerm(req.user, perm)) return res.status(403).json({ error: `You don't have the "${perm}" permission`, code: 'PERMISSION_DENIED' });
    next();
  };
}

// Step-up re-authentication: even on a long-lived "same device" session
// (see TOKEN_TTL above), a handful of actions re-check the password inline
// — creating/editing staff logins, changing shop/tax settings, and
// issuing refunds/store credit. Callers read the plaintext password from
// wherever their own request schema puts it (usually `confirmPassword`)
// and pass it here alongside the authenticated user's id.
//
// Same failed-attempt budget as loginLimiter (10 / 15min), tracked
// in-memory per user id — none of these routes are the actual /login
// endpoint, so loginLimiter never covers them, but a valid (e.g. stolen)
// session cookie could otherwise be used to brute-force the account
// password against this check with no throttling at all. A single-process
// in-memory Map matches how this app already runs (see docker-compose.yml:
// one backend instance, no clustering) — this is not meant to survive a
// restart, only to slow down an online guessing attempt while it's happening.
const FAILED_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const FAILED_ATTEMPT_LIMIT = 10;
const failedPasswordAttempts = new Map(); // userId -> { count, resetAt }

function tooManyFailedAttempts(userId) {
  const entry = failedPasswordAttempts.get(userId);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    failedPasswordAttempts.delete(userId);
    return false;
  }
  return entry.count >= FAILED_ATTEMPT_LIMIT;
}

function recordFailedAttempt(userId) {
  const entry = failedPasswordAttempts.get(userId);
  if (!entry || Date.now() > entry.resetAt) {
    failedPasswordAttempts.set(userId, { count: 1, resetAt: Date.now() + FAILED_ATTEMPT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

async function verifyPassword(userId, password) {
  if (!password) return false;
  if (tooManyFailedAttempts(userId)) return false;
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return false;
  const ok = await bcrypt.compare(password, user.password);
  if (ok) {
    failedPasswordAttempts.delete(userId);
  } else {
    recordFailedAttempt(userId);
  }
  return ok;
}

// Express middleware wrapping verifyPassword() — must run after requireAuth
// (needs req.user) and expects the plaintext password at
// req.body.confirmPassword. Responds with a distinct `code` so the frontend
// can show a "confirm your password" prompt instead of treating this like a
// session-expired 401.
async function requirePasswordConfirm(req, res, next) {
  const ok = await verifyPassword(req.user.id, req.body?.confirmPassword);
  if (!ok) {
    return res.status(401).json({ error: 'Confirm your password to continue', code: 'PASSWORD_CONFIRM_REQUIRED' });
  }
  next();
}

module.exports = {
  issueToken,
  setSessionCookie,
  clearSessionCookie,
  requireAuth,
  requireAdmin,
  requirePerm,
  hasPerm,
  PERMISSIONS,
  requirePasswordConfirm,
  verifyPassword,
  readSession,
  TOKEN_COOKIE,
};
