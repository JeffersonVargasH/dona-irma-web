import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';

import adminCatalogHandler from './api/admin/catalog.js';
import adminLoginHandler from './api/admin/login.js';
import adminOrderUpdateHandler from './api/admin/order-update.js';
import adminOrdersHandler from './api/admin/orders.js';
import adminSettingsHandler from './api/admin/settings.js';
import adminTenantHandler from './api/admin/tenant.js';
import catalogHandler from './api/catalog.js';
import ordersIndexHandler from './api/orders/index.js';
import ordersTrackHandler from './api/orders/track.js';

const ROOT_DIR = process.cwd();
const PUBLIC_DIR = path.resolve(ROOT_DIR, 'public');
const PORT = Number(process.env.PORT || 4173);
const HOST = '127.0.0.1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const API_ROUTES = {
  '/api/catalog': catalogHandler,
  '/api/orders': ordersIndexHandler,
  '/api/orders/track': ordersTrackHandler,
  '/api/admin/login': adminLoginHandler,
  '/api/admin/orders': adminOrdersHandler,
  '/api/admin/order-update': adminOrderUpdateHandler,
  '/api/admin/catalog': adminCatalogHandler,
  '/api/admin/settings': adminSettingsHandler,
  '/api/admin/tenant': adminTenantHandler
};

async function loadEnvFile(filename) {
  try {
    const raw = await fs.readFile(path.join(ROOT_DIR, filename), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.warn(`[dev] No se pudo leer ${filename}: ${err.message}`);
    }
  }
}

function configureLocalFallbacks() {
  if (process.env.VERCEL) return;

  let usingDemoAuth = false;
  if (!process.env.ADMIN_PASSWORD_HASH) {
    const saltHex = crypto.randomBytes(16).toString('hex');
    const derivedHex = crypto.scryptSync('dona-irma-dev', saltHex, 64).toString('hex');
    process.env.ADMIN_PASSWORD_HASH = `scrypt$${saltHex}$${derivedHex}`;
    usingDemoAuth = true;
  }

  if (!process.env.SESSION_SECRET) {
    process.env.SESSION_SECRET = crypto.randomBytes(32).toString('hex');
  }

  const dbMode = process.env.DATABASE_URL ? 'Neon Postgres (DATABASE_URL)' : 'JSON local (.local-data/dev-db.json)';
  console.log(`[dev] Almacenamiento: ${dbMode}`);
  if (usingDemoAuth) {
    console.log('[dev] Auth local sin .env.local -> clave de prueba en /admin: dona-irma-dev');
  }
}

function attachVercelResponseHelpers(res) {
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(payload));
  };
  return res;
}

async function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.end('Method Not Allowed');
    return;
  }

  const normalized = pathname.replace(/\/+$/, '') || '/';
  const lower = normalized.toLowerCase();
  if (lower.includes('..') || lower.includes('.env')) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  let candidate = normalized === '/' ? '/index.html' : normalized;
  if (!path.extname(candidate)) {
    candidate = `${candidate}.html`;
  }

  const relPath = candidate.replace(/^\/+/, '');
  const fullPath = path.resolve(PUBLIC_DIR, relPath);
  if (!fullPath.startsWith(PUBLIC_DIR + path.sep)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  try {
    const stat = await fs.stat(fullPath);
    if (!stat.isFile()) {
      res.statusCode = 404;
      res.end('Not Found');
      return;
    }

    const ext = path.extname(fullPath).toLowerCase();
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const content = await fs.readFile(fullPath);
    res.end(content);
  } catch (err) {
    if (err.code === 'ENOENT') {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('404 Not Found');
      return;
    }
    res.statusCode = 500;
    res.end('Internal Server Error');
  }
}

await loadEnvFile('.env.local');
configureLocalFallbacks();

const server = http.createServer(async (req, res) => {
  attachVercelResponseHelpers(res);
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  const cleanPath = url.pathname.replace(/\/+$/, '') || '/';

  if (cleanPath.startsWith('/api/')) {
    const handler = API_ROUTES[cleanPath];
    if (!handler) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Endpoint no encontrado.' }));
      return;
    }
    await handler(req, res);
    return;
  }

  await serveStatic(req, res, url.pathname);
});

server.listen(PORT, HOST, () => {
  console.log(`[dev] Servidor Doña Irma corriendo en http://${HOST}:${PORT}`);
});
