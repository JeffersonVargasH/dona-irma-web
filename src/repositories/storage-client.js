import fs from 'node:fs/promises';
import path from 'node:path';
import { neon } from '@neondatabase/serverless';
import { createDomainError } from '../domain/order-rules.js';
import { DEFAULT_CATEGORIES, DEFAULT_TENANT, DEFAULT_TENANT_ID } from '../domain/tenant-rules.js';

export const SEED_PRODUCTS = [
  {
    id: 'tamal-clasico',
    tenantId: DEFAULT_TENANT_ID,
    category: 'tamal',
    categoryLabel: 'Tamales',
    name: 'Tamal clásico',
    description: 'Presentación tradicional (precio ref.)',
    unitPriceCents: 200,
    available: true,
    sortOrder: 1,
    updatedAt: new Date().toISOString()
  },
  {
    id: 'tamal-especial',
    tenantId: DEFAULT_TENANT_ID,
    category: 'tamal',
    categoryLabel: 'Tamales',
    name: 'Tamal especial / grande',
    description: 'Mayor tamaño y relleno (precio ref.)',
    unitPriceCents: 400,
    available: true,
    sortOrder: 2,
    updatedAt: new Date().toISOString()
  },
  {
    id: 'humita-dulce',
    tenantId: DEFAULT_TENANT_ID,
    category: 'humita',
    categoryLabel: 'Humitas',
    name: 'Humita dulce',
    description: 'Suave y tradicional para compartir (precio ref.)',
    unitPriceCents: 200,
    available: true,
    sortOrder: 3,
    updatedAt: new Date().toISOString()
  },
  {
    id: 'humita-salada',
    tenantId: DEFAULT_TENANT_ID,
    category: 'humita',
    categoryLabel: 'Humitas',
    name: 'Humita salada / con queso',
    description: 'Receta clásica cajamarquina (precio ref.)',
    unitPriceCents: 200,
    available: true,
    sortOrder: 4,
    updatedAt: new Date().toISOString()
  }
];

const LOCAL_DB_PATH = path.resolve(process.cwd(), '.local-data', 'dev-db.json');

export function getSqlClient() {
  if (process.env.DATABASE_URL) {
    return neon(process.env.DATABASE_URL);
  }
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    throw createDomainError('Falta configurar DATABASE_URL en el servidor.', 503);
  }
  return null;
}

let localWriteQueue = Promise.resolve();

export function writeLocalDb(db) {
  localWriteQueue = localWriteQueue.then(async () => {
    await fs.mkdir(path.dirname(LOCAL_DB_PATH), { recursive: true });
    await fs.writeFile(LOCAL_DB_PATH, JSON.stringify(db, null, 2), 'utf8');
  });
  return localWriteQueue;
}

function hydrateTenantSchema(db) {
  let dirty = false;

  if (!db.settings || typeof db.settings !== 'object') {
    db.settings = { ordersPaused: false };
    dirty = true;
  }

  if (!Array.isArray(db.tenants) || db.tenants.length === 0) {
    db.tenants = [
      {
        ...DEFAULT_TENANT,
        deliveryZones: DEFAULT_TENANT.deliveryZones.map((z) => ({ ...z })),
        ordersPaused: Boolean(db.settings.ordersPaused),
        updatedAt: new Date().toISOString()
      }
    ];
    dirty = true;
  }

  if (!Array.isArray(db.categories) || db.categories.length === 0) {
    db.categories = DEFAULT_CATEGORIES.map((c) => ({ tenantId: DEFAULT_TENANT_ID, ...c }));
    dirty = true;
  }

  for (const p of db.products) {
    if (!p.tenantId) {
      p.tenantId = DEFAULT_TENANT_ID;
      dirty = true;
    }
  }

  for (const o of db.orders) {
    if (!o.tenantId) {
      o.tenantId = DEFAULT_TENANT_ID;
      dirty = true;
    }
    if (!o.paymentStatus) {
      o.paymentStatus = 'pendiente';
      dirty = true;
    }
    if (o.deliveryZoneLabel === undefined) {
      o.deliveryZoneLabel = '';
      dirty = true;
    }
    if (o.depositCents === undefined || o.depositCents === null) {
      const paid = o.paymentStatus === 'yape_plin' || o.paymentStatus === 'efectivo';
      o.depositCents = paid ? Number(o.totalCents || 0) : 0;
      dirty = true;
    }
    if (o.remainingCents === undefined || o.remainingCents === null) {
      o.remainingCents = Math.max(0, Number(o.totalCents || 0) - Number(o.depositCents || 0));
      dirty = true;
    }
  }

  return dirty;
}

export async function readLocalDb() {
  try {
    const raw = await fs.readFile(LOCAL_DB_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.products) || !Array.isArray(parsed.orders)) {
      throw new Error('invalid_local_db');
    }
    const migrated = hydrateTenantSchema(parsed);
    if (migrated) {
      await writeLocalDb(parsed);
    }
    return parsed;
  } catch (err) {
    if (err.code !== 'ENOENT' && err.message !== 'invalid_local_db') throw err;
    const initial = {
      nextOrderSeq: 1001,
      nextOrderId: 1,
      nextItemId: 1,
      settings: { ordersPaused: false },
      tenants: [
        {
          ...DEFAULT_TENANT,
          deliveryZones: DEFAULT_TENANT.deliveryZones.map((z) => ({ ...z })),
          updatedAt: new Date().toISOString()
        }
      ],
      categories: DEFAULT_CATEGORIES.map((c) => ({ tenantId: DEFAULT_TENANT_ID, ...c })),
      products: SEED_PRODUCTS.map((p) => ({ ...p })),
      orders: []
    };
    await writeLocalDb(initial);
    return initial;
  }
}

export const defaultStorage = {
  getSqlClient,
  readLocalDb,
  writeLocalDb
};
