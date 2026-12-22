export const BUSINESS_PHONES = {
  principal: '51947478186',
  alternativo: '51981194366'
};

export const STATUS_LABELS = {
  por_confirmar: 'Por confirmar',
  nuevo: 'Confirmado',
  preparando: 'En preparación',
  listo: 'Listo / En camino',
  entregado: 'Entregado',
  cancelado: 'Cancelado'
};

export const PAYMENT_LABELS = {
  pendiente: 'Pago pendiente',
  parcial: 'Adelanto parcial',
  yape_plin: 'Pagado (Yape / Plin)',
  efectivo: 'Pagado (Efectivo)'
};

export function formatSoles(cents) {
  return 'S/ ' + (Number(cents || 0) / 100).toFixed(2);
}

export function formatShortTime(iso) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('es-PE', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function formatDateTime(iso) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('es-PE', {
      dateStyle: 'medium',
      timeStyle: 'short'
    }).format(new Date(iso));
  } catch {
    return String(iso);
  }
}

export function toWhatsAppPhone(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length === 9 && digits.startsWith('9')) {
    return '51' + digits;
  }
  return digits;
}

export function buildWhatsAppUrl(phone, message) {
  return 'https://wa.me/' + phone + '?text=' + encodeURIComponent(message);
}

export function toLocalIsoDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function copyToClipboard(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text);
  }

  return new Promise(function (resolve, reject) {
    if (typeof document === 'undefined') {
      reject(new Error('clipboard_unavailable'));
      return;
    }

    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();

    try {
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (ok) resolve();
      else reject(new Error('copy_failed'));
    } catch (err) {
      document.body.removeChild(textarea);
      reject(err);
    }
  });
}

const RECENT_ORDERS_KEY = 'di_recent_orders';
const LEGACY_LAST_ORDER_KEY = 'di_last_order';
const MAX_RECENT_ORDERS = 5;

export function readRecentOrders() {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  const items = [];
  const seen = new Set();

  function pushEntry(entry) {
    if (!entry || typeof entry.orderCode !== 'string' || typeof entry.trackingPath !== 'string') return;
    const code = entry.orderCode.trim();
    const path = entry.trackingPath.trim();
    if (!code || !path || seen.has(code)) return;
    seen.add(code);
    items.push({
      orderCode: code,
      trackingPath: path,
      totalUnits: Number(entry.totalUnits || 0),
      totalCents: Number(entry.totalCents || 0),
      createdAt: entry.createdAt || ''
    });
  }

  try {
    const rawList = window.localStorage.getItem(RECENT_ORDERS_KEY);
    if (rawList) {
      const parsed = JSON.parse(rawList);
      if (Array.isArray(parsed)) parsed.forEach(pushEntry);
    }
  } catch {
    // Ignorar storage inválido.
  }

  try {
    const rawLegacy = window.localStorage.getItem(LEGACY_LAST_ORDER_KEY);
    if (rawLegacy) {
      pushEntry(JSON.parse(rawLegacy));
    }
  } catch {
    // Ignorar storage inválido.
  }

  return items.slice(0, MAX_RECENT_ORDERS);
}

export function saveRecentOrder(entry) {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  if (!entry || !entry.orderCode || !entry.trackingPath) return readRecentOrders();

  const normalized = {
    orderCode: String(entry.orderCode).trim(),
    trackingPath: String(entry.trackingPath).trim(),
    totalUnits: Number(entry.totalUnits || 0),
    totalCents: Number(entry.totalCents || 0),
    createdAt: entry.createdAt || new Date().toISOString()
  };

  const existing = readRecentOrders().filter(function (o) {
    return o.orderCode !== normalized.orderCode;
  });
  const next = [normalized].concat(existing).slice(0, MAX_RECENT_ORDERS);

  try {
    window.localStorage.setItem(RECENT_ORDERS_KEY, JSON.stringify(next));
    window.localStorage.setItem(LEGACY_LAST_ORDER_KEY, JSON.stringify({
      orderCode: normalized.orderCode,
      trackingPath: normalized.trackingPath
    }));
  } catch {
    // Ignorar errores de almacenamiento privado.
  }

  return next;
}
