const MAX_BODY_BYTES = 65536;

export function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

export function getQuery(req) {
  const host = req.headers?.host || 'localhost';
  const url = new URL(req.url || '/', `http://${host}`);
  return url.searchParams;
}

export async function readJsonBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      return req.body;
    }
    const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body);
    return parseJsonText(raw);
  }

  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      const err = new Error('El cuerpo de la solicitud excede el tamaño permitido.');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(buf);
  }

  if (chunks.length === 0) {
    return {};
  }

  return parseJsonText(Buffer.concat(chunks).toString('utf8'));
}

function parseJsonText(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      const err = new Error('Se esperaba un objeto JSON.');
      err.statusCode = 400;
      throw err;
    }
    return parsed;
  } catch (cause) {
    if (cause.statusCode) throw cause;
    const err = new Error('JSON inválido en la solicitud.');
    err.statusCode = 400;
    throw err;
  }
}

export function handleApiError(res, err, fallbackMessage = 'Ocurrió un error interno.') {
  const status = err?.statusCode || 500;
  if (status >= 500) console.error(err);
  sendJson(res, status, {
    error: status >= 500 ? (err?.statusCode ? err.message : fallbackMessage) : err.message
  });
}
