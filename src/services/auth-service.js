import crypto from 'node:crypto';
import { DEFAULT_TENANT_ID } from '../domain/tenant-rules.js';
import { sendJson } from '../http/json-http.js';

export const COOKIE_NAME = 'di_admin_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export function getAuthConfig() {
  return {
    passwordHash: process.env.ADMIN_PASSWORD_HASH || '',
    sessionSecret: process.env.SESSION_SECRET || ''
  };
}

export function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;

  const [, saltHex, expectedHex] = parts;
  if (!saltHex || !expectedHex || !/^[0-9a-f]+$/i.test(expectedHex)) return false;

  try {
    const derived = crypto.scryptSync(password, saltHex, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function signPayload(payloadB64, secret) {
  return crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('base64url');
}

export function createSessionToken(secret, { tenantId = DEFAULT_TENANT_ID } = {}) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payloadB64 = Buffer.from(
    JSON.stringify({ role: 'admin', tenantId: tenantId || DEFAULT_TENANT_ID, exp }),
    'utf8'
  ).toString('base64url');
  const signature = signPayload(payloadB64, secret);
  return `${payloadB64}.${signature}`;
}

export function getSessionPayload(token, secret) {
  if (typeof token !== 'string' || typeof secret !== 'string' || secret.length < 16) {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return null;

  const expectedSig = signPayload(payloadB64, secret);
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!payload || payload.role !== 'admin' || typeof payload.exp !== 'number') {
      return null;
    }
    if (payload.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      role: 'admin',
      tenantId: typeof payload.tenantId === 'string' && payload.tenantId ? payload.tenantId : DEFAULT_TENANT_ID,
      exp: payload.exp
    };
  } catch {
    return null;
  }
}

export function verifySessionToken(token, secret) {
  return Boolean(getSessionPayload(token, secret));
}

export function parseCookies(req) {
  const header = req.headers?.cookie;
  const result = {};
  if (!header || typeof header !== 'string') return result;

  for (const pair of header.split(';')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function shouldUseSecureCookie(req) {
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') return true;
  if (req.headers?.['x-forwarded-proto'] === 'https') return true;
  return Boolean(req.socket?.encrypted);
}

export function setSessionCookie(res, token, req) {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SECONDS}`
  ];
  if (shouldUseSecureCookie(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res, req) {
  const parts = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0'
  ];
  if (shouldUseSecureCookie(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function getAdminSession(req) {
  const { sessionSecret } = getAuthConfig();
  if (!sessionSecret) return null;
  const cookies = parseCookies(req);
  return getSessionPayload(cookies[COOKIE_NAME], sessionSecret);
}

export function isAdminAuthenticated(req) {
  return Boolean(getAdminSession(req));
}

export function requireAdmin(req, res) {
  const session = getAdminSession(req);
  if (!session) {
    sendJson(res, 401, { error: 'No autorizado. Inicia sesión en el panel.' });
    return false;
  }
  req.adminSession = session;
  return true;
}

export function getClientIp(req) {
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function createLoginRateLimiter({ maxAttempts = 5, windowMs = 15 * 60 * 1000 } = {}) {
  const attempts = new Map();

  function prune(key, now) {
    const list = (attempts.get(key) || []).filter((ts) => now - ts < windowMs);
    if (list.length === 0) attempts.delete(key);
    else attempts.set(key, list);
    return list;
  }

  return {
    check(key, now = Date.now()) {
      const list = prune(key, now);
      if (list.length >= maxAttempts) {
        const oldest = list[0];
        const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
        return { allowed: false, retryAfterSeconds };
      }
      return { allowed: true, retryAfterSeconds: 0 };
    },
    recordFailure(key, now = Date.now()) {
      const list = prune(key, now);
      list.push(now);
      attempts.set(key, list);
    },
    clear(key) {
      attempts.delete(key);
    }
  };
}

export const loginRateLimiter = createLoginRateLimiter();
