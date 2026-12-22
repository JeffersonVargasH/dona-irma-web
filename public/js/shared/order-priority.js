const MS_PER_DAY = 86400000;

function normalizeScheduleText(raw) {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function isSameLocalDay(iso, now = new Date()) {
  if (!iso) return false;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.getFullYear() === now.getFullYear() &&
    parsed.getMonth() === now.getMonth() &&
    parsed.getDate() === now.getDate();
}

export function classifyOrderPriority(order, now = new Date()) {
  if (!order || order.status === 'entregado' || order.status === 'cancelado') {
    return { level: 'done', rank: 99, label: 'Cerrado', shortLabel: '' };
  }

  const normalized = normalizeScheduleText(order.scheduledFor);
  const isoMatch = normalized.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);

  if (isoMatch) {
    const targetYear = Number(isoMatch[1]);
    const targetMonth = Number(isoMatch[2]) - 1;
    const targetDay = Number(isoMatch[3]);
    const targetMidnight = new Date(targetYear, targetMonth, targetDay);
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.round((targetMidnight.getTime() - todayMidnight.getTime()) / MS_PER_DAY);

    if (diffDays < 0) {
      return { level: 'urgent', rank: 1, label: 'Atrasado', shortLabel: 'ATRASADO' };
    }
    if (diffDays === 0) {
      return { level: 'urgent', rank: 1, label: 'Para hoy', shortLabel: 'HOY' };
    }
    if (diffDays === 1) {
      return { level: 'soon', rank: 2, label: 'Para mañana', shortLabel: 'MAÑANA' };
    }
    if (diffDays === 2) {
      return { level: 'soon', rank: 3, label: 'Pasado mañana', shortLabel: 'EN 2 DÍAS' };
    }
    return { level: 'planned', rank: 4, label: 'En ' + diffDays + ' días', shortLabel: 'PROGRAMADO' };
  }

  if (!normalized || /^(?:para\s+)?hoy\b/.test(normalized)) {
    return { level: 'urgent', rank: 1, label: 'Para hoy', shortLabel: 'HOY' };
  }

  if (/^(?:para\s+)?pasado(?:\s+manana)?\b/.test(normalized) || /\bpasado\s+manana\b/.test(normalized)) {
    return { level: 'soon', rank: 3, label: 'Pasado mañana', shortLabel: 'PASADO' };
  }

  if (/^(?:para\s+)?manana\b/.test(normalized)) {
    return { level: 'soon', rank: 2, label: 'Para mañana', shortLabel: 'MAÑANA' };
  }

  return { level: 'planned', rank: 4, label: 'Programado', shortLabel: 'PROGRAMADO' };
}

export function sortOrdersByPriority(orders, now = new Date()) {
  return [...(orders || [])].sort(function (a, b) {
    const aClosed = a.status === 'entregado' || a.status === 'cancelado';
    const bClosed = b.status === 'entregado' || b.status === 'cancelado';

    if (aClosed && bClosed) {
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    }

    const pa = classifyOrderPriority(a, now);
    const pb = classifyOrderPriority(b, now);
    if (pa.rank !== pb.rank) {
      return pa.rank - pb.rank;
    }

    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });
}

export function computeProductionSummary(orders, now = new Date()) {
  let nuevoCount = 0;
  let preparandoCount = 0;
  let listoCount = 0;
  let urgentCount = 0;
  let todaySalesCents = 0;
  let pendingOrdersCount = 0;
  let pendingUnitsTotal = 0;
  const productCounts = new Map();

  const windows = {
    hoy: { key: 'hoy', label: 'Hoy', ordersCount: 0, unitsTotal: 0, productCounts: new Map() },
    manana: { key: 'manana', label: 'Mañana', ordersCount: 0, unitsTotal: 0, productCounts: new Map() },
    proximos: { key: 'proximos', label: 'Próximos encargos', ordersCount: 0, unitsTotal: 0, productCounts: new Map() }
  };

  (orders || []).forEach(function (order) {
    if (order.status === 'nuevo') nuevoCount += 1;
    else if (order.status === 'preparando') preparandoCount += 1;
    else if (order.status === 'listo') listoCount += 1;

    const prio = classifyOrderPriority(order, now);

    if (order.status !== 'cancelado' && order.status !== 'rechazado' && order.status !== 'entregado') {
      if (prio.level === 'urgent') {
        urgentCount += 1;
      }
    }

    if (order.status !== 'cancelado' && order.status !== 'rechazado' && isSameLocalDay(order.createdAt, now)) {
      todaySalesCents += order.totalCents || 0;
    }

    if (order.status === 'nuevo' || order.status === 'preparando') {
      pendingOrdersCount += 1;
      pendingUnitsTotal += order.totalUnits || 0;

      const bucketKey = prio.rank <= 1 ? 'hoy' : (prio.rank === 2 ? 'manana' : 'proximos');
      const bucket = windows[bucketKey];
      bucket.ordersCount += 1;
      bucket.unitsTotal += order.totalUnits || 0;

      (order.items || []).forEach(function (item) {
        const name = item.productNameSnapshot;
        const qty = item.quantity || 0;
        productCounts.set(name, (productCounts.get(name) || 0) + qty);
        bucket.productCounts.set(name, (bucket.productCounts.get(name) || 0) + qty);
      });
    }
  });

  return {
    nuevoCount,
    preparandoCount,
    listoCount,
    urgentCount,
    todaySalesCents,
    pendingOrdersCount,
    pendingUnitsTotal,
    productCounts,
    windows
  };
}

export function isEventOrder(order, now = new Date()) {
  if (!order) return false;
  if ((order.totalUnits || 0) >= 20) return true;
  if (classifyOrderPriority(order, now).level === 'planned') return true;
  const text = normalizeScheduleText((order.notes || '') + ' ' + (order.scheduledFor || ''));
  return /\b(evento|encargo|reunion)\b/.test(text);
}

export function filterOrders(orders, { filter = 'todos', query = '', now = new Date() } = {}) {
  const cleanQuery = String(query || '').trim().toLowerCase();

  return (orders || []).filter(function (order) {
    if (filter === 'urgentes') {
      if (classifyOrderPriority(order, now).level !== 'urgent') return false;
    } else if (filter === 'delivery') {
      if (order.deliveryMode !== 'delivery') return false;
    } else if (filter === 'recojo') {
      if (order.deliveryMode !== 'recojo') return false;
    } else if (filter === 'punto') {
      if (order.deliveryMode !== 'punto') return false;
    } else if (filter === 'eventos') {
      if (!isEventOrder(order, now)) return false;
    } else if (filter === 'sin-delivery') {
      const missingFee = order.deliveryMode === 'delivery' &&
        (order.deliveryFeeCents || 0) === 0 &&
        order.status !== 'entregado' &&
        order.status !== 'cancelado';
      if (!missingFee) return false;
    }

    if (!cleanQuery) return true;

    const haystack = [
      order.orderCode,
      order.customerName,
      order.customerPhone,
      order.deliveryAddress,
      order.scheduledFor
    ].join(' ').toLowerCase();

    return haystack.includes(cleanQuery);
  });
}
