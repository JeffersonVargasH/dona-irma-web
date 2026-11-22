import { handleApiError, readJsonBody, sendJson } from '../../src/http/json-http.js';
import {
  clearSessionCookie,
  createSessionToken,
  getAuthConfig,
  getClientIp,
  isAdminAuthenticated,
  loginRateLimiter,
  setSessionCookie,
  verifyPassword
} from '../../src/services/auth-service.js';

export default async function handler(req, res) {
  if (req.method === 'GET') {
    return sendJson(res, 200, { authenticated: isAdminAuthenticated(req) });
  }

  if (req.method === 'DELETE') {
    clearSessionCookie(res, req);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Método no permitido.' });
  }

  try {
    const clientIp = getClientIp(req);
    const rate = loginRateLimiter.check(clientIp);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      return sendJson(res, 429, {
        error: `Demasiados intentos fallidos. Espera ${Math.ceil(rate.retryAfterSeconds / 60)} min para volver a intentar.`
      });
    }

    const { passwordHash, sessionSecret } = getAuthConfig();
    if (!passwordHash || sessionSecret.length < 16) {
      return sendJson(res, 503, {
        error: 'Falta configurar ADMIN_PASSWORD_HASH o SESSION_SECRET en el servidor.'
      });
    }

    const body = await readJsonBody(req);
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!verifyPassword(password, passwordHash)) {
      loginRateLimiter.recordFailure(clientIp);
      return sendJson(res, 401, { error: 'Clave incorrecta.' });
    }

    loginRateLimiter.clear(clientIp);
    const token = createSessionToken(sessionSecret);
    setSessionCookie(res, token, req);
    return sendJson(res, 200, { authenticated: true });
  } catch (err) {
    return handleApiError(res, err, 'No se pudo iniciar sesión.');
  }
}
