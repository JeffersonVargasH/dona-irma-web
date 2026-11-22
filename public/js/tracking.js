import {
  BUSINESS_PHONES,
  STATUS_LABELS,
  buildWhatsAppUrl,
  copyToClipboard,
  formatDateTime,
  formatSoles
} from './shared/formatters.js';

const STEPS_ORDER = ['nuevo', 'preparando', 'listo', 'entregado'];
const VISIBILITY_COOLDOWN_MS = 60000;

const searchForm = document.getElementById('track-search-form');
const codeInput = document.getElementById('track-code');
const last4Input = document.getElementById('track-last4');
const errorEl = document.getElementById('track-error');
const loadingEl = document.getElementById('track-loading');
const resultEl = document.getElementById('track-result');
const orderCodeEl = document.getElementById('track-order-code');
const greetingEl = document.getElementById('track-greeting');
const updatedAtEl = document.getElementById('track-updated-at');
const statusBadgeEl = document.getElementById('track-status-badge');
const pendingBannerEl = document.getElementById('track-pending-banner');
const cancelledBannerEl = document.getElementById('track-cancelled-banner');
const stepperEl = document.getElementById('track-stepper');
const scheduledEl = document.getElementById('track-scheduled');
const deliveryModeEl = document.getElementById('track-delivery-mode');
const mapLinkEl = document.getElementById('track-map-link');
const itemsListEl = document.getElementById('track-items-list');
const totalUnitsEl = document.getElementById('track-total-units');
const subtotalEl = document.getElementById('track-subtotal');
const deliveryRowEl = document.getElementById('track-delivery-row');
const deliveryFeeEl = document.getElementById('track-delivery-fee');
const totalEl = document.getElementById('track-total');
const refreshBtn = document.getElementById('track-refresh-btn');
const waBtn = document.getElementById('track-wa-btn');
const copyBtn = document.getElementById('track-copy-btn');
const copyCodeBtn = document.getElementById('track-copy-code-btn');

let activeQuery = null;
let currentOrderCode = '';
let lastFetchTs = 0;

function showError(msg) {
  if (errorEl) {
    errorEl.textContent = msg;
    errorEl.hidden = false;
  }
  if (resultEl) resultEl.hidden = true;
}

function clearError() {
  if (errorEl) {
    errorEl.textContent = '';
    errorEl.hidden = true;
  }
}

function copyValueWithFeedback(text, btn, successLabel) {
  const orig = btn.textContent;
  copyToClipboard(text).then(function () {
    btn.textContent = successLabel;
    window.setTimeout(function () {
      btn.textContent = orig;
    }, 2000);
  }).catch(function () {
    // Ignorar error de portapapeles en contexto restringido.
  });
}

function renderOrder(order) {
  if (!order || !resultEl) return;

  currentOrderCode = order.orderCode || '';
  orderCodeEl.textContent = currentOrderCode;
  greetingEl.textContent = 'Hola, ' + (order.customerFirstName || 'Cliente');
  updatedAtEl.textContent = 'Actualizado: ' + formatDateTime(order.updatedAt || order.createdAt);

  const statusLabel = STATUS_LABELS[order.status] || order.status;
  statusBadgeEl.textContent = statusLabel;
  statusBadgeEl.className = 'status-badge status-' + order.status;

  const isPendingConfirm = order.status === 'por_confirmar';
  const isCancelled = order.status === 'cancelado';
  if (pendingBannerEl) pendingBannerEl.hidden = !isPendingConfirm;
  cancelledBannerEl.hidden = !isCancelled;
  stepperEl.hidden = isCancelled || isPendingConfirm;

  const currentIdx = STEPS_ORDER.indexOf(order.status);
  stepperEl.querySelectorAll('.track-step').forEach(function (stepEl) {
    const stepKey = stepEl.getAttribute('data-step');
    const idx = STEPS_ORDER.indexOf(stepKey);
    stepEl.classList.remove('is-done', 'is-current');
    if (!isCancelled && currentIdx >= 0) {
      if (idx < currentIdx) stepEl.classList.add('is-done');
      else if (idx === currentIdx) stepEl.classList.add('is-current');
    }
  });

  scheduledEl.textContent = order.scheduledFor || 'Hoy';
  if (order.deliveryMode === 'delivery') {
    deliveryModeEl.textContent = 'Delivery en Cajamarca';
    mapLinkEl.hidden = true;
  } else {
    deliveryModeEl.textContent = 'Recojo (frente a MegaPlaza)';
    mapLinkEl.hidden = false;
  }

  itemsListEl.textContent = '';
  (order.items || []).forEach(function (item) {
    const li = document.createElement('li');
    li.className = 'track-item-row';

    const nameSpan = document.createElement('span');
    nameSpan.textContent = item.quantity + 'x ' + item.productName;

    const priceStrong = document.createElement('strong');
    priceStrong.textContent = formatSoles(item.lineTotalCents);

    li.appendChild(nameSpan);
    li.appendChild(priceStrong);
    itemsListEl.appendChild(li);
  });

  totalUnitsEl.textContent = String(order.totalUnits || 0);
  subtotalEl.textContent = formatSoles(order.subtotalCents);

  if (order.deliveryMode === 'delivery') {
    deliveryRowEl.hidden = false;
    deliveryFeeEl.textContent = order.deliveryFeeCents > 0
      ? formatSoles(order.deliveryFeeCents)
      : 'Por coordinar';
  } else {
    deliveryRowEl.hidden = true;
  }

  totalEl.textContent = formatSoles(order.totalCents);

  const waText = 'Hola Doña Irma, consulto por mi pedido ' + order.orderCode + ' (estado: ' + statusLabel + ').';
  waBtn.href = buildWhatsAppUrl(BUSINESS_PHONES.principal, waText);

  resultEl.hidden = false;
}

async function fetchOrder(querySpec, { silent } = {}) {
  if (!querySpec) return;
  activeQuery = querySpec;
  lastFetchTs = Date.now();
  clearError();

  if (!silent && loadingEl) loadingEl.hidden = false;

  const params = new URLSearchParams();
  if (querySpec.type === 'token') {
    params.set('t', querySpec.token);
  } else {
    params.set('code', querySpec.code);
    params.set('last4', querySpec.last4);
  }

  try {
    const resp = await fetch('/api/orders/track?' + params.toString(), { cache: 'no-store' });
    const data = await resp.json().catch(function () { return {}; });
    if (!resp.ok || !data.order) {
      showError((data && data.error) || 'No se pudo encontrar el pedido.');
      return;
    }
    renderOrder(data.order);
  } catch {
    showError('Error de conexión al consultar el seguimiento. Intenta nuevamente.');
  } finally {
    if (loadingEl) loadingEl.hidden = true;
  }
}

if (searchForm) {
  searchForm.addEventListener('submit', function (event) {
    event.preventDefault();
    const rawCode = (codeInput.value || '').trim().toUpperCase();
    const rawLast4 = (last4Input.value || '').replace(/\D/g, '');

    if (!/^DI-\d{1,10}$/.test(rawCode)) {
      showError('Ingresa un código válido (por ejemplo DI-1001).');
      codeInput.focus();
      return;
    }

    if (!/^\d{4}$/.test(rawLast4)) {
      showError('Ingresa los últimos 4 dígitos de tu celular.');
      last4Input.focus();
      return;
    }

    fetchOrder({ type: 'code', code: rawCode, last4: rawLast4 });
  });
}

if (refreshBtn) {
  refreshBtn.addEventListener('click', function () {
    if (activeQuery) fetchOrder(activeQuery);
  });
}

if (copyBtn) {
  copyBtn.addEventListener('click', function () {
    copyValueWithFeedback(window.location.href, copyBtn, '¡Enlace copiado!');
  });
}

if (copyCodeBtn) {
  copyCodeBtn.addEventListener('click', function () {
    if (!currentOrderCode) return;
    copyValueWithFeedback(currentOrderCode, copyCodeBtn, '¡Copiado!');
  });
}

document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'visible' && activeQuery) {
    if (Date.now() - lastFetchTs >= VISIBILITY_COOLDOWN_MS) {
      fetchOrder(activeQuery, { silent: true });
    }
  }
});

const initialParams = new URLSearchParams(window.location.search);
const initialToken = initialParams.get('t');
const initialCode = initialParams.get('code');
const initialLast4 = initialParams.get('last4');

if (initialToken) {
  fetchOrder({ type: 'token', token: initialToken });
} else if (initialCode && initialLast4) {
  codeInput.value = initialCode.toUpperCase();
  last4Input.value = initialLast4;
  fetchOrder({ type: 'code', code: initialCode.toUpperCase(), last4: initialLast4 });
}
