import { normalizePhone, sanitizeText } from './order-rules.js';
import { slugifyProductId } from './product-rules.js';

export const DEFAULT_TENANT_ID = 'dona-irma';

export const THEME_PRESETS = {
  campo: {
    id: 'campo',
    label: 'Campo tradicional',
    primary: '#263529',
    accent: '#C85A32',
    gold: '#D4A53B'
  },
  cacao: {
    id: 'cacao',
    label: 'Cacao artesanal',
    primary: '#3B2314',
    accent: '#C26D2D',
    gold: '#E0A44B'
  },
  oliva: {
    id: 'oliva',
    label: 'Oliva moderno',
    primary: '#1F3A32',
    accent: '#B87D2B',
    gold: '#D8B458'
  },
  marino: {
    id: 'marino',
    label: 'Marino limpio',
    primary: '#1D3557',
    accent: '#D95D39',
    gold: '#E9B949'
  }
};

export const ALLOWED_THEME_PRESETS = Object.keys(THEME_PRESETS);

export const DEFAULT_TENANT = {
  id: DEFAULT_TENANT_ID,
  slug: DEFAULT_TENANT_ID,
  name: 'Doña Irma',
  tagline: 'Tamales y humitas en Cajamarca',
  city: 'Cajamarca, Perú',
  whatsappPrimary: '51947478186',
  whatsappSecondary: '51981194366',
  pickupAddress: 'Av. Hoyos Rubio con Jr. San Roque, frente a MegaPlaza',
  pickupMapsUrl: 'https://www.google.com/maps/search/?api=1&query=Av.+Hoyos+Rubio+Jr.+San+Roque+MegaPlaza+Cajamarca+Peru',
  scheduleNote: 'Pedidos para hoy y encargos para reuniones o eventos.',
  themePreset: 'campo',
  paymentInfo: 'Aceptamos Yape, Plin y efectivo contra entrega.',
  deliveryZones: [
    { id: 'coordinar', label: 'A coordinar por WhatsApp', feeCents: 0 },
    { id: 'centro', label: 'Cajamarca Centro', feeCents: 500 },
    { id: 'banos-inca', label: 'Baños del Inca', feeCents: 800 }
  ],
  ordersPaused: false
};

export const DEFAULT_CATEGORIES = [
  { id: 'tamal', label: 'Tamales', sortOrder: 1 },
  { id: 'humita', label: 'Humitas', sortOrder: 2 }
];

function validateOptionalHttpsUrl(rawUrl) {
  const clean = sanitizeText(rawUrl, 300);
  if (!clean) return { valid: true, value: '' };
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'https:') {
      return { valid: false, error: 'El enlace de mapa debe empezar con https://.' };
    }
    return { valid: true, value: parsed.toString() };
  } catch {
    return { valid: false, error: 'El enlace de Google Maps no es una URL válida.' };
  }
}

function validateDeliveryZones(rawZones) {
  if (!Array.isArray(rawZones)) {
    return { valid: false, error: 'Las zonas de delivery deben ser una lista.' };
  }
  if (rawZones.length > 15) {
    return { valid: false, error: 'Máximo 15 zonas de delivery permitidas.' };
  }

  const seen = new Set();
  const normalized = [];

  for (const raw of rawZones) {
    const label = sanitizeText(raw?.label, 60);
    if (label.length < 2) {
      return { valid: false, error: 'Cada zona de delivery necesita un nombre de al menos 2 caracteres.' };
    }
    const rawId = sanitizeText(raw?.id, 40).toLowerCase();
    const id = rawId && /^[a-z0-9-]{2,40}$/.test(rawId) ? rawId : slugifyProductId(label);
    if (!id || seen.has(id)) {
      return { valid: false, error: `Zona de delivery duplicada o inválida: "${label}".` };
    }
    const feeCents = Number(raw?.feeCents);
    if (!Number.isInteger(feeCents) || feeCents < 0 || feeCents > 50000) {
      return { valid: false, error: `Tarifa inválida para la zona "${label}".` };
    }
    seen.add(id);
    normalized.push({ id, label, feeCents });
  }

  return { valid: true, value: normalized };
}

function validateCategories(rawCategories) {
  if (!Array.isArray(rawCategories) || rawCategories.length === 0) {
    return { valid: false, error: 'Debe existir al menos 1 categoría de productos.' };
  }
  if (rawCategories.length > 20) {
    return { valid: false, error: 'Máximo 20 categorías permitidas.' };
  }

  const seen = new Set();
  const normalized = [];

  rawCategories.forEach((raw, idx) => {
    const label = sanitizeText(raw?.label, 40);
    const rawId = sanitizeText(raw?.id, 30).toLowerCase();
    const id = rawId && /^[a-z0-9-]{2,30}$/.test(rawId) ? rawId : slugifyProductId(label).slice(0, 30);
    normalized.push({ id, label, sortOrder: idx + 1 });
  });

  for (const cat of normalized) {
    if (cat.label.length < 2 || !cat.id || !/^[a-z0-9-]{2,30}$/.test(cat.id)) {
      return { valid: false, error: 'Cada categoría requiere un nombre válido de al menos 2 caracteres.' };
    }
    if (seen.has(cat.id)) {
      return { valid: false, error: `Categoría duplicada: "${cat.label}".` };
    }
    seen.add(cat.id);
  }

  return { valid: true, value: normalized };
}

export function validateTenantPatchPayload(body) {
  const patch = {};

  if (body?.name !== undefined) {
    const name = sanitizeText(body.name, 60);
    if (name.length < 2) {
      return { valid: false, error: 'El nombre del negocio debe tener al menos 2 caracteres.' };
    }
    patch.name = name;
  }

  if (body?.tagline !== undefined) {
    patch.tagline = sanitizeText(body.tagline, 100);
  }

  if (body?.city !== undefined) {
    patch.city = sanitizeText(body.city, 60);
  }

  if (body?.whatsappPrimary !== undefined) {
    const info = normalizePhone(String(body.whatsappPrimary));
    if (!info) {
      return { valid: false, error: 'El WhatsApp principal no es válido.' };
    }
    patch.whatsappPrimary = info.cleanPhone;
  }

  if (body?.whatsappSecondary !== undefined) {
    const raw = sanitizeText(String(body.whatsappSecondary), 25);
    if (!raw) {
      patch.whatsappSecondary = '';
    } else {
      const info = normalizePhone(raw);
      if (!info) {
        return { valid: false, error: 'El WhatsApp alternativo no es válido.' };
      }
      patch.whatsappSecondary = info.cleanPhone;
    }
  }

  if (body?.pickupAddress !== undefined) {
    patch.pickupAddress = sanitizeText(body.pickupAddress, 140);
  }

  if (body?.pickupMapsUrl !== undefined) {
    const checked = validateOptionalHttpsUrl(body.pickupMapsUrl);
    if (!checked.valid) return checked;
    patch.pickupMapsUrl = checked.value;
  }

  if (body?.scheduleNote !== undefined) {
    patch.scheduleNote = sanitizeText(body.scheduleNote, 160);
  }

  if (body?.paymentInfo !== undefined) {
    patch.paymentInfo = sanitizeText(body.paymentInfo, 180);
  }

  if (body?.themePreset !== undefined) {
    if (!ALLOWED_THEME_PRESETS.includes(body.themePreset)) {
      return { valid: false, error: 'Paleta de color no permitida.' };
    }
    patch.themePreset = body.themePreset;
  }

  if (body?.ordersPaused !== undefined) {
    if (typeof body.ordersPaused !== 'boolean') {
      return { valid: false, error: 'El estado de pausa debe ser booleano.' };
    }
    patch.ordersPaused = body.ordersPaused;
  }

  if (body?.deliveryZones !== undefined) {
    const checked = validateDeliveryZones(body.deliveryZones);
    if (!checked.valid) return checked;
    patch.deliveryZones = checked.value;
  }

  if (body?.categories !== undefined) {
    const checked = validateCategories(body.categories);
    if (!checked.valid) return checked;
    patch.categories = checked.value;
  }

  if (Object.keys(patch).length === 0) {
    return { valid: false, error: 'No hay cambios válidos para guardar.' };
  }

  return { valid: true, patch };
}

export function toPublicTenant(tenant) {
  const base = tenant || DEFAULT_TENANT;
  return {
    slug: base.slug || DEFAULT_TENANT_ID,
    name: base.name || DEFAULT_TENANT.name,
    tagline: base.tagline || '',
    city: base.city || '',
    whatsappPrimary: base.whatsappPrimary || DEFAULT_TENANT.whatsappPrimary,
    whatsappSecondary: base.whatsappSecondary || '',
    pickupAddress: base.pickupAddress || '',
    pickupMapsUrl: base.pickupMapsUrl || '',
    scheduleNote: base.scheduleNote || '',
    themePreset: ALLOWED_THEME_PRESETS.includes(base.themePreset) ? base.themePreset : 'campo',
    paymentInfo: base.paymentInfo || '',
    deliveryZones: Array.isArray(base.deliveryZones) ? base.deliveryZones : [],
    ordersPaused: Boolean(base.ordersPaused)
  };
}
