export const ALLOWED_STATUSES = ['por_confirmar', 'nuevo', 'preparando', 'listo', 'entregado', 'cancelado'];
export const EDITABLE_ORDER_STATUSES = ['por_confirmar', 'nuevo', 'preparando', 'listo'];
export const ALLOWED_DELIVERY_MODES = ['recojo', 'delivery', 'punto'];
export const ALLOWED_PAYMENT_STATUSES = ['pendiente', 'parcial', 'yape_plin', 'efectivo'];

export function createDomainError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

export function sanitizeText(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function normalizePhone(raw) {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 6 || digits.length > 15) return null;
  return {
    cleanPhone: digits,
    last4: digits.slice(-4)
  };
}

export function validateOrderPayload(body, { isManual = false } = {}) {
  const customerName = sanitizeText(body?.customerName, 60);
  if (customerName.length < 2) {
    return { valid: false, error: 'Ingresa tu nombre (al menos 2 caracteres).' };
  }

  const phoneInfo = normalizePhone(typeof body?.customerPhone === 'string' ? body.customerPhone : '');
  if (!phoneInfo) {
    return { valid: false, error: 'Ingresa un número de celular / WhatsApp válido.' };
  }

  const deliveryMode = body?.deliveryMode;
  if (!ALLOWED_DELIVERY_MODES.includes(deliveryMode)) {
    return { valid: false, error: 'Modalidad de entrega inválida.' };
  }

  const deliveryAddress = sanitizeText(body?.deliveryAddress, 140);
  if (deliveryMode === 'delivery' && !isManual && deliveryAddress.length < 3) {
    return { valid: false, error: 'Para delivery indica tu dirección o referencia.' };
  }

  const deliveryZoneId = deliveryMode === 'delivery' ? sanitizeText(body?.deliveryZoneId, 40).toLowerCase() : '';
  const scheduledFor = sanitizeText(body?.scheduledFor, 80) || 'Hoy';
  const notes = sanitizeText(body?.notes, 200);

  if (!Array.isArray(body?.items) || body.items.length === 0) {
    return { valid: false, error: 'Agrega al menos 1 unidad de tamal o humita.' };
  }

  const mergedItems = new Map();
  let totalUnits = 0;

  for (const rawItem of body.items) {
    const productId = sanitizeText(rawItem?.productId, 50);
    const quantity = Number(rawItem?.quantity);
    if (!productId || !Number.isInteger(quantity) || quantity < 1 || quantity > 500) {
      return { valid: false, error: 'Cantidad o producto inválido en el pedido.' };
    }
    const nextQty = (mergedItems.get(productId) || 0) + quantity;
    if (nextQty > 500) {
      return { valid: false, error: 'La cantidad máxima por presentación es 500 unidades.' };
    }
    mergedItems.set(productId, nextQty);
    totalUnits += quantity;
  }

  if (totalUnits < 1 || totalUnits > 1000) {
    return { valid: false, error: 'El total de unidades debe estar entre 1 y 1000.' };
  }

  let deliveryFeeCents = 0;
  if (isManual && body?.deliveryFeeCents !== undefined) {
    const fee = Number(body.deliveryFeeCents);
    if (!Number.isInteger(fee) || fee < 0 || fee > 50000) {
      return { valid: false, error: 'El costo de delivery es inválido.' };
    }
    deliveryFeeCents = (deliveryMode === 'delivery' || deliveryMode === 'punto') ? fee : 0;
  }

  return {
    valid: true,
    data: {
      customerName,
      customerPhone: phoneInfo.cleanPhone,
      phoneLast4: phoneInfo.last4,
      deliveryMode,
      deliveryAddress: deliveryMode === 'recojo' ? '' : deliveryAddress,
      deliveryZoneId,
      scheduledFor,
      notes,
      deliveryFeeCents,
      items: Array.from(mergedItems.entries()).map(([productId, quantity]) => ({
        productId,
        quantity
      }))
    }
  };
}

export function validateOrderPatchPayload(body) {
  const id = Number(body?.id);
  if (!Number.isInteger(id) || id < 1) {
    return { valid: false, error: 'Identificador de pedido inválido.' };
  }

  const patch = {};

  if (body?.status !== undefined) {
    if (!ALLOWED_STATUSES.includes(body.status)) {
      return { valid: false, error: 'Estado de pedido inválido.' };
    }
    patch.status = body.status;
  }

  if (body?.deliveryMode !== undefined) {
    if (!ALLOWED_DELIVERY_MODES.includes(body.deliveryMode)) {
      return { valid: false, error: 'Modalidad de entrega inválida.' };
    }
    patch.deliveryMode = body.deliveryMode;
  }

  if (body?.deliveryZoneId !== undefined) {
    patch.deliveryZoneId = sanitizeText(String(body.deliveryZoneId || ''), 40).toLowerCase();
  }

  if (body?.deliveryAddress !== undefined) {
    patch.deliveryAddress = sanitizeText(String(body.deliveryAddress || ''), 140);
  }

  if (body?.scheduledFor !== undefined) {
    const sched = sanitizeText(String(body.scheduledFor || ''), 80);
    patch.scheduledFor = sched || 'Hoy';
  }

  if (body?.deliveryFeeCents !== undefined) {
    const fee = Number(body.deliveryFeeCents);
    if (!Number.isInteger(fee) || fee < 0 || fee > 50000) {
      return { valid: false, error: 'El costo de delivery debe estar entre S/ 0.00 y S/ 500.00.' };
    }
    patch.deliveryFeeCents = fee;
  }

  if (body?.depositCents !== undefined) {
    const dep = Number(body.depositCents);
    if (!Number.isInteger(dep) || dep < 0 || dep > 5000000) {
      return { valid: false, error: 'El monto del adelanto es inválido.' };
    }
    patch.depositCents = dep;
  }

  if (body?.notes !== undefined) {
    patch.notes = sanitizeText(String(body.notes), 200);
  }

  if (body?.paymentStatus !== undefined) {
    if (!ALLOWED_PAYMENT_STATUSES.includes(body.paymentStatus)) {
      return { valid: false, error: 'Estado de pago inválido.' };
    }
    patch.paymentStatus = body.paymentStatus;
  }

  if (body?.items !== undefined) {
    if (!Array.isArray(body.items) || body.items.length === 0) {
      return { valid: false, error: 'El pedido debe tener al menos 1 unidad.' };
    }

    const mergedItems = new Map();
    let totalUnits = 0;

    for (const rawItem of body.items) {
      const productId = sanitizeText(rawItem?.productId, 50);
      const quantity = Number(rawItem?.quantity);
      if (!productId || !Number.isInteger(quantity) || quantity < 1 || quantity > 500) {
        return { valid: false, error: 'Cantidad o producto inválido en el pedido.' };
      }
      const nextQty = (mergedItems.get(productId) || 0) + quantity;
      if (nextQty > 500) {
        return { valid: false, error: 'La cantidad máxima por presentación es 500 unidades.' };
      }
      mergedItems.set(productId, nextQty);
      totalUnits += quantity;
    }

    if (totalUnits < 1 || totalUnits > 1000) {
      return { valid: false, error: 'El total de unidades debe estar entre 1 y 1000.' };
    }

    patch.items = Array.from(mergedItems.entries()).map(([productId, quantity]) => ({
      productId,
      quantity
    }));
  }

  if (Object.keys(patch).length === 0) {
    return { valid: false, error: 'No hay cambios válidos para actualizar.' };
  }

  return { valid: true, id, patch };
}

export function reconcilePaymentAndDeposit({
  currentTotalCents,
  currentDepositCents = 0,
  currentPaymentStatus = 'pendiente',
  nextTotalCents,
  nextDepositCentsInput,
  nextPaymentStatusInput
}) {
  const safeTotal = Math.max(0, Number(nextTotalCents || 0));
  const wasPaidInFull = currentPaymentStatus === 'yape_plin' || currentPaymentStatus === 'efectivo';
  const prevDeposit = Number.isInteger(Number(currentDepositCents)) && Number(currentDepositCents) > 0
    ? Number(currentDepositCents)
    : (wasPaidInFull ? Math.max(0, Number(currentTotalCents || 0)) : 0);

  let depositCents = prevDeposit;
  let paymentStatus = currentPaymentStatus || 'pendiente';
  let depositAdjusted = false;
  let depositExcessCents = 0;

  if (nextDepositCentsInput !== undefined) {
    const requested = Number(nextDepositCentsInput);
    if (!Number.isInteger(requested) || requested < 0 || requested > safeTotal) {
      throw createDomainError(
        `El adelanto debe estar entre S/ 0.00 y el total del pedido (S/ ${(safeTotal / 100).toFixed(2)}).`,
        400
      );
    }
    depositCents = requested;

    if (depositCents === 0) {
      paymentStatus = 'pendiente';
    } else if (depositCents < safeTotal) {
      paymentStatus = 'parcial';
    } else {
      if (nextPaymentStatusInput === 'yape_plin' || nextPaymentStatusInput === 'efectivo') {
        paymentStatus = nextPaymentStatusInput;
      } else if (wasPaidInFull) {
        paymentStatus = currentPaymentStatus;
      } else {
        paymentStatus = 'yape_plin';
      }
    }
  } else if (nextPaymentStatusInput !== undefined) {
    paymentStatus = nextPaymentStatusInput;
    if (paymentStatus === 'yape_plin' || paymentStatus === 'efectivo') {
      depositCents = safeTotal;
    } else if (paymentStatus === 'pendiente') {
      depositCents = 0;
    } else if (paymentStatus === 'parcial') {
      if (depositCents <= 0) {
        throw createDomainError('Para marcar adelanto parcial indica el monto adelantado.', 400);
      }
      if (depositCents >= safeTotal) {
        depositCents = safeTotal;
        paymentStatus = 'yape_plin';
      }
    }
  } else {
    // Solo cambió el total (edición de ítems o delivery): preservar/reconciliar adelanto previo
    if (prevDeposit > safeTotal) {
      depositExcessCents = prevDeposit - safeTotal;
      depositCents = safeTotal;
      depositAdjusted = true;
      if (safeTotal === 0) {
        paymentStatus = 'pendiente';
      } else if (wasPaidInFull) {
        paymentStatus = currentPaymentStatus;
      } else {
        paymentStatus = 'yape_plin';
      }
    } else if (safeTotal > prevDeposit && prevDeposit > 0) {
      depositCents = prevDeposit;
      paymentStatus = 'parcial';
    } else if (safeTotal > prevDeposit && prevDeposit === 0) {
      depositCents = 0;
      paymentStatus = 'pendiente';
    } else if (prevDeposit === safeTotal && safeTotal > 0 && paymentStatus === 'parcial') {
      paymentStatus = 'yape_plin';
    }
  }

  const remainingCents = Math.max(0, safeTotal - depositCents);
  return {
    depositCents,
    remainingCents,
    paymentStatus,
    depositAdjusted,
    depositExcessCents
  };
}

export function resolveOrderItems(productsList, requestedItems, { allowUnavailable = false } = {}) {
  const productMap = new Map(productsList.map((p) => [p.id, p]));
  const resolved = [];
  let subtotalCents = 0;
  let totalUnits = 0;

  for (const reqItem of requestedItems) {
    const product = productMap.get(reqItem.productId);
    if (!product) {
      throw createDomainError(`El producto "${reqItem.productId}" no existe en el catálogo.`, 400);
    }
    if (!allowUnavailable && !product.available) {
      throw createDomainError(`"${product.name}" no está disponible por ahora.`, 400);
    }
    const lineTotalCents = product.unitPriceCents * reqItem.quantity;
    subtotalCents += lineTotalCents;
    totalUnits += reqItem.quantity;
    resolved.push({
      productId: product.id,
      productNameSnapshot: product.name,
      unitPriceCents: product.unitPriceCents,
      quantity: reqItem.quantity,
      lineTotalCents
    });
  }

  return { resolved, subtotalCents, totalUnits };
}

export function resolveDeliveryZone(deliveryZones, zoneId) {
  if (!zoneId || !Array.isArray(deliveryZones) || deliveryZones.length === 0) {
    return { feeCents: 0, label: '' };
  }
  const found = deliveryZones.find((z) => z.id === zoneId);
  if (!found) {
    throw createDomainError('La zona de delivery seleccionada no es válida.', 400);
  }
  return {
    feeCents: Number(found.feeCents || 0),
    label: found.label || ''
  };
}

export function computeDailyCashSummary(orders, now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const todayIso = `${y}-${m}-${d}`;

  const summary = {
    todayCount: 0,
    yapePlinCents: 0,
    efectivoCents: 0,
    adelantoCents: 0,
    pendienteCents: 0,
    totalCents: 0
  };

  for (const order of orders || []) {
    if (!order || order.status === 'cancelado') continue;
    const createdDate = new Date(order.createdAt);
    if (Number.isNaN(createdDate.getTime())) continue;
    const cy = createdDate.getFullYear();
    const cm = String(createdDate.getMonth() + 1).padStart(2, '0');
    const cd = String(createdDate.getDate()).padStart(2, '0');
    if (`${cy}-${cm}-${cd}` !== todayIso) continue;

    const amount = Number(order.totalCents || 0);
    summary.todayCount += 1;
    summary.totalCents += amount;

    const pay = order.paymentStatus || 'pendiente';
    const hasExplicitDeposit = order.depositCents !== undefined && order.depositCents !== null;
    const deposit = hasExplicitDeposit
      ? Math.min(amount, Math.max(0, Number(order.depositCents || 0)))
      : (pay === 'yape_plin' || pay === 'efectivo' ? amount : 0);

    if (pay === 'yape_plin') {
      summary.yapePlinCents += amount;
    } else if (pay === 'efectivo') {
      summary.efectivoCents += amount;
    } else if (pay === 'parcial' || (deposit > 0 && deposit < amount)) {
      summary.adelantoCents += deposit;
      summary.pendienteCents += Math.max(0, amount - deposit);
    } else {
      summary.pendienteCents += amount;
    }
  }

  return summary;
}

export function toPublicTrackOrder(order) {
  if (!order) return null;
  const firstName = sanitizeText(order.customerName, 60).split(' ')[0] || 'Cliente';
  const totalCents = Number(order.totalCents || 0);
  const pay = order.paymentStatus || 'pendiente';
  const depositCents = order.depositCents !== undefined && order.depositCents !== null
    ? Math.min(totalCents, Math.max(0, Number(order.depositCents || 0)))
    : (pay === 'yape_plin' || pay === 'efectivo' ? totalCents : 0);
  const remainingCents = Math.max(0, totalCents - depositCents);

  return {
    orderCode: order.orderCode,
    status: order.status,
    paymentStatus: pay,
    customerFirstName: firstName,
    deliveryMode: order.deliveryMode,
    deliveryZoneLabel: order.deliveryZoneLabel || '',
    meetingPoint: order.deliveryMode === 'punto' ? (order.deliveryAddress || '') : '',
    scheduledFor: order.scheduledFor,
    totalUnits: order.totalUnits,
    subtotalCents: order.subtotalCents,
    deliveryFeeCents: order.deliveryFeeCents,
    totalCents,
    depositCents,
    remainingCents,
    items: (order.items || []).map((item) => ({
      productName: item.productNameSnapshot,
      unitPriceCents: item.unitPriceCents,
      quantity: item.quantity,
      lineTotalCents: item.lineTotalCents
    })),
    createdAt: order.createdAt,
    updatedAt: order.updatedAt
  };
}
