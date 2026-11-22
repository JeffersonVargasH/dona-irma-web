import { sanitizeText } from './order-rules.js';

export const ALLOWED_CATEGORIES = ['tamal', 'humita'];

export function slugifyProductId(name) {
  return sanitizeText(name, 60)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function validateProductPayload(body, { isCreate = false, categories = null } = {}) {
  const name = sanitizeText(body?.name, 60);
  if (name.length < 2) {
    return { valid: false, error: 'El nombre del producto debe tener al menos 2 caracteres.' };
  }

  const category = sanitizeText(body?.category, 30).toLowerCase();
  let categoryLabel = '';

  if (Array.isArray(categories) && categories.length > 0) {
    const matched = categories.find((c) => c.id === category);
    if (!matched) {
      return { valid: false, error: 'Categoría no válida para este negocio.' };
    }
    categoryLabel = matched.label;
  } else {
    if (!/^[a-z0-9-]{2,30}$/.test(category)) {
      return { valid: false, error: 'Categoría inválida.' };
    }
    categoryLabel =
      sanitizeText(body?.categoryLabel, 40) ||
      (category === 'humita' ? 'Humitas' : category === 'tamal' ? 'Tamales' : category);
  }

  const rawId = sanitizeText(body?.id, 40).toLowerCase();
  const id = rawId || (isCreate ? slugifyProductId(name) : '');
  if (!id || !/^[a-z0-9-]{2,40}$/.test(id)) {
    return { valid: false, error: 'Identificador de producto inválido.' };
  }

  const description = sanitizeText(typeof body?.description === 'string' ? body.description : '', 120);
  const unitPriceCents = Number(body?.unitPriceCents);
  if (!Number.isInteger(unitPriceCents) || unitPriceCents < 50 || unitPriceCents > 100000) {
    return { valid: false, error: 'El precio debe estar entre S/ 0.50 y S/ 1000.00.' };
  }

  const available = body?.available === undefined ? true : Boolean(body.available);
  let sortOrder;
  if (body?.sortOrder !== undefined) {
    const parsedOrder = Number(body.sortOrder);
    if (!Number.isInteger(parsedOrder) || parsedOrder < 0 || parsedOrder > 999) {
      return { valid: false, error: 'El orden del producto es inválido.' };
    }
    sortOrder = parsedOrder;
  }

  return {
    valid: true,
    data: {
      id,
      category,
      categoryLabel,
      name,
      description,
      unitPriceCents,
      available,
      sortOrder
    }
  };
}
