import assert from 'node:assert/strict';
import test from 'node:test';

import {
  classifyOrderPriority,
  computeProductionSummary,
  filterOrders,
  sortOrdersByPriority
} from '../public/js/shared/order-priority.js';
import {
  createLoginRateLimiter,
  createSessionToken,
  getSessionPayload,
  verifyPassword,
  verifySessionToken
} from '../src/services/auth-service.js';
import {
  computeDailyCashSummary,
  reconcilePaymentAndDeposit,
  toPublicTrackOrder,
  validateOrderPatchPayload,
  validateOrderPayload
} from '../src/domain/order-rules.js';
import { validateTenantPatchPayload } from '../src/domain/tenant-rules.js';
import { createCatalogService } from '../src/services/catalog-service.js';
import { createOrderService } from '../src/services/order-service.js';
import { createOrderRepository } from '../src/repositories/order-repository.js';
import { buildQrSvgString, generateQrMatrix } from '../public/js/shared/qr-svg.js';
import crypto from 'node:crypto';

const FIXED_NOW = new Date(2026, 10, 18, 12, 0, 0); // 2026-11-18 12:00 local

test('classifyOrderPriority clasifica correctamente rojo (Hoy/Atrasado), naranja (Mañana/Pasado) y verde (3+ días)', () => {
  assert.equal(classifyOrderPriority({ status: 'nuevo', scheduledFor: 'Hoy' }, FIXED_NOW).level, 'urgent');
  assert.equal(classifyOrderPriority({ status: 'nuevo', scheduledFor: '2026-11-18' }, FIXED_NOW).level, 'urgent');

  const past = classifyOrderPriority({ status: 'preparando', scheduledFor: '2026-11-17' }, FIXED_NOW);
  assert.equal(past.level, 'urgent');
  assert.equal(past.shortLabel, 'ATRASADO');

  const tomorrow = classifyOrderPriority({ status: 'nuevo', scheduledFor: 'Mañana' }, FIXED_NOW);
  assert.equal(tomorrow.level, 'soon');
  assert.equal(tomorrow.shortLabel, 'MAÑANA');

  const isoTomorrow = classifyOrderPriority({ status: 'nuevo', scheduledFor: '2026-11-19 · 9am' }, FIXED_NOW);
  assert.equal(isoTomorrow.level, 'soon');
  assert.equal(isoTomorrow.rank, 2);

  const dayAfter = classifyOrderPriority({ status: 'nuevo', scheduledFor: 'Pasado mañana' }, FIXED_NOW);
  assert.equal(dayAfter.level, 'soon');
  assert.equal(dayAfter.rank, 3);

  const isoDayAfter = classifyOrderPriority({ status: 'nuevo', scheduledFor: '2026-11-20' }, FIXED_NOW);
  assert.equal(isoDayAfter.level, 'soon');
  assert.equal(isoDayAfter.shortLabel, 'EN 2 DÍAS');

  const future = classifyOrderPriority({ status: 'nuevo', scheduledFor: '2026-11-23 · Por la mañana' }, FIXED_NOW);
  assert.equal(future.level, 'planned');
  assert.equal(future.shortLabel, 'PROGRAMADO');

  const saturdayMorning = classifyOrderPriority({ status: 'nuevo', scheduledFor: 'Sábado por la mañana' }, FIXED_NOW);
  assert.equal(saturdayMorning.level, 'planned');

  assert.equal(classifyOrderPriority({ status: 'entregado', scheduledFor: 'Hoy' }, FIXED_NOW).level, 'done');
  assert.equal(classifyOrderPriority({ status: 'cancelado', scheduledFor: 'Hoy' }, FIXED_NOW).level, 'done');
});

test('sortOrdersByPriority coloca urgentes primero, luego pronto, luego programado (FIFO por igual prioridad)', () => {
  const sample = [
    { id: 1, status: 'nuevo', scheduledFor: '2026-11-25', createdAt: '2026-11-18T08:00:00Z' },
    { id: 2, status: 'nuevo', scheduledFor: 'Mañana', createdAt: '2026-11-18T09:00:00Z' },
    { id: 3, status: 'nuevo', scheduledFor: 'Hoy', createdAt: '2026-11-18T11:00:00Z' },
    { id: 4, status: 'nuevo', scheduledFor: 'Hoy', createdAt: '2026-11-18T07:00:00Z' }
  ];

  const sorted = sortOrdersByPriority(sample, FIXED_NOW);
  assert.deepEqual(sorted.map((o) => o.id), [4, 3, 2, 1]);
});

test('computeProductionSummary suma solo pedidos en nuevo y preparando', () => {
  const orders = [
    {
      id: 1,
      status: 'nuevo',
      scheduledFor: 'Hoy',
      totalUnits: 10,
      totalCents: 2000,
      createdAt: FIXED_NOW.toISOString(),
      items: [{ productNameSnapshot: 'Tamal clásico', quantity: 10 }]
    },
    {
      id: 2,
      status: 'preparando',
      scheduledFor: 'Mañana',
      totalUnits: 5,
      totalCents: 750,
      createdAt: FIXED_NOW.toISOString(),
      items: [{ productNameSnapshot: 'Humita dulce', quantity: 5 }]
    },
    {
      id: 3,
      status: 'listo',
      scheduledFor: 'Hoy',
      totalUnits: 4,
      totalCents: 1000,
      createdAt: FIXED_NOW.toISOString(),
      items: [{ productNameSnapshot: 'Tamal clásico', quantity: 4 }]
    },
    {
      id: 4,
      status: 'cancelado',
      scheduledFor: 'Hoy',
      totalUnits: 8,
      totalCents: 1600,
      createdAt: FIXED_NOW.toISOString(),
      items: [{ productNameSnapshot: 'Tamal clásico', quantity: 8 }]
    }
  ];

  const summary = computeProductionSummary(orders, FIXED_NOW);
  assert.equal(summary.nuevoCount, 1);
  assert.equal(summary.preparandoCount, 1);
  assert.equal(summary.listoCount, 1);
  assert.equal(summary.urgentCount, 2); // pedidos 1 y 3 (listo aún no entregado)
  assert.equal(summary.pendingOrdersCount, 2);
  assert.equal(summary.pendingUnitsTotal, 15);
  assert.equal(summary.todaySalesCents, 3750);
  assert.equal(summary.productCounts.get('Tamal clásico'), 10);
  assert.equal(summary.productCounts.get('Humita dulce'), 5);
});

test('filterOrders filtra urgentes, eventos, sin-delivery y texto', () => {
  const orders = [
    {
      orderCode: 'DI-1001',
      customerName: 'Ana Torres',
      customerPhone: '987111222',
      deliveryMode: 'delivery',
      deliveryAddress: 'Jr. Lima 100',
      deliveryFeeCents: 0,
      status: 'nuevo',
      scheduledFor: 'Hoy',
      totalUnits: 6
    },
    {
      orderCode: 'DI-1002',
      customerName: 'Luis Vega',
      customerPhone: '911222333',
      deliveryMode: 'recojo',
      deliveryAddress: '',
      deliveryFeeCents: 0,
      status: 'nuevo',
      scheduledFor: '2026-11-24',
      totalUnits: 18
    },
    {
      orderCode: 'DI-1003',
      customerName: 'Rosa Paredes',
      customerPhone: '944555666',
      deliveryMode: 'recojo',
      deliveryAddress: '',
      deliveryFeeCents: 0,
      status: 'nuevo',
      scheduledFor: 'Mañana',
      totalUnits: 24
    }
  ];

  assert.deepEqual(filterOrders(orders, { filter: 'urgentes', now: FIXED_NOW }).map((o) => o.orderCode), ['DI-1001']);
  assert.deepEqual(filterOrders(orders, { filter: 'eventos', now: FIXED_NOW }).map((o) => o.orderCode), ['DI-1002', 'DI-1003']);
  assert.deepEqual(filterOrders(orders, { filter: 'sin-delivery', now: FIXED_NOW }).map((o) => o.orderCode), ['DI-1001']);
  assert.deepEqual(filterOrders(orders, { query: 'vega', now: FIXED_NOW }).map((o) => o.orderCode), ['DI-1002']);
});

test('Seguridad: toPublicTrackOrder oculta PII y validateOrderPayload ignora precios manipulados', () => {
  const fullOrder = {
    orderCode: 'DI-1099',
    trackingToken: 'secret-token-should-not-leak',
    status: 'preparando',
    customerName: 'Carlos Mendoza',
    customerPhone: '987654321',
    phoneLast4: '4321',
    deliveryMode: 'delivery',
    deliveryAddress: 'Jr. Privado 999',
    scheduledFor: 'Hoy',
    notes: 'Nota secreta',
    subtotalCents: 1350,
    deliveryFeeCents: 500,
    totalCents: 1850,
    totalUnits: 7,
    items: [{ productNameSnapshot: 'Tamal clásico', unitPriceCents: 250, quantity: 3, lineTotalCents: 750 }],
    createdAt: '2026-11-18T10:00:00Z',
    updatedAt: '2026-11-18T10:05:00Z'
  };

  const pub = toPublicTrackOrder(fullOrder);
  assert.equal(pub.customerFirstName, 'Carlos');
  assert.equal('customerPhone' in pub, false);
  assert.equal('phoneLast4' in pub, false);
  assert.equal('deliveryAddress' in pub, false);
  assert.equal('notes' in pub, false);
  assert.equal('trackingToken' in pub, false);

  const check = validateOrderPayload({
    customerName: 'Ana Demo',
    customerPhone: '999888777',
    deliveryMode: 'recojo',
    items: [{ productId: 'humita-dulce', quantity: 2, unitPriceCents: 1 }],
    subtotalCents: 2,
    deliveryFeeCents: 0
  });
  assert.equal(check.valid, true);
  assert.equal('unitPriceCents' in check.data.items[0], false);
  assert.equal('subtotalCents' in check.data, false);
});

test('Seguridad: verifySessionToken y verifyPassword rechazan credenciales adulteradas', () => {
  const secret = 'test-secret-of-at-least-32-characters-12345';
  const token = createSessionToken(secret);
  assert.equal(verifySessionToken(token, secret), true);
  assert.equal(verifySessionToken(token + 'x', secret), false);
  assert.equal(verifySessionToken(token, 'other-secret-of-at-least-32-characters'), false);

  const salt = '00112233445566778899aabbccddeeff';
  const hash = crypto.scryptSync('clave-segura', salt, 64).toString('hex');
  const stored = `scrypt$${salt}$${hash}`;
  assert.equal(verifyPassword('clave-segura', stored), true);
  assert.equal(verifyPassword('clave-erronea', stored), false);
});

test('Arquitectura DIP: orderService y catalogService recalculan precios usando repositorios inyectados', async () => {
  const fakeCatalogRepo = {
    async findAll({ includeUnavailable = false } = {}) {
      const all = [
        { id: 'tamal-clasico', name: 'Tamal clásico', unitPriceCents: 250, available: true },
        { id: 'tamal-pausado', name: 'Tamal pausado', unitPriceCents: 500, available: false }
      ];
      return includeUnavailable ? all : all.filter((p) => p.available);
    },
    async upsert(data) {
      return data;
    }
  };

  let insertedOrder = null;
  const fakeOrderRepo = {
    async insertOrder(orderData) {
      insertedOrder = { id: 99, orderCode: 'DI-9999', status: 'nuevo', ...orderData };
      return insertedOrder;
    }
  };

  const catalogSvc = createCatalogService({ catalogRepo: fakeCatalogRepo });
  const visible = await catalogSvc.listCatalog({ includeUnavailable: false });
  assert.equal(visible.length, 1);

  const orderSvc = createOrderService({ orderRepo: fakeOrderRepo, catalogRepo: fakeCatalogRepo });
  const created = await orderSvc.createOrder(
    {
      customerName: 'Ana Prueba',
      customerPhone: '999888777',
      phoneLast4: '8777',
      deliveryMode: 'recojo',
      deliveryAddress: '',
      scheduledFor: 'Hoy',
      notes: '',
      deliveryFeeCents: 999, // debe ignorarse en source: 'web'
      items: [{ productId: 'tamal-clasico', quantity: 3 }]
    },
    { source: 'web' }
  );

  assert.equal(created.subtotalCents, 750);
  assert.equal(created.deliveryFeeCents, 0);
  assert.equal(created.totalCents, 750);
  assert.equal(created.totalUnits, 3);
  assert.match(created.trackingToken, /^[a-f0-9]{32}$/);

  await assert.rejects(
    () =>
      orderSvc.createOrder(
        {
          customerName: 'Ana Prueba',
          customerPhone: '999888777',
          phoneLast4: '8777',
          deliveryMode: 'recojo',
          deliveryAddress: '',
          scheduledFor: 'Hoy',
          notes: '',
          items: [{ productId: 'tamal-pausado', quantity: 1 }]
        },
        { source: 'web' }
      ),
    /no está disponible/
  );
});

test('Flujo por_confirmar, paymentStatus, pausa web y rate limiter de login', async () => {
  const validPatch = validateOrderPatchPayload({ id: 5, status: 'nuevo', paymentStatus: 'yape_plin' });
  assert.equal(validPatch.valid, true);
  assert.equal(validPatch.patch.paymentStatus, 'yape_plin');

  const invalidPatch = validateOrderPatchPayload({ id: 5, paymentStatus: 'bitcoin' });
  assert.equal(invalidPatch.valid, false);

  let paused = false;
  const repoCatalog = {
    async findAll() {
      return [{ id: 'tamal-clasico', name: 'Tamal clásico', unitPriceCents: 250, available: true }];
    },
    async getStoreSettings() {
      return { ordersPaused: paused };
    }
  };
  const repoOrder = {
    async insertOrder(data) {
      return { id: 1, orderCode: 'DI-2000', ...data };
    }
  };
  const svc = createOrderService({ orderRepo: repoOrder, catalogRepo: repoCatalog });
  const webOrder = await svc.createOrder(
    {
      customerName: 'Luis',
      customerPhone: '988777666',
      phoneLast4: '7666',
      deliveryMode: 'recojo',
      deliveryAddress: '',
      scheduledFor: 'Hoy',
      notes: '',
      items: [{ productId: 'tamal-clasico', quantity: 2 }]
    },
    { source: 'web' }
  );
  assert.equal(webOrder.status, 'por_confirmar');
  assert.equal(webOrder.paymentStatus, 'pendiente');

  const manualOrder = await svc.createOrder(
    {
      customerName: 'Luis',
      customerPhone: '988777666',
      phoneLast4: '7666',
      deliveryMode: 'recojo',
      deliveryAddress: '',
      scheduledFor: 'Hoy',
      notes: '',
      items: [{ productId: 'tamal-clasico', quantity: 2 }]
    },
    { source: 'manual' }
  );
  assert.equal(manualOrder.status, 'nuevo');

  paused = true;
  await assert.rejects(
    () =>
      svc.createOrder(
        {
          customerName: 'Luis',
          customerPhone: '988777666',
          phoneLast4: '7666',
          deliveryMode: 'recojo',
          deliveryAddress: '',
          scheduledFor: 'Hoy',
          notes: '',
          items: [{ productId: 'tamal-clasico', quantity: 1 }]
        },
        { source: 'web' }
      ),
    /cerramos pedidos web/
  );

  const limiter = createLoginRateLimiter({ maxAttempts: 3, windowMs: 60000 });
  assert.equal(limiter.check('1.2.3.4', 1000).allowed, true);
  limiter.recordFailure('1.2.3.4', 1000);
  limiter.recordFailure('1.2.3.4', 2000);
  limiter.recordFailure('1.2.3.4', 3000);
  assert.equal(limiter.check('1.2.3.4', 4000).allowed, false);
  limiter.clear('1.2.3.4');
  assert.equal(limiter.check('1.2.3.4', 5000).allowed, true);
});

test('Multi-tenant seguridad: aislamiento entre negocios, validación tenant, zonas delivery, caja y QR', async () => {
  // 1. Token firmado incluye tenantId inalterable
  const secret = 'super-secret-multi-tenant-key-123456';
  const tokenB = createSessionToken(secret, { tenantId: 'pasteleria-sol' });
  const payloadB = getSessionPayload(tokenB, secret);
  assert.equal(payloadB?.tenantId, 'pasteleria-sol');

  // 2. Aislamiento estricto: Tenant A no puede ver ni actualizar pedidos de Tenant B
  const inMemoryDb = {
    nextOrderSeq: 1001,
    nextOrderId: 1,
    nextItemId: 1,
    products: [],
    orders: [
      { id: 10, tenantId: 'dona-irma', orderCode: 'DI-1010', status: 'nuevo', subtotalCents: 500, deliveryFeeCents: 0, totalCents: 500, createdAt: '2026-11-21T10:00:00Z' },
      { id: 11, tenantId: 'pasteleria-sol', orderCode: 'DI-1011', status: 'nuevo', subtotalCents: 800, deliveryFeeCents: 0, totalCents: 800, createdAt: '2026-11-21T11:00:00Z' }
    ]
  };
  const fakeStorage = {
    getSqlClient: () => null,
    readLocalDb: async () => inMemoryDb,
    writeLocalDb: async () => {}
  };
  const isolatedOrderRepo = createOrderRepository(fakeStorage);
  const ordersA = await isolatedOrderRepo.findAllAdmin({ tenantId: 'dona-irma' });
  assert.deepEqual(ordersA.map((o) => o.id), [10]);
  await assert.rejects(
    () => isolatedOrderRepo.updateById(11, { status: 'entregado' }, { tenantId: 'dona-irma' }),
    /Pedido no encontrado/
  );

  // 3. Validación anti-XSS / CSS injection en configuración de tenant
  assert.equal(validateTenantPatchPayload({ pickupMapsUrl: 'javascript:alert(1)' }).valid, false);
  assert.equal(validateTenantPatchPayload({ themePreset: 'neon;body{display:none}' }).valid, false);
  assert.equal(validateTenantPatchPayload({ categories: [] }).valid, false);
  assert.equal(
    validateTenantPatchPayload({
      name: 'Pastelería Sol',
      themePreset: 'cacao',
      pickupMapsUrl: 'https://www.google.com/maps/place/Cajamarca',
      deliveryZones: [{ label: 'Centro', feeCents: 500 }],
      categories: [{ label: 'Tortas' }, { label: 'Bebidas' }]
    }).valid,
    true
  );

  // 4. Tarifa de zona delivery calculada en servidor
  const tenantRepo = {
    async findById() {
      return {
        id: 'dona-irma',
        ordersPaused: false,
        deliveryZones: [{ id: 'banos-inca', label: 'Baños del Inca', feeCents: 800 }]
      };
    }
  };
  const catRepo = {
    async findAll() {
      return [{ id: 'tamal-clasico', name: 'Tamal clásico', unitPriceCents: 250, available: true }];
    }
  };
  const ordRepo = {
    async insertOrder(data) {
      return data;
    }
  };
  const svc = createOrderService({ orderRepo: ordRepo, catalogRepo: catRepo, tenantRepo });
  const deliveryOrder = await svc.createOrder(
    {
      customerName: 'Rosa',
      customerPhone: '987654321',
      phoneLast4: '4321',
      deliveryMode: 'delivery',
      deliveryZoneId: 'banos-inca',
      deliveryAddress: 'Av. Los Incas 123',
      scheduledFor: 'Hoy',
      notes: '',
      items: [{ productId: 'tamal-clasico', quantity: 2 }]
    },
    { tenantId: 'dona-irma', source: 'web' }
  );
  assert.equal(deliveryOrder.subtotalCents, 500);
  assert.equal(deliveryOrder.deliveryFeeCents, 800);
  assert.equal(deliveryOrder.deliveryZoneLabel, 'Baños del Inca');
  assert.equal(deliveryOrder.totalCents, 1300);

  // 5. Resumen de caja diario
  const cash = computeDailyCashSummary(
    [
      { status: 'entregado', paymentStatus: 'yape_plin', totalCents: 1500, createdAt: FIXED_NOW.toISOString() },
      { status: 'listo', paymentStatus: 'efectivo', totalCents: 800, createdAt: FIXED_NOW.toISOString() },
      { status: 'nuevo', paymentStatus: 'pendiente', totalCents: 500, createdAt: FIXED_NOW.toISOString() },
      { status: 'cancelado', paymentStatus: 'efectivo', totalCents: 9999, createdAt: FIXED_NOW.toISOString() }
    ],
    FIXED_NOW
  );
  assert.equal(cash.yapePlinCents, 1500);
  assert.equal(cash.efectivoCents, 800);
  assert.equal(cash.pendienteCents, 500);
  assert.equal(cash.totalCents, 2800);

  // 6. Generador QR SVG nativo
  const matrix = generateQrMatrix('https://mercali.app/dona-irma');
  assert.equal(matrix.length, matrix[0].length);
  assert.ok(matrix.length >= 25);
  const svg = buildQrSvgString('https://mercali.app/dona-irma');
  assert.ok(svg.startsWith('<svg ') && svg.includes('</svg>'));
});

test('Resumen de cocina agrupado por ventanas (Hoy, Mañana, Próximos) y exclusión de estados', () => {
  const orders = [
    {
      id: 1,
      status: 'nuevo',
      scheduledFor: 'Hoy',
      totalUnits: 4,
      totalCents: 1000,
      createdAt: FIXED_NOW.toISOString(),
      items: [{ productNameSnapshot: 'Tamal clásico', quantity: 4 }]
    },
    {
      id: 2,
      status: 'preparando',
      scheduledFor: 'Mañana',
      totalUnits: 6,
      totalCents: 900,
      createdAt: FIXED_NOW.toISOString(),
      items: [{ productNameSnapshot: 'Humita dulce', quantity: 6 }]
    },
    {
      id: 3,
      status: 'nuevo',
      scheduledFor: '2026-11-25',
      totalUnits: 10,
      totalCents: 2500,
      createdAt: FIXED_NOW.toISOString(),
      items: [{ productNameSnapshot: 'Tamal clásico', quantity: 10 }]
    },
    {
      id: 4,
      status: 'por_confirmar',
      scheduledFor: 'Hoy',
      totalUnits: 8,
      totalCents: 2000,
      createdAt: FIXED_NOW.toISOString(),
      items: [{ productNameSnapshot: 'Tamal clásico', quantity: 8 }]
    },
    {
      id: 5,
      status: 'listo',
      scheduledFor: 'Hoy',
      totalUnits: 3,
      totalCents: 750,
      createdAt: FIXED_NOW.toISOString(),
      items: [{ productNameSnapshot: 'Tamal clásico', quantity: 3 }]
    },
    {
      id: 6,
      status: 'rechazado',
      scheduledFor: 'Hoy',
      totalUnits: 5,
      totalCents: 1250,
      createdAt: FIXED_NOW.toISOString(),
      items: [{ productNameSnapshot: 'Tamal clásico', quantity: 5 }]
    }
  ];

  const summary = computeProductionSummary(orders, FIXED_NOW);
  assert.equal(summary.pendingOrdersCount, 3);
  assert.equal(summary.pendingUnitsTotal, 20);
  assert.equal(summary.windows.hoy.unitsTotal, 4);
  assert.equal(summary.windows.hoy.productCounts.get('Tamal clásico'), 4);
  assert.equal(summary.windows.manana.unitsTotal, 6);
  assert.equal(summary.windows.manana.productCounts.get('Humita dulce'), 6);
  assert.equal(summary.windows.proximos.unitsTotal, 10);
  assert.equal(summary.windows.proximos.productCounts.get('Tamal clásico'), 10);
});

test('Adelanto/saldo, recálculo seguro al editar pedido y limpieza de fantasmas (>24h)', async () => {
  // 1. Coherencia paymentStatus <-> depositCents
  const paidSync = reconcilePaymentAndDeposit({
    currentTotalCents: 1000,
    currentDepositCents: 0,
    currentPaymentStatus: 'pendiente',
    nextTotalCents: 1000,
    nextPaymentStatusInput: 'yape_plin'
  });
  assert.equal(paidSync.depositCents, 1000);
  assert.equal(paidSync.remainingCents, 0);

  const partialSync = reconcilePaymentAndDeposit({
    currentTotalCents: 1000,
    currentDepositCents: 0,
    currentPaymentStatus: 'pendiente',
    nextTotalCents: 1000,
    nextDepositCentsInput: 500
  });
  assert.equal(partialSync.paymentStatus, 'parcial');
  assert.equal(partialSync.depositCents, 500);
  assert.equal(partialSync.remainingCents, 500);

  assert.throws(
    () =>
      reconcilePaymentAndDeposit({
        currentTotalCents: 1000,
        currentDepositCents: 0,
        currentPaymentStatus: 'pendiente',
        nextTotalCents: 1000,
        nextDepositCentsInput: 1200
      }),
    /entre S\/ 0\.00 y el total/
  );

  // 2. Servicio con edición de ítems, subida y bajada de total, y bloqueo en entregados
  const db = {
    nextOrderSeq: 1005,
    nextOrderId: 5,
    nextItemId: 10,
    settings: { ordersPaused: false },
    tenants: [{ id: 'dona-irma', deliveryZones: [{ id: 'centro', label: 'Centro', feeCents: 500 }] }],
    categories: [{ tenantId: 'dona-irma', id: 'tamal', label: 'Tamales', sortOrder: 1 }],
    products: [
      { id: 'tamal-clasico', tenantId: 'dona-irma', name: 'Tamal clásico', unitPriceCents: 250, available: true },
      { id: 'humita-dulce', tenantId: 'dona-irma', name: 'Humita dulce', unitPriceCents: 150, available: true }
    ],
    orders: [
      {
        id: 1,
        tenantId: 'dona-irma',
        orderCode: 'DI-1001',
        trackingToken: 'a'.repeat(32),
        status: 'nuevo',
        paymentStatus: 'yape_plin',
        customerName: 'Elena Ruiz',
        customerPhone: '947111222',
        phoneLast4: '1222',
        deliveryMode: 'recojo',
        deliveryZoneLabel: '',
        deliveryAddress: '',
        scheduledFor: 'Hoy',
        notes: '',
        subtotalCents: 1000,
        deliveryFeeCents: 0,
        totalCents: 1000,
        depositCents: 1000,
        remainingCents: 0,
        totalUnits: 4,
        source: 'web',
        createdAt: FIXED_NOW.toISOString(),
        updatedAt: FIXED_NOW.toISOString(),
        items: [{ productId: 'tamal-clasico', productNameSnapshot: 'Tamal clásico', unitPriceCents: 250, quantity: 4, lineTotalCents: 1000 }]
      },
      {
        id: 2,
        tenantId: 'dona-irma',
        orderCode: 'DI-1002',
        trackingToken: 'b'.repeat(32),
        status: 'entregado',
        paymentStatus: 'efectivo',
        customerName: 'Pedro',
        customerPhone: '947000111',
        phoneLast4: '0111',
        deliveryMode: 'recojo',
        deliveryZoneLabel: '',
        deliveryAddress: '',
        scheduledFor: 'Hoy',
        notes: '',
        subtotalCents: 500,
        deliveryFeeCents: 0,
        totalCents: 500,
        depositCents: 500,
        remainingCents: 0,
        totalUnits: 2,
        source: 'web',
        createdAt: FIXED_NOW.toISOString(),
        updatedAt: FIXED_NOW.toISOString(),
        items: [{ productId: 'tamal-clasico', productNameSnapshot: 'Tamal clásico', unitPriceCents: 250, quantity: 2, lineTotalCents: 500 }]
      },
      {
        id: 3,
        tenantId: 'dona-irma',
        orderCode: 'DI-1003',
        trackingToken: 'c'.repeat(32),
        status: 'por_confirmar',
        paymentStatus: 'pendiente',
        customerName: 'Fantasma Viejo',
        customerPhone: '947333444',
        phoneLast4: '3444',
        deliveryMode: 'recojo',
        deliveryZoneLabel: '',
        deliveryAddress: '',
        scheduledFor: 'Hoy',
        notes: '',
        subtotalCents: 500,
        deliveryFeeCents: 0,
        totalCents: 500,
        depositCents: 0,
        remainingCents: 500,
        totalUnits: 2,
        source: 'web',
        createdAt: new Date(Date.now() - 30 * 3600 * 1000).toISOString(),
        updatedAt: new Date(Date.now() - 30 * 3600 * 1000).toISOString(),
        items: [{ productId: 'tamal-clasico', productNameSnapshot: 'Tamal clásico', unitPriceCents: 250, quantity: 2, lineTotalCents: 500 }]
      },
      {
        id: 4,
        tenantId: 'dona-irma',
        orderCode: 'DI-1004',
        trackingToken: 'd'.repeat(32),
        status: 'por_confirmar',
        paymentStatus: 'pendiente',
        customerName: 'Reciente',
        customerPhone: '947555666',
        phoneLast4: '5666',
        deliveryMode: 'recojo',
        deliveryZoneLabel: '',
        deliveryAddress: '',
        scheduledFor: 'Hoy',
        notes: '',
        subtotalCents: 250,
        deliveryFeeCents: 0,
        totalCents: 250,
        depositCents: 0,
        remainingCents: 250,
        totalUnits: 1,
        source: 'web',
        createdAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
        updatedAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
        items: [{ productId: 'tamal-clasico', productNameSnapshot: 'Tamal clásico', unitPriceCents: 250, quantity: 1, lineTotalCents: 250 }]
      }
    ]
  };

  const memStorage = {
    getSqlClient: () => null,
    readLocalDb: async () => db,
    writeLocalDb: async () => {}
  };
  const repoOrd = createOrderRepository(memStorage);
  const repoCat = { async findAll() { return db.products; } };
  const repoTen = { async findById() { return db.tenants[0]; } };
  const svc = createOrderService({ orderRepo: repoOrd, catalogRepo: repoCat, tenantRepo: repoTen });

  // Subida de total en pedido ya pagado -> baja paymentStatus a 'parcial'
  const parsedUp = validateOrderPatchPayload({
    id: 1,
    items: [{ productId: 'tamal-clasico', quantity: 6 }]
  });
  assert.equal(parsedUp.valid, true);
  const resUp = await svc.updateOrderAdmin(1, parsedUp.patch, { tenantId: 'dona-irma' });
  assert.equal(resUp.order.totalCents, 1500);
  assert.equal(resUp.order.depositCents, 1000);
  assert.equal(resUp.order.remainingCents, 500);
  assert.equal(resUp.order.paymentStatus, 'parcial');
  assert.equal(resUp.meta.depositAdjusted, false);

  // Bajada de total por debajo del adelanto -> clamp automático + meta.depositAdjusted
  const resDown = await svc.updateOrderAdmin(1, {
    items: [{ productId: 'humita-dulce', quantity: 2 }]
  }, { tenantId: 'dona-irma' });
  assert.equal(resDown.order.totalCents, 300);
  assert.equal(resDown.order.depositCents, 300);
  assert.equal(resDown.order.remainingCents, 0);
  assert.equal(resDown.meta.depositAdjusted, true);
  assert.equal(resDown.meta.depositExcessCents, 700);

  // Bloqueo de edición en pedido entregado
  await assert.rejects(
    () => svc.updateOrderAdmin(2, { items: [{ productId: 'tamal-clasico', quantity: 1 }] }, { tenantId: 'dona-irma' }),
    /pedidos activos/
  );

  // Tracking público incluye adelanto y saldo restante sin PII
  const tracked = toPublicTrackOrder({
    ...resUp.order,
    totalCents: 1500,
    depositCents: 1000,
    remainingCents: 500,
    paymentStatus: 'parcial'
  });
  assert.equal(tracked.depositCents, 1000);
  assert.equal(tracked.remainingCents, 500);

  // Caja diaria incluye adelantos parciales
  const cashWithPartial = computeDailyCashSummary(
    [{ status: 'nuevo', paymentStatus: 'parcial', totalCents: 1500, depositCents: 1000, createdAt: FIXED_NOW.toISOString() }],
    FIXED_NOW
  );
  assert.equal(cashWithPartial.adelantoCents, 1000);
  assert.equal(cashWithPartial.pendienteCents, 500);

  // Limpieza de fantasmas (>24h en por_confirmar): borra DI-1003, conserva DI-1004, DI-1001 y DI-1002
  const cleaned = await svc.cleanupStalePendingOrders({ tenantId: 'dona-irma', olderThanHours: 24 });
  assert.equal(cleaned.deletedCount, 1);
  assert.deepEqual(cleaned.deletedCodes, ['DI-1003']);
  assert.deepEqual(db.orders.map((o) => o.orderCode), ['DI-1001', 'DI-1002', 'DI-1004']);
});

test('Modalidad "punto" (Otro punto a coordinar): creación pública con costo 0, edición en admin y tracking', async () => {
  const db = {
    nextOrderSeq: 2001,
    nextOrderId: 1,
    nextItemId: 1,
    settings: { ordersPaused: false },
    tenants: [{ id: 'dona-irma', deliveryZones: [{ id: 'centro', label: 'Centro', feeCents: 500 }] }],
    categories: [{ tenantId: 'dona-irma', id: 'tamal', label: 'Tamales', sortOrder: 1 }],
    products: [
      { id: 'tamal-clasico', tenantId: 'dona-irma', name: 'Tamal clásico', unitPriceCents: 250, available: true }
    ],
    orders: []
  };

  const memStorage = {
    getSqlClient: () => null,
    readLocalDb: async () => db,
    writeLocalDb: async () => {}
  };
  const repoOrd = createOrderRepository(memStorage);
  const repoCat = { async findAll() { return db.products; } };
  const repoTen = { async findById() { return db.tenants[0]; } };
  const svc = createOrderService({ orderRepo: repoOrd, catalogRepo: repoCat, tenantRepo: repoTen });

  // 1. Creación pública con referencia y monto manipulado -> fuerza deliveryFeeCents = 0
  const parsedWithRef = validateOrderPayload({
    customerName: 'Lucía Pérez',
    customerPhone: '947888999',
    deliveryMode: 'punto',
    deliveryAddress: 'Plaza de Armas',
    deliveryZoneId: 'centro',
    deliveryFeeCents: 1500,
    items: [{ productId: 'tamal-clasico', quantity: 2 }]
  });
  assert.equal(parsedWithRef.valid, true);
  assert.equal(parsedWithRef.data.deliveryFeeCents, 0);
  assert.equal(parsedWithRef.data.deliveryZoneId, '');
  assert.equal(parsedWithRef.data.deliveryAddress, 'Plaza de Armas');

  const order1 = await svc.createOrder(parsedWithRef.data, { tenantId: 'dona-irma', source: 'web' });
  assert.equal(order1.deliveryMode, 'punto');
  assert.equal(order1.deliveryFeeCents, 0);
  assert.equal(order1.deliveryZoneLabel, '');
  assert.equal(order1.totalCents, 500);
  assert.equal(order1.deliveryAddress, 'Plaza de Armas');

  // Tracking expone meetingPoint sin filtrar deliveryAddress ni MegaPlaza
  const tracked1 = toPublicTrackOrder(order1);
  assert.equal(tracked1.deliveryMode, 'punto');
  assert.equal(tracked1.meetingPoint, 'Plaza de Armas');
  assert.equal('deliveryAddress' in tracked1, false);

  // 2. Creación pública sin referencia -> válida con costo 0
  const parsedNoRef = validateOrderPayload({
    customerName: 'Mario Díaz',
    customerPhone: '947111333',
    deliveryMode: 'punto',
    deliveryAddress: '',
    items: [{ productId: 'tamal-clasico', quantity: 2 }]
  });
  assert.equal(parsedNoRef.valid, true);
  const order2 = await svc.createOrder(parsedNoRef.data, { tenantId: 'dona-irma', source: 'web' });
  assert.equal(order2.deliveryAddress, '');
  assert.equal(order2.deliveryFeeCents, 0);
  assert.equal(toPublicTrackOrder(order2).meetingPoint, '');

  // 3. Edición desde /admin: actualiza referencia y fija costo manual de envío + adelanto/saldo
  const patch1 = validateOrderPatchPayload({
    id: order1.id,
    deliveryMode: 'punto',
    deliveryAddress: 'Óvalo Musical',
    deliveryFeeCents: 300,
    depositCents: 400
  });
  assert.equal(patch1.valid, true);
  const edited1 = await svc.updateOrderAdmin(order1.id, patch1.patch, { tenantId: 'dona-irma' });
  assert.equal(edited1.order.deliveryAddress, 'Óvalo Musical');
  assert.equal(edited1.order.deliveryFeeCents, 300);
  assert.equal(edited1.order.totalCents, 800);
  assert.equal(edited1.order.depositCents, 400);
  assert.equal(edited1.order.remainingCents, 400);

  // 4. Cambio de delivery -> punto sin tarifa manual limpia zona y reinicia deliveryFeeCents = 0
  const orderDelivery = await svc.createOrder(
    {
      customerName: 'Carmen',
      customerPhone: '947222444',
      phoneLast4: '2444',
      deliveryMode: 'delivery',
      deliveryZoneId: 'centro',
      deliveryAddress: 'Jr. Lima 100',
      scheduledFor: 'Hoy',
      notes: '',
      items: [{ productId: 'tamal-clasico', quantity: 2 }]
    },
    { tenantId: 'dona-irma', source: 'web' }
  );
  assert.equal(orderDelivery.deliveryZoneLabel, 'Centro');
  assert.equal(orderDelivery.deliveryFeeCents, 500);

  const switchedToPunto = await svc.updateOrderAdmin(
    orderDelivery.id,
    { deliveryMode: 'punto', deliveryAddress: 'Parque Belén' },
    { tenantId: 'dona-irma' }
  );
  assert.equal(switchedToPunto.order.deliveryMode, 'punto');
  assert.equal(switchedToPunto.order.deliveryZoneLabel, '');
  assert.equal(switchedToPunto.order.deliveryFeeCents, 0);
  assert.equal(switchedToPunto.order.totalCents, 500);

  // 5. Cambio de punto -> recojo limpia todo
  const switchedToRecojo = await svc.updateOrderAdmin(
    order1.id,
    { deliveryMode: 'recojo' },
    { tenantId: 'dona-irma' }
  );
  assert.equal(switchedToRecojo.order.deliveryMode, 'recojo');
  assert.equal(switchedToRecojo.order.deliveryAddress, '');
  assert.equal(switchedToRecojo.order.deliveryZoneLabel, '');
  assert.equal(switchedToRecojo.order.deliveryFeeCents, 0);
});
