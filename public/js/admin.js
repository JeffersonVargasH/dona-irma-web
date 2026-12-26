import { adminApi } from './admin/api.js';
import {
  PAYMENT_LABELS,
  STATUS_LABELS,
  buildWhatsAppUrl,
  copyToClipboard,
  formatShortTime,
  formatSoles,
  toLocalIsoDate,
  toWhatsAppPhone
} from './shared/formatters.js';
import {
  classifyOrderPriority,
  computeProductionSummary,
  filterOrders,
  isEventOrder,
  sortOrdersByPriority
} from './shared/order-priority.js';
import { buildQrSvgString, generateQrMatrix } from './shared/qr-svg.js';

const NEXT_STATUS = {
  nuevo: { next: 'preparando', compactLabel: 'Preparar →', label: 'Pasar a preparación →' },
  preparando: { next: 'listo', compactLabel: 'Listo →', label: 'Marcar listo / en camino →' },
  listo: { next: 'entregado', compactLabel: 'Entregar ✓', label: 'Marcar entregado ✓' }
};

const DENSITY_STORAGE_KEY = 'di_admin_density';
const VISIBILITY_COOLDOWN_MS = 60000;

const loginView = document.getElementById('admin-login-view');
const dashboardView = document.getElementById('admin-dashboard-view');
const logoutBtn = document.getElementById('admin-logout-btn');
const loginForm = document.getElementById('admin-login-form');
const passwordInput = document.getElementById('admin-password');
const togglePwBtn = document.getElementById('admin-toggle-pw');
const loginErrorEl = document.getElementById('admin-login-error');

const viewTabs = document.querySelectorAll('[data-admin-view]');
const kanbanPanel = document.getElementById('admin-kanban-panel');
const catalogPanel = document.getElementById('admin-catalog-panel');
const businessPanel = document.getElementById('admin-business-panel');
const soundBtn = document.getElementById('admin-sound-btn');
const pauseBtn = document.getElementById('admin-pause-btn');
const refreshBtn = document.getElementById('admin-refresh-btn');
const openManualBtn = document.getElementById('admin-open-manual-btn');
const pendingTray = document.getElementById('admin-pending-tray');
const pendingTrayCount = document.getElementById('pending-tray-count');
const pendingList = document.getElementById('admin-pending-list');
const cleanupGhostsBtn = document.getElementById('admin-cleanup-ghosts-btn');
const cashYapeEl = document.getElementById('cash-yape');
const cashEfectivoEl = document.getElementById('cash-efectivo');
const cashAdelantoEl = document.getElementById('cash-adelanto');
const cashPendienteEl = document.getElementById('cash-pendiente');

const businessForm = document.getElementById('admin-business-form');
const bizNameInput = document.getElementById('biz-name');
const bizCityInput = document.getElementById('biz-city');
const bizTaglineInput = document.getElementById('biz-tagline');
const bizWaPrimaryInput = document.getElementById('biz-wa-primary');
const bizWaSecondaryInput = document.getElementById('biz-wa-secondary');
const bizAddressInput = document.getElementById('biz-address');
const bizMapsUrlInput = document.getElementById('biz-maps-url');
const bizScheduleInput = document.getElementById('biz-schedule');
const bizPaymentInfoInput = document.getElementById('biz-payment-info');
const bizThemePresetsEl = document.getElementById('biz-theme-presets');
const bizZonesListEl = document.getElementById('biz-zones-list');
const bizAddZoneBtn = document.getElementById('biz-add-zone-btn');
const bizCategoriesListEl = document.getElementById('biz-categories-list');
const bizAddCatBtn = document.getElementById('biz-add-cat-btn');
const qrPreviewEl = document.getElementById('admin-qr-preview');
const qrUrlEl = document.getElementById('admin-qr-url');
const qrDownloadBtn = document.getElementById('admin-qr-download');
const qrCopyUrlBtn = document.getElementById('admin-qr-copy-url');
const newProdCategorySelect = document.getElementById('new-prod-category');
const errorBanner = document.getElementById('admin-error-banner');
const statusBanner = document.getElementById('admin-status-banner');

const kpiTodayAmountEl = document.getElementById('kpi-today-amount');
const kpiPendingUnitsEl = document.getElementById('kpi-pending-units');
const productionTotalEl = document.getElementById('admin-production-total');
const productionWindowsEl = document.getElementById('admin-production-windows');

const searchInput = document.getElementById('admin-search');
const densityButtons = document.querySelectorAll('[data-density]');
const filterButtons = document.querySelectorAll('[data-admin-filter]');
const filterSummaryEl = document.getElementById('admin-filter-summary');
const filterCountEl = document.getElementById('admin-filter-count');
const clearFiltersBtn = document.getElementById('admin-clear-filters');

const mobileTabButtons = document.querySelectorAll('[data-mobile-col]');
const kanbanCols = document.querySelectorAll('.kanban-col');

const catalogListEl = document.getElementById('admin-catalog-list');
const addProductForm = document.getElementById('admin-add-product-form');

const manualModal = document.getElementById('manual-order-modal');
const manualForm = document.getElementById('manual-order-form');
const manualCloseBtn = document.getElementById('manual-close-btn');
const manualCancelBtn = document.getElementById('manual-cancel-btn');
const manualModeSelect = document.getElementById('manual-mode');
const manualDeliveryFields = document.getElementById('manual-delivery-fields');
const manualAddressLabel = document.getElementById('manual-address-label');
const manualAddressInput = document.getElementById('manual-address');
const manualFeeLabel = document.getElementById('manual-fee-label');
const manualItemsList = document.getElementById('manual-items-list');
const manualLiveTotalEl = document.getElementById('manual-live-total');
const manualFeeInput = document.getElementById('manual-fee');
const manualScheduledInput = document.getElementById('manual-scheduled');
const manualDateInput = document.getElementById('manual-date');
const manualErrorEl = document.getElementById('manual-error');

const editModal = document.getElementById('edit-order-modal');
const editForm = document.getElementById('edit-order-form');
const editModalTitle = document.getElementById('edit-modal-title');
const editCloseBtn = document.getElementById('edit-close-btn');
const editCancelBtn = document.getElementById('edit-cancel-btn');
const editModeSelect = document.getElementById('edit-mode');
const editDeliveryFields = document.getElementById('edit-delivery-fields');
const editAddressLabel = document.getElementById('edit-address-label');
const editAddressInput = document.getElementById('edit-address');
const editFeeLabel = document.getElementById('edit-fee-label');
const editFeeInput = document.getElementById('edit-fee');
const editScheduledInput = document.getElementById('edit-scheduled');
const editDateInput = document.getElementById('edit-date');
const editItemsList = document.getElementById('edit-items-list');
const editDepositInput = document.getElementById('edit-deposit');
const editDeposit50Btn = document.getElementById('edit-deposit-50-btn');
const editNotesInput = document.getElementById('edit-notes');
const editLiveTotalEl = document.getElementById('edit-live-total');
const editErrorEl = document.getElementById('edit-error');
const editSubmitBtn = document.getElementById('edit-submit-btn');

const EDITABLE_STATUSES = ['por_confirmar', 'nuevo', 'preparando', 'listo'];
const STALE_PENDING_HOURS = 24;
let editingOrder = null;

let ordersState = [];
let catalogState = [];
let tenantState = null;
let categoriesState = [
  { id: 'tamal', label: 'Tamales', sortOrder: 1 },
  { id: 'humita', label: 'Humitas', sortOrder: 2 }
];
let themePresetsState = [
  { id: 'campo', label: 'Campo tradicional', primary: '#263529', accent: '#9E3821', gold: '#DFB456' },
  { id: 'cacao', label: 'Cacao artesanal', primary: '#3B2314', accent: '#B4531E', gold: '#E0A44B' },
  { id: 'oliva', label: 'Oliva moderno', primary: '#1F3A32', accent: '#A96B1E', gold: '#D8B458' },
  { id: 'marino', label: 'Marino limpio', primary: '#1D3557', accent: '#C24929', gold: '#E9B949' }
];
let selectedThemePreset = 'campo';
let activeMobileCol = 'nuevo';
let activeView = 'kanban';
let searchQuery = '';
let activeFilter = 'todos';
let boardDensity = loadSavedDensity();
let showAllDelivered = false;
const toggledCardIds = new Set();
let lastFetchTs = 0;
let soundEnabled = false;
let ordersPausedState = false;
let knownOrderIds = new Set();
let hasLoadedOnce = false;

function playNewOrderChime() {
  if (!soundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1174.66, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Ignorar si el navegador bloquea Web Audio.
  }
}

function updateToolbarButtons() {
  if (soundBtn) {
    soundBtn.textContent = soundEnabled ? 'Sonido: ON' : 'Sonido: OFF';
    soundBtn.setAttribute('aria-pressed', soundEnabled ? 'true' : 'false');
    soundBtn.classList.toggle('is-active-toggle', soundEnabled);
  }
  if (pauseBtn) {
    pauseBtn.textContent = ordersPausedState ? 'Web pausada (Reactivar)' : 'Pausar web';
    pauseBtn.setAttribute('aria-pressed', ordersPausedState ? 'true' : 'false');
    pauseBtn.classList.toggle('is-paused-toggle', ordersPausedState);
  }
}

function loadSavedDensity() {
  try {
    const saved = window.localStorage.getItem(DENSITY_STORAGE_KEY);
    return saved === 'compact' ? 'compact' : 'detailed';
  } catch {
    return 'detailed';
  }
}

function saveDensity(nextDensity) {
  try {
    window.localStorage.setItem(DENSITY_STORAGE_KEY, nextDensity);
  } catch {
    // Ignorar errores de almacenamiento privado.
  }
}

function isCardCompact(order) {
  const defaultCompact = boardDensity === 'compact' || order.status === 'entregado';
  return toggledCardIds.has(order.id) ? !defaultCompact : defaultCompact;
}

function showBanner(el, msg) {
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
}

function clearBanners() {
  if (errorBanner) errorBanner.hidden = true;
  if (statusBanner) statusBanner.hidden = true;
}

function copyWithButtonFeedback(text, btn) {
  copyToClipboard(text).then(function () {
    if (!btn) return;
    const orig = btn.textContent;
    btn.textContent = '¡Copiado!';
    window.setTimeout(function () {
      btn.textContent = orig;
    }, 1800);
  }).catch(function () {
    // Ignorar error de portapapeles en contexto restringido.
  });
}

function getDeliveryModeLabel(mode) {
  if (mode === 'delivery') return 'Delivery';
  if (mode === 'punto') return 'Otro punto';
  return 'Recojo';
}

function buildOrderWhatsAppUrl(order) {
  const trackingUrl = window.location.origin + '/seguimiento?t=' + order.trackingToken;
  const statusLabel = STATUS_LABELS[order.status] || order.status;
  let deliveryInfo = '';

  if (order.deliveryMode === 'delivery') {
    deliveryInfo = order.deliveryAddress
      ? ' · Delivery: ' + order.deliveryAddress
      : ' · Modalidad: Delivery';
  } else if (order.deliveryMode === 'punto') {
    deliveryInfo = order.deliveryAddress
      ? ' · Punto de entrega a coordinar: ' + order.deliveryAddress
      : ' · Punto de entrega: a coordinar';
  } else {
    deliveryInfo = ' · Recojo frente a MegaPlaza';
  }

  let statusIntro = 'te escribimos de Doña Irma sobre tu pedido ' + order.orderCode + ' (' + statusLabel + ').';
  if (order.status === 'listo') {
    if (order.deliveryMode === 'punto') {
      statusIntro = 'tu pedido ' + order.orderCode + ' ya está listo para coordinar la entrega' +
        (order.deliveryAddress ? ' (' + order.deliveryAddress + ')' : '') + '.';
    } else if (order.deliveryMode === 'delivery') {
      statusIntro = 'tu pedido ' + order.orderCode + ' está listo / en camino por delivery.';
    } else {
      statusIntro = 'tu pedido ' + order.orderCode + ' ya está listo para recoger frente a MegaPlaza.';
    }
  }

  const msg = 'Hola ' + order.customerName + ', ' + statusIntro + ' Total: ' + formatSoles(order.totalCents) +
    deliveryInfo + '. Sigue tu pedido aquí: ' + trackingUrl;
  return {
    trackingUrl,
    waUrl: buildWhatsAppUrl(toWhatsAppPhone(order.customerPhone), msg)
  };
}

function showManualCreatedBanner(order) {
  if (!statusBanner) return;
  statusBanner.textContent = '';

  const textSpan = document.createElement('span');
  textSpan.textContent = 'Pedido manual ' + order.orderCode + ' registrado.';
  statusBanner.appendChild(textSpan);

  const actions = document.createElement('div');
  actions.className = 'status-banner-actions';

  const links = buildOrderWhatsAppUrl(order);

  const waLink = document.createElement('a');
  waLink.className = 'btn btn-terracotta btn-sm';
  waLink.href = links.waUrl;
  waLink.target = '_blank';
  waLink.rel = 'noopener noreferrer';
  waLink.textContent = 'Enviar seguimiento por WhatsApp a ' + order.customerName + ' ↗';

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'btn btn-outline-card btn-sm';
  copyBtn.textContent = 'Copiar link';
  copyBtn.addEventListener('click', function () {
    copyWithButtonFeedback(links.trackingUrl, copyBtn);
  });

  actions.appendChild(waLink);
  actions.appendChild(copyBtn);
  statusBanner.appendChild(actions);
  statusBanner.hidden = false;
}

function setAuthenticatedUI(isAuth, { expired = false } = {}) {
  loginView.hidden = isAuth;
  dashboardView.hidden = !isAuth;
  logoutBtn.hidden = !isAuth;
  if (loginErrorEl) {
    if (!isAuth && expired) {
      loginErrorEl.textContent = 'Tu sesión expiró, vuelve a ingresar.';
      loginErrorEl.hidden = false;
    } else {
      loginErrorEl.textContent = '';
      loginErrorEl.hidden = true;
    }
  }
}

function applyMobileColumnVisibility() {
  const isMobile = window.innerWidth <= 960;
  kanbanCols.forEach(function (col) {
    const colKey = col.getAttribute('data-col');
    if (col.classList.contains('is-mobile-only-col')) {
      col.hidden = !(isMobile && activeMobileCol === 'cancelado');
    }
    if (!isMobile) {
      col.classList.remove('is-mobile-hidden');
    } else {
      col.classList.toggle('is-mobile-hidden', colKey !== activeMobileCol);
    }
  });

  mobileTabButtons.forEach(function (btn) {
    btn.classList.toggle('is-active', btn.getAttribute('data-mobile-col') === activeMobileCol);
  });
}

function renderSummaryHeader() {
  const summary = computeProductionSummary(ordersState);

  document.getElementById('kpi-nuevo').textContent = String(summary.nuevoCount);
  document.getElementById('kpi-preparando').textContent = String(summary.preparandoCount);
  document.getElementById('kpi-listo').textContent = String(summary.listoCount);
  if (kpiTodayAmountEl) kpiTodayAmountEl.textContent = formatSoles(summary.todaySalesCents);
  if (kpiPendingUnitsEl) kpiPendingUnitsEl.textContent = summary.pendingUnitsTotal + ' und. por preparar';

  if (productionTotalEl) {
    productionTotalEl.textContent = summary.pendingOrdersCount + ' pedidos · ' + summary.pendingUnitsTotal + ' und.';
  }

  if (productionWindowsEl) {
    productionWindowsEl.textContent = '';
    const windowList = summary.windows
      ? [summary.windows.hoy, summary.windows.manana, summary.windows.proximos]
      : [];
    const activeWindows = windowList.filter(function (w) { return w && w.ordersCount > 0; });

    if (activeWindows.length === 0) {
      const empty = document.createElement('span');
      empty.className = 'admin-prod-empty';
      empty.textContent = 'Sin unidades confirmadas o en preparación por ahora.';
      productionWindowsEl.appendChild(empty);
    } else {
      activeWindows.forEach(function (win) {
        const card = document.createElement('div');
        card.className = 'admin-prod-window admin-prod-window-' + win.key;

        const head = document.createElement('div');
        head.className = 'admin-prod-window-head';
        const title = document.createElement('strong');
        title.textContent = win.label;
        const meta = document.createElement('span');
        meta.textContent = win.ordersCount + ' ped. · ' + win.unitsTotal + ' und.';
        head.appendChild(title);
        head.appendChild(meta);

        const chips = document.createElement('div');
        chips.className = 'admin-production-chips';
        win.productCounts.forEach(function (qty, name) {
          const chip = document.createElement('span');
          chip.className = 'admin-prod-chip';
          chip.textContent = qty + '× ' + name;
          chips.appendChild(chip);
        });

        card.appendChild(head);
        card.appendChild(chips);
        productionWindowsEl.appendChild(card);
      });
    }
  }

  const todayIso = toLocalIsoDate();
  let yapeCents = 0;
  let cashCents = 0;
  let adelantoCents = 0;
  let pendingCents = 0;
  ordersState.forEach(function (order) {
    if (!order || order.status === 'cancelado') return;
    const orderDate = new Date(order.createdAt);
    if (Number.isNaN(orderDate.getTime()) || toLocalIsoDate(orderDate) !== todayIso) return;
    const total = Number(order.totalCents || 0);
    const pay = order.paymentStatus || 'pendiente';
    const hasDeposit = order.depositCents !== undefined && order.depositCents !== null;
    const deposit = hasDeposit
      ? Math.min(total, Math.max(0, Number(order.depositCents || 0)))
      : (pay === 'yape_plin' || pay === 'efectivo' ? total : 0);

    if (pay === 'yape_plin') {
      yapeCents += total;
    } else if (pay === 'efectivo') {
      cashCents += total;
    } else if (pay === 'parcial' || (deposit > 0 && deposit < total)) {
      adelantoCents += deposit;
      pendingCents += Math.max(0, total - deposit);
    } else {
      pendingCents += total;
    }
  });

  if (cashYapeEl) cashYapeEl.textContent = formatSoles(yapeCents);
  if (cashEfectivoEl) cashEfectivoEl.textContent = formatSoles(cashCents);
  if (cashAdelantoEl) cashAdelantoEl.textContent = formatSoles(adelantoCents);
  if (cashPendienteEl) cashPendienteEl.textContent = formatSoles(pendingCents);
}

function buildPriorityBadges(order, priority) {
  const eventFlag = isEventOrder(order);
  const needsDeliveryFee = order.deliveryMode === 'delivery' &&
    (order.deliveryFeeCents || 0) === 0 &&
    order.status !== 'entregado' &&
    order.status !== 'cancelado';

  const badgesRow = document.createElement('div');
  badgesRow.className = 'order-badges-row';

  const modeBadge = document.createElement('span');
  const modeKey = order.deliveryMode === 'delivery' ? 'delivery' : (order.deliveryMode === 'punto' ? 'punto' : 'recojo');
  modeBadge.className = 'order-flag order-mode-pill order-mode-' + modeKey;
  modeBadge.textContent = getDeliveryModeLabel(order.deliveryMode);
  badgesRow.appendChild(modeBadge);

  if (eventFlag) {
    const evBadge = document.createElement('span');
    evBadge.className = 'order-flag order-flag-event';
    evBadge.textContent = 'ENCARGO · ' + (order.totalUnits || 0) + ' und.';
    badgesRow.appendChild(evBadge);
  }
  if (needsDeliveryFee) {
    const warnBadge = document.createElement('span');
    warnBadge.className = 'order-flag order-flag-warn';
    warnBadge.textContent = 'Falta fijar delivery';
    badgesRow.appendChild(warnBadge);
  }
  return badgesRow;
}

function buildOrderCard(order) {
  const priority = classifyOrderPriority(order);
  const compact = isCardCompact(order);

  const card = document.createElement('article');
  card.className = 'order-card priority-' + priority.level + (compact ? ' is-compact' : '');
  card.setAttribute('data-order-id', String(order.id));
  card.setAttribute('data-priority', priority.level);

  const top = document.createElement('div');
  top.className = 'order-card-top';

  const headLeft = document.createElement('div');
  headLeft.className = 'order-card-head-left';

  const codeEl = document.createElement('span');
  codeEl.className = 'order-code';
  codeEl.textContent = order.orderCode;
  headLeft.appendChild(codeEl);

  if (priority.shortLabel) {
    const prioPill = document.createElement('span');
    prioPill.className = 'priority-pill priority-pill-' + priority.level;
    prioPill.textContent = priority.shortLabel;
    prioPill.title = priority.label;
    headLeft.appendChild(prioPill);
  }

  const headRight = document.createElement('div');
  headRight.className = 'order-card-head-right';

  if (!compact) {
    const sourcePill = document.createElement('span');
    sourcePill.className = 'order-source-pill';
    sourcePill.textContent = (order.source === 'manual' ? 'Manual' : 'Web') + ' · ' + formatShortTime(order.createdAt);
    headRight.appendChild(sourcePill);
  }

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'order-collapse-btn';
  toggleBtn.setAttribute('aria-expanded', compact ? 'false' : 'true');
  toggleBtn.textContent = compact ? '+ Detalle' : '− Resumir';
  toggleBtn.addEventListener('click', function () {
    if (toggledCardIds.has(order.id)) toggledCardIds.delete(order.id);
    else toggledCardIds.add(order.id);
    renderKanban();
  });
  headRight.appendChild(toggleBtn);

  top.appendChild(headLeft);
  top.appendChild(headRight);
  card.appendChild(top);

  const customerEl = document.createElement('div');
  customerEl.className = 'order-customer';
  customerEl.textContent = order.customerName;
  card.appendChild(customerEl);

  const badgesRow = buildPriorityBadges(order, priority);
  if (badgesRow) card.appendChild(badgesRow);

  const links = buildOrderWhatsAppUrl(order);
  const nextCfg = NEXT_STATUS[order.status];
  const isEditable = EDITABLE_STATUSES.includes(order.status);
  const totalCents = Number(order.totalCents || 0);
  const depositCents = order.depositCents !== undefined && order.depositCents !== null
    ? Math.min(totalCents, Math.max(0, Number(order.depositCents || 0)))
    : (order.paymentStatus === 'yape_plin' || order.paymentStatus === 'efectivo' ? totalCents : 0);
  const remainingCents = Math.max(0, totalCents - depositCents);

  if (compact) {
    const compactSummary = document.createElement('div');
    compactSummary.className = 'order-compact-summary';
    const balanceText = remainingCents === 0 && totalCents > 0
      ? 'Pagado ✓'
      : 'Resta ' + formatSoles(remainingCents);
    compactSummary.textContent = order.totalUnits + ' und. · ' +
      getDeliveryModeLabel(order.deliveryMode) +
      (order.deliveryMode === 'punto' && order.deliveryAddress ? ' (' + order.deliveryAddress + ')' : '') +
      ' · Total ' + formatSoles(totalCents) + ' · Adel. ' + formatSoles(depositCents) + ' · ' + balanceText;
    card.appendChild(compactSummary);

    if (order.status !== 'entregado' && order.status !== 'cancelado') {
      const compactActions = document.createElement('div');
      compactActions.className = 'order-compact-actions';

      if (nextCfg) {
        const quickNextBtn = document.createElement('button');
        quickNextBtn.type = 'button';
        quickNextBtn.className = 'btn btn-forest btn-sm';
        quickNextBtn.textContent = nextCfg.compactLabel;
        quickNextBtn.addEventListener('click', function () {
          patchOrder(order.id, { status: nextCfg.next });
        });
        compactActions.appendChild(quickNextBtn);
      }

      if (isEditable) {
        const quickEditBtn = document.createElement('button');
        quickEditBtn.type = 'button';
        quickEditBtn.className = 'btn btn-outline-card btn-sm';
        quickEditBtn.textContent = 'Editar';
        quickEditBtn.addEventListener('click', function () {
          openEditOrderModal(order);
        });
        compactActions.appendChild(quickEditBtn);
      }

      const quickWaLink = document.createElement('a');
      quickWaLink.className = 'btn btn-terracotta btn-sm';
      quickWaLink.href = links.waUrl;
      quickWaLink.target = '_blank';
      quickWaLink.rel = 'noopener noreferrer';
      quickWaLink.textContent = 'WhatsApp ↗';
      compactActions.appendChild(quickWaLink);

      card.appendChild(compactActions);
    }

    return card;
  }

  const metaEl = document.createElement('div');
  metaEl.className = 'order-meta';

  const phoneLink = document.createElement('a');
  phoneLink.href = 'tel:' + order.customerPhone;
  phoneLink.textContent = order.customerPhone;
  metaEl.appendChild(phoneLink);

  const modeText = document.createTextNode(
    ' · ' + getDeliveryModeLabel(order.deliveryMode) + ' · Para: ' + order.scheduledFor
  );
  metaEl.appendChild(modeText);
  card.appendChild(metaEl);

  if (order.deliveryMode === 'delivery' && order.deliveryAddress) {
    const addrEl = document.createElement('div');
    addrEl.className = 'order-meta';
    addrEl.textContent = 'Dirección: ' + order.deliveryAddress;
    card.appendChild(addrEl);
  } else if (order.deliveryMode === 'punto') {
    const addrEl = document.createElement('div');
    addrEl.className = 'order-meta';
    addrEl.textContent = order.deliveryAddress
      ? 'Punto a coordinar: ' + order.deliveryAddress
      : 'Punto a coordinar por WhatsApp';
    card.appendChild(addrEl);
  }

  const itemsBox = document.createElement('div');
  itemsBox.className = 'order-items-mini';
  (order.items || []).forEach(function (item) {
    const row = document.createElement('div');
    row.className = 'order-item-line';

    const nameSpan = document.createElement('span');
    nameSpan.textContent = item.quantity + 'x ' + item.productNameSnapshot;

    const priceStrong = document.createElement('strong');
    priceStrong.className = 'order-item-price';
    priceStrong.textContent = formatSoles(item.lineTotalCents);

    row.appendChild(nameSpan);
    row.appendChild(priceStrong);
    itemsBox.appendChild(row);
  });
  card.appendChild(itemsBox);

  if (order.notes) {
    const noteEl = document.createElement('div');
    noteEl.className = 'order-note';
    noteEl.textContent = 'Nota: ' + order.notes;
    card.appendChild(noteEl);
  }

  if (order.deliveryMode === 'delivery' || order.deliveryMode === 'punto') {
    const feeForm = document.createElement('form');
    feeForm.className = 'order-fee-form';

    const feeLabel = document.createElement('label');
    const feeInputId = 'fee-' + order.id;
    feeLabel.setAttribute('for', feeInputId);
    feeLabel.textContent = order.deliveryMode === 'punto' ? 'Envío S/' : 'Delivery S/';

    const feeInput = document.createElement('input');
    feeInput.type = 'number';
    feeInput.id = feeInputId;
    feeInput.className = 'order-fee-input';
    feeInput.step = '0.50';
    feeInput.min = '0';
    feeInput.max = '500';
    feeInput.value = ((order.deliveryFeeCents || 0) / 100).toFixed(2);

    const feeSaveBtn = document.createElement('button');
    feeSaveBtn.type = 'submit';
    feeSaveBtn.className = 'btn btn-outline-card btn-sm';
    feeSaveBtn.textContent = 'Guardar';

    feeForm.appendChild(feeLabel);
    feeForm.appendChild(feeInput);
    feeForm.appendChild(feeSaveBtn);

    feeForm.addEventListener('submit', function (event) {
      event.preventDefault();
      const feeVal = parseFloat(feeInput.value);
      if (isNaN(feeVal) || feeVal < 0) return;
      patchOrder(order.id, { deliveryFeeCents: Math.round(feeVal * 100) });
    });

    card.appendChild(feeForm);
  }

  const moneyStrip = document.createElement('div');
  moneyStrip.className = 'order-money-strip';

  const totalCell = document.createElement('div');
  totalCell.className = 'order-money-cell';
  totalCell.innerHTML = '<span>Total (' + order.totalUnits + ' und.)</span><strong>' + formatSoles(totalCents) + '</strong>';

  const depCell = document.createElement('div');
  depCell.className = 'order-money-cell';
  depCell.innerHTML = '<span>Adelanto</span><strong>' + formatSoles(depositCents) + '</strong>';

  const remCell = document.createElement('div');
  remCell.className = 'order-money-cell ' + (remainingCents === 0 ? 'is-paid' : 'is-due');
  remCell.innerHTML = '<span>Resta</span><strong>' + (remainingCents === 0 ? 'Pagado ✓' : formatSoles(remainingCents)) + '</strong>';

  moneyStrip.appendChild(totalCell);
  moneyStrip.appendChild(depCell);
  moneyStrip.appendChild(remCell);
  card.appendChild(moneyStrip);

  if (isEditable) {
    const depForm = document.createElement('form');
    depForm.className = 'order-fee-form order-deposit-form';

    const depLabel = document.createElement('label');
    const depInputId = 'dep-' + order.id;
    depLabel.setAttribute('for', depInputId);
    depLabel.textContent = 'Adelanto S/';

    const depInput = document.createElement('input');
    depInput.type = 'number';
    depInput.id = depInputId;
    depInput.className = 'order-fee-input';
    depInput.step = '0.50';
    depInput.min = '0';
    depInput.max = (totalCents / 100).toFixed(2);
    depInput.value = (depositCents / 100).toFixed(2);

    const depSaveBtn = document.createElement('button');
    depSaveBtn.type = 'submit';
    depSaveBtn.className = 'btn btn-outline-card btn-sm';
    depSaveBtn.textContent = 'Guardar';

    const depHalfBtn = document.createElement('button');
    depHalfBtn.type = 'button';
    depHalfBtn.className = 'btn btn-outline-card btn-sm';
    depHalfBtn.textContent = '50%';
    depHalfBtn.title = 'Registrar adelanto del 50%';
    depHalfBtn.addEventListener('click', function () {
      const halfCents = Math.round(totalCents / 2);
      patchOrder(order.id, { depositCents: halfCents });
    });

    depForm.appendChild(depLabel);
    depForm.appendChild(depInput);
    depForm.appendChild(depSaveBtn);
    depForm.appendChild(depHalfBtn);

    depForm.addEventListener('submit', function (event) {
      event.preventDefault();
      const val = parseFloat(depInput.value);
      if (isNaN(val) || val < 0) return;
      patchOrder(order.id, { depositCents: Math.round(val * 100) });
    });

    card.appendChild(depForm);
  }

  const actionsWrap = document.createElement('div');
  actionsWrap.className = 'order-actions';

  if (nextCfg) {
    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'btn btn-forest btn-sm';
    nextBtn.textContent = nextCfg.label;
    nextBtn.addEventListener('click', function () {
      patchOrder(order.id, { status: nextCfg.next });
    });
    actionsWrap.appendChild(nextBtn);
  }

  const secRow = document.createElement('div');
  secRow.className = 'order-actions-secondary';

  if (isEditable) {
    const editOrderBtn = document.createElement('button');
    editOrderBtn.type = 'button';
    editOrderBtn.className = 'btn btn-outline-card btn-sm';
    editOrderBtn.textContent = 'Editar';
    editOrderBtn.addEventListener('click', function () {
      openEditOrderModal(order);
    });
    secRow.appendChild(editOrderBtn);
  }

  const waClientLink = document.createElement('a');
  waClientLink.className = 'btn btn-terracotta btn-sm';
  waClientLink.href = links.waUrl;
  waClientLink.target = '_blank';
  waClientLink.rel = 'noopener noreferrer';
  waClientLink.textContent = 'WhatsApp ↗';

  const copyLinkBtn = document.createElement('button');
  copyLinkBtn.type = 'button';
  copyLinkBtn.className = 'btn btn-outline-card btn-sm';
  copyLinkBtn.textContent = 'Copiar link';
  copyLinkBtn.addEventListener('click', function () {
    copyWithButtonFeedback(links.trackingUrl, copyLinkBtn);
  });

  const statusSelect = document.createElement('select');
  statusSelect.className = 'form-select';
  statusSelect.setAttribute('aria-label', 'Cambiar estado del pedido ' + order.orderCode);
  Object.keys(STATUS_LABELS).forEach(function (statusKey) {
    const opt = document.createElement('option');
    opt.value = statusKey;
    opt.textContent = STATUS_LABELS[statusKey];
    opt.selected = order.status === statusKey;
    statusSelect.appendChild(opt);
  });
  statusSelect.addEventListener('change', function () {
    const nextStatus = statusSelect.value;
    if (nextStatus === 'cancelado') {
      const confirmed = window.confirm('¿Seguro que deseas cancelar el pedido ' + order.orderCode + '?');
      if (!confirmed) {
        statusSelect.value = order.status;
        return;
      }
    }
    patchOrder(order.id, { status: nextStatus });
  });

  const paymentSelect = document.createElement('select');
  paymentSelect.className = 'form-select';
  paymentSelect.setAttribute('aria-label', 'Estado de pago del pedido ' + order.orderCode);
  Object.keys(PAYMENT_LABELS).forEach(function (payKey) {
    const opt = document.createElement('option');
    opt.value = payKey;
    opt.textContent = PAYMENT_LABELS[payKey];
    opt.selected = (order.paymentStatus || 'pendiente') === payKey;
    paymentSelect.appendChild(opt);
  });
  paymentSelect.addEventListener('change', function () {
    if (paymentSelect.value === 'parcial' && depositCents <= 0) {
      paymentSelect.value = order.paymentStatus || 'pendiente';
      if (isEditable) {
        openEditOrderModal(order);
        if (editDepositInput) {
          editDepositInput.focus();
        }
      }
      return;
    }
    patchOrder(order.id, { paymentStatus: paymentSelect.value });
  });

  secRow.appendChild(waClientLink);
  secRow.appendChild(copyLinkBtn);
  secRow.appendChild(paymentSelect);
  secRow.appendChild(statusSelect);
  actionsWrap.appendChild(secRow);

  card.appendChild(actionsWrap);
  return card;
}

function renderPendingTray(pendingOrders) {
  if (!pendingTray || !pendingList || !pendingTrayCount) return;
  pendingList.textContent = '';
  pendingTrayCount.textContent = String(pendingOrders.length);
  pendingTray.hidden = pendingOrders.length === 0;
  if (pendingOrders.length === 0) {
    if (cleanupGhostsBtn) cleanupGhostsBtn.hidden = true;
    return;
  }

  const cutoffMs = Date.now() - STALE_PENDING_HOURS * 3600 * 1000;
  const staleCount = pendingOrders.filter(function (o) {
    const ts = new Date(o.createdAt).getTime();
    return !Number.isNaN(ts) && ts <= cutoffMs;
  }).length;

  if (cleanupGhostsBtn) {
    cleanupGhostsBtn.hidden = staleCount === 0;
    cleanupGhostsBtn.textContent = 'Limpiar antiguos +24h (' + staleCount + ')';
  }

  pendingOrders.forEach(function (order) {
    const row = document.createElement('article');
    row.className = 'pending-order-row';

    const info = document.createElement('div');
    info.className = 'pending-order-info';

    const title = document.createElement('div');
    title.className = 'pending-order-title';
    const strong = document.createElement('strong');
    strong.textContent = order.orderCode + ' · ' + order.customerName;
    const meta = document.createElement('span');
    meta.textContent = ' · ' + order.customerPhone + ' · ' + (order.scheduledFor || 'Hoy') + ' · ' + formatSoles(order.totalCents);
    title.appendChild(strong);
    title.appendChild(meta);

    const itemsSummary = document.createElement('p');
    itemsSummary.className = 'pending-order-items';
    const itemsText = (order.items || []).map(function (i) { return i.quantity + '× ' + i.productNameSnapshot; }).join(', ');
    let modeSummary = ' · Recojo en tienda';
    if (order.deliveryMode === 'delivery') {
      modeSummary = ' · Delivery: ' + (order.deliveryAddress || 'Por coordinar');
    } else if (order.deliveryMode === 'punto') {
      modeSummary = ' · Otro punto: ' + (order.deliveryAddress || 'A coordinar');
    }
    itemsSummary.textContent = itemsText + modeSummary;

    info.appendChild(title);
    info.appendChild(itemsSummary);

    const actions = document.createElement('div');
    actions.className = 'pending-order-actions';

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = 'btn btn-forest btn-sm';
    confirmBtn.textContent = 'Confirmar';
    confirmBtn.addEventListener('click', function () {
      patchOrder(order.id, { status: 'nuevo' });
    });

    const confirmWaBtn = document.createElement('button');
    confirmWaBtn.type = 'button';
    confirmWaBtn.className = 'btn btn-terracotta btn-sm';
    confirmWaBtn.textContent = 'Confirmar y WhatsApp ↗';
    confirmWaBtn.addEventListener('click', async function () {
      const links = buildOrderWhatsAppUrl(order);
      await patchOrder(order.id, { status: 'nuevo' });
      window.open(links.waUrl, '_blank', 'noopener,noreferrer');
    });

    const discardBtn = document.createElement('button');
    discardBtn.type = 'button';
    discardBtn.className = 'btn btn-outline-card btn-sm';
    discardBtn.textContent = 'Descartar';
    discardBtn.addEventListener('click', async function () {
      if (!window.confirm('¿Descartar el pedido sin confirmar ' + order.orderCode + '? Se eliminará de la bandeja y no pasará a cocina.')) {
        return;
      }
      clearBanners();
      try {
        const res = await adminApi.cleanupStalePending({ id: order.id });
        ordersState = ordersState.filter(function (o) { return o.id !== order.id; });
        renderKanban();
        showBanner(statusBanner, 'Pedido fantasma ' + order.orderCode + ' descartado (' + (res.deletedCount || 1) + ').');
      } catch (err) {
        if (err.unauthorized) {
          setAuthenticatedUI(false, { expired: true });
          return;
        }
        showBanner(errorBanner, err.message || 'No se pudo descartar el pedido.');
      }
    });

    actions.appendChild(confirmBtn);
    actions.appendChild(confirmWaBtn);
    actions.appendChild(discardBtn);

    row.appendChild(info);
    row.appendChild(actions);
    pendingList.appendChild(row);
  });
}

function renderKanban() {
  renderSummaryHeader();

  const columns = {
    nuevo: document.getElementById('col-nuevo'),
    preparando: document.getElementById('col-preparando'),
    listo: document.getElementById('col-listo'),
    entregado: document.getElementById('col-entregado'),
    cancelado: document.getElementById('col-cancelado'),
    canceladoMobile: document.getElementById('col-cancelado-mobile')
  };

  Object.keys(columns).forEach(function (k) {
    if (columns[k]) columns[k].textContent = '';
  });

  const filtered = filterOrders(ordersState, { filter: activeFilter, query: searchQuery });
  const ordered = sortOrdersByPriority(filtered);
  const hasFilter = activeFilter !== 'todos' || searchQuery.trim().length > 0;

  if (filterSummaryEl && filterCountEl) {
    filterSummaryEl.hidden = !hasFilter;
    if (hasFilter) {
      filterCountEl.textContent = 'Mostrando ' + ordered.length + ' de ' + ordersState.length + ' pedidos';
    }
  }

  filterButtons.forEach(function (btn) {
    const isSelected = btn.getAttribute('data-admin-filter') === activeFilter;
    btn.classList.toggle('is-active', isSelected);
    btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
  });

  densityButtons.forEach(function (btn) {
    const isSelected = btn.getAttribute('data-density') === boardDensity;
    btn.classList.toggle('is-active', isSelected);
    btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
  });

  const grouped = { por_confirmar: [], nuevo: [], preparando: [], listo: [], entregado: [], cancelado: [] };
  ordered.forEach(function (order) {
    if (grouped[order.status]) grouped[order.status].push(order);
  });

  renderPendingTray(grouped.por_confirmar);

  ['nuevo', 'preparando', 'listo', 'entregado'].forEach(function (statusKey) {
    const container = columns[statusKey];
    const list = grouped[statusKey];
    if (!container) return;

    if (list.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'kanban-empty';
      empty.textContent = hasFilter ? 'Sin coincidencias' : 'Sin pedidos aquí';
      container.appendChild(empty);
      return;
    }

    if (statusKey === 'entregado') {
      const limit = (showAllDelivered || hasFilter || list.length <= 5) ? list.length : 5;
      list.slice(0, limit).forEach(function (order) {
        container.appendChild(buildOrderCard(order));
      });
      if (list.length > 5 && !hasFilter) {
        const toggleDeliveredBtn = document.createElement('button');
        toggleDeliveredBtn.type = 'button';
        toggleDeliveredBtn.className = 'btn btn-outline-card btn-sm';
        toggleDeliveredBtn.textContent = showAllDelivered
          ? 'Mostrar solo 5 recientes'
          : 'Ver todos los entregados (' + list.length + ')';
        toggleDeliveredBtn.addEventListener('click', function () {
          showAllDelivered = !showAllDelivered;
          renderKanban();
        });
        container.appendChild(toggleDeliveredBtn);
      }
    } else {
      list.forEach(function (order) {
        container.appendChild(buildOrderCard(order));
      });
    }
  });

  if (columns.cancelado) {
    grouped.cancelado.forEach(function (order) {
      columns.cancelado.appendChild(buildOrderCard(order));
    });
  }

  if (columns.canceladoMobile) {
    if (grouped.cancelado.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'kanban-empty';
      empty.textContent = hasFilter ? 'Sin coincidencias' : 'Sin pedidos cancelados';
      columns.canceladoMobile.appendChild(empty);
    } else {
      grouped.cancelado.forEach(function (order) {
        columns.canceladoMobile.appendChild(buildOrderCard(order));
      });
    }
  }

  document.getElementById('count-nuevo').textContent = String(grouped.nuevo.length);
  document.getElementById('count-preparando').textContent = String(grouped.preparando.length);
  document.getElementById('count-listo').textContent = String(grouped.listo.length);
  document.getElementById('count-entregado').textContent = String(grouped.entregado.length);
  document.getElementById('count-cancelado').textContent = String(grouped.cancelado.length);
  document.getElementById('count-cancelado-m').textContent = String(grouped.cancelado.length);

  const mobileLabels = {
    nuevo: 'Nuevos (' + grouped.nuevo.length + ')',
    preparando: 'Preparando (' + grouped.preparando.length + ')',
    listo: 'Listos (' + grouped.listo.length + ')',
    entregado: 'Entregados (' + grouped.entregado.length + ')',
    cancelado: 'Cancelados (' + grouped.cancelado.length + ')'
  };
  mobileTabButtons.forEach(function (btn) {
    const col = btn.getAttribute('data-mobile-col');
    if (mobileLabels[col]) btn.textContent = mobileLabels[col];
  });

  applyMobileColumnVisibility();
}

function renderCatalogAdmin() {
  if (!catalogListEl) return;
  catalogListEl.textContent = '';

  catalogState.forEach(function (product) {
    const form = document.createElement('form');
    form.className = 'app-card catalog-admin-card';
    form.setAttribute('data-product-id', product.id);

    const topRow = document.createElement('div');
    topRow.className = 'catalog-admin-row';

    const nameWrap = document.createElement('div');
    nameWrap.className = 'form-field';
    const nameLabel = document.createElement('label');
    const nameId = 'prod-name-' + product.id;
    nameLabel.setAttribute('for', nameId);
    nameLabel.textContent = 'Nombre';
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.id = nameId;
    nameInput.className = 'form-input';
    nameInput.value = product.name;
    nameWrap.appendChild(nameLabel);
    nameWrap.appendChild(nameInput);

    const catWrap = document.createElement('div');
    catWrap.className = 'form-field';
    const catLabel = document.createElement('label');
    const catId = 'prod-cat-' + product.id;
    catLabel.setAttribute('for', catId);
    catLabel.textContent = 'Categoría';
    const catSelect = document.createElement('select');
    catSelect.id = catId;
    catSelect.className = 'form-select';
    categoriesState.forEach(function (optData) {
      const opt = document.createElement('option');
      opt.value = optData.id;
      opt.textContent = optData.label;
      opt.selected = product.category === optData.id;
      catSelect.appendChild(opt);
    });
    catWrap.appendChild(catLabel);
    catWrap.appendChild(catSelect);

    topRow.appendChild(nameWrap);
    topRow.appendChild(catWrap);

    const bottomRow = document.createElement('div');
    bottomRow.className = 'catalog-admin-row';

    const priceWrap = document.createElement('div');
    priceWrap.className = 'form-field';
    const priceLabel = document.createElement('label');
    const priceId = 'prod-price-' + product.id;
    priceLabel.setAttribute('for', priceId);
    priceLabel.textContent = 'Precio (S/)';
    const priceInput = document.createElement('input');
    priceInput.type = 'number';
    priceInput.id = priceId;
    priceInput.className = 'form-input';
    priceInput.step = '0.10';
    priceInput.min = '0.50';
    priceInput.max = '1000';
    priceInput.value = (product.unitPriceCents / 100).toFixed(2);
    priceWrap.appendChild(priceLabel);
    priceWrap.appendChild(priceInput);

    const descWrap = document.createElement('div');
    descWrap.className = 'form-field';
    const descLabel = document.createElement('label');
    const descId = 'prod-desc-' + product.id;
    descLabel.setAttribute('for', descId);
    descLabel.textContent = 'Descripción';
    const descInput = document.createElement('input');
    descInput.type = 'text';
    descInput.id = descId;
    descInput.className = 'form-input';
    descInput.value = product.description || '';
    descWrap.appendChild(descLabel);
    descWrap.appendChild(descInput);

    bottomRow.appendChild(priceWrap);
    bottomRow.appendChild(descWrap);

    const toggleRow = document.createElement('div');
    toggleRow.className = 'catalog-toggle-row';

    const checkLabel = document.createElement('label');
    checkLabel.className = 'checkbox-label';
    const availCheck = document.createElement('input');
    availCheck.type = 'checkbox';
    availCheck.checked = Boolean(product.available);
    const availSpan = document.createElement('span');
    availSpan.textContent = 'Disponible hoy';
    checkLabel.appendChild(availCheck);
    checkLabel.appendChild(availSpan);

    const saveBtn = document.createElement('button');
    saveBtn.type = 'submit';
    saveBtn.className = 'btn btn-forest btn-sm';
    saveBtn.textContent = 'Guardar cambios';

    toggleRow.appendChild(checkLabel);
    toggleRow.appendChild(saveBtn);

    form.appendChild(topRow);
    form.appendChild(bottomRow);
    form.appendChild(toggleRow);

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      clearBanners();
      const priceFloat = parseFloat(priceInput.value);
      if (isNaN(priceFloat) || priceFloat < 0.5) {
        showBanner(errorBanner, 'Ingresa un precio válido (mínimo S/ 0.50).');
        return;
      }
      saveBtn.disabled = true;
      saveBtn.textContent = 'Guardando...';
      try {
        const data = await adminApi.updateProduct({
          id: product.id,
          name: nameInput.value,
          category: catSelect.value,
          description: descInput.value,
          unitPriceCents: Math.round(priceFloat * 100),
          available: availCheck.checked,
          sortOrder: product.sortOrder
        });
        await loadDashboardData();
        showBanner(statusBanner, 'Presentación "' + data.product.name + '" actualizada.');
      } catch (err) {
        if (err.unauthorized) {
          setAuthenticatedUI(false, { expired: true });
          return;
        }
        showBanner(errorBanner, err.message || 'No se pudo actualizar la presentación.');
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Guardar cambios';
      }
    });

    catalogListEl.appendChild(form);
  });
}

function updateManualLiveTotal() {
  if (!manualLiveTotalEl || !manualItemsList) return;

  const priceMap = new Map(catalogState.map(function (p) { return [p.id, p.unitPriceCents]; }));
  let totalUnits = 0;
  let productsCents = 0;

  manualItemsList.querySelectorAll('[data-manual-product]').forEach(function (input) {
    const qty = parseInt(input.value, 10);
    const id = input.getAttribute('data-manual-product');
    if (!isNaN(qty) && qty > 0 && priceMap.has(id)) {
      totalUnits += qty;
      productsCents += qty * priceMap.get(id);
    }
  });

  const hasShipping = manualModeSelect && (manualModeSelect.value === 'delivery' || manualModeSelect.value === 'punto');
  const feeFloat = manualFeeInput ? parseFloat(manualFeeInput.value || '0') : 0;
  const feeCents = hasShipping && !isNaN(feeFloat) && feeFloat > 0 ? Math.round(feeFloat * 100) : 0;
  const finalCents = productsCents + feeCents;

  if (hasShipping && feeCents > 0) {
    manualLiveTotalEl.textContent = 'Total: ' + totalUnits + ' und. · Productos ' +
      formatSoles(productsCents) + ' + Envío ' + formatSoles(feeCents) + ' = ' + formatSoles(finalCents);
  } else {
    manualLiveTotalEl.textContent = 'Total: ' + totalUnits + ' und. · Productos ' + formatSoles(productsCents);
  }
}

function renderManualItemsInputs() {
  if (!manualItemsList) return;
  manualItemsList.textContent = '';

  catalogState.forEach(function (product) {
    const row = document.createElement('div');
    row.className = 'manual-item-row';

    const label = document.createElement('label');
    const inputId = 'manual-qty-' + product.id;
    label.setAttribute('for', inputId);
    label.textContent = product.name + ' (' + formatSoles(product.unitPriceCents) + ')';

    const input = document.createElement('input');
    input.type = 'number';
    input.id = inputId;
    input.className = 'form-input';
    input.min = '0';
    input.max = '500';
    input.value = '0';
    input.setAttribute('data-manual-product', product.id);
    input.addEventListener('input', updateManualLiveTotal);

    row.appendChild(label);
    row.appendChild(input);
    manualItemsList.appendChild(row);
  });

  updateManualLiveTotal();
}

async function patchOrder(orderId, patch) {
  clearBanners();
  try {
    const data = await adminApi.updateOrder(orderId, patch);
    ordersState = ordersState.map(function (o) {
      return o.id === orderId ? data.order : o;
    });
    renderKanban();
    if (data.meta && data.meta.depositAdjusted) {
      showBanner(
        statusBanner,
        'Pedido ' + data.order.orderCode + ' actualizado. Aviso: el total bajó, por lo que el adelanto se ajustó a ' +
          formatSoles(data.order.depositCents) + ' (diferencia a devolver/ajustar: ' +
          formatSoles(data.meta.depositExcessCents) + ').'
      );
    } else {
      showBanner(statusBanner, 'Pedido ' + data.order.orderCode + ' actualizado.');
    }
    return data;
  } catch (err) {
    if (err.unauthorized) {
      setAuthenticatedUI(false, { expired: true });
      return null;
    }
    showBanner(errorBanner, err.message || 'No se pudo actualizar el pedido.');
    return null;
  }
}

function getEditLiveTotals() {
  if (!editItemsList) return { totalUnits: 0, productsCents: 0, feeCents: 0, totalCents: 0, depositCents: 0 };
  let totalUnits = 0;
  let productsCents = 0;

  editItemsList.querySelectorAll('[data-edit-product]').forEach(function (input) {
    const qty = parseInt(input.value, 10);
    const unitCents = Number(input.getAttribute('data-unit-price') || 0);
    if (!isNaN(qty) && qty > 0) {
      totalUnits += qty;
      productsCents += qty * unitCents;
    }
  });

  const hasShipping = editModeSelect && (editModeSelect.value === 'delivery' || editModeSelect.value === 'punto');
  const feeFloat = editFeeInput ? parseFloat(editFeeInput.value || '0') : 0;
  const feeCents = hasShipping && !isNaN(feeFloat) && feeFloat > 0 ? Math.round(feeFloat * 100) : 0;
  const totalCents = productsCents + feeCents;
  const depFloat = editDepositInput ? parseFloat(editDepositInput.value || '0') : 0;
  const rawDepositCents = !isNaN(depFloat) && depFloat >= 0 ? Math.round(depFloat * 100) : 0;

  return { totalUnits, productsCents, feeCents, totalCents, depositCents: rawDepositCents };
}

function updateEditLiveTotal() {
  if (!editLiveTotalEl) return;
  const t = getEditLiveTotals();
  const clampedDep = Math.min(t.depositCents, t.totalCents);
  const remaining = Math.max(0, t.totalCents - clampedDep);
  let text = t.totalUnits + ' und. · Total: ' + formatSoles(t.totalCents) +
    ' · Adelanto: ' + formatSoles(clampedDep) + ' · Resta: ' + formatSoles(remaining);
  if (t.depositCents > t.totalCents) {
    text += ' (se ajustará exceso de ' + formatSoles(t.depositCents - t.totalCents) + ')';
  }
  editLiveTotalEl.textContent = text;
}

function closeEditOrderModal() {
  if (!editModal || editModal.hidden) return;
  editModal.hidden = true;
  editingOrder = null;
}

function syncModeModalFields(mode, fieldsEl, addressLabelEl, addressInputEl, feeLabelEl) {
  if (fieldsEl) fieldsEl.hidden = mode === 'recojo';
  if (addressLabelEl && addressInputEl) {
    if (mode === 'punto') {
      addressLabelEl.textContent = 'Punto de encuentro / ref. (opcional)';
      addressInputEl.placeholder = 'Ej. Plaza de Armas, Óvalo (opcional)';
    } else {
      addressLabelEl.textContent = 'Dirección / referencia';
      addressInputEl.placeholder = 'Ej. Jr. Lima 200';
    }
  }
  if (feeLabelEl) {
    feeLabelEl.textContent = mode === 'punto' ? 'Costo envío opcional (S/)' : 'Costo delivery (S/)';
  }
}

function openEditOrderModal(order) {
  if (!editModal || !editItemsList) return;
  editingOrder = order;
  if (editErrorEl) editErrorEl.hidden = true;
  if (editModalTitle) editModalTitle.textContent = 'Editar pedido ' + order.orderCode;
  const modeVal = order.deliveryMode === 'delivery' ? 'delivery' : (order.deliveryMode === 'punto' ? 'punto' : 'recojo');
  if (editModeSelect) editModeSelect.value = modeVal;
  syncModeModalFields(modeVal, editDeliveryFields, editAddressLabel, editAddressInput, editFeeLabel);
  if (editAddressInput) editAddressInput.value = order.deliveryAddress || '';
  if (editFeeInput) editFeeInput.value = ((Number(order.deliveryFeeCents || 0)) / 100).toFixed(2);
  if (editScheduledInput) editScheduledInput.value = order.scheduledFor || 'Hoy';
  if (editDateInput) {
    editDateInput.min = toLocalIsoDate();
    editDateInput.value = /^\d{4}-\d{2}-\d{2}$/.test(order.scheduledFor || '') ? order.scheduledFor : '';
  }
  if (editNotesInput) editNotesInput.value = order.notes || '';
  if (editDepositInput) {
    const dep = Number(order.depositCents || 0);
    editDepositInput.value = (dep / 100).toFixed(2);
  }

  const qtyById = new Map();
  (order.items || []).forEach(function (it) {
    if (it.productId) {
      qtyById.set(it.productId, (qtyById.get(it.productId) || 0) + Number(it.quantity || 0));
    }
  });

  const combinedProducts = catalogState.map(function (p) {
    return {
      id: p.id,
      name: p.name + (p.available ? '' : ' (Pausado)'),
      unitPriceCents: p.unitPriceCents
    };
  });
  const knownIds = new Set(combinedProducts.map(function (p) { return p.id; }));
  (order.items || []).forEach(function (it) {
    if (it.productId && !knownIds.has(it.productId)) {
      knownIds.add(it.productId);
      combinedProducts.push({
        id: it.productId,
        name: it.productNameSnapshot + ' (Histórico)',
        unitPriceCents: Number(it.unitPriceCents || 0)
      });
    }
  });

  editItemsList.textContent = '';
  combinedProducts.forEach(function (prod) {
    const row = document.createElement('div');
    row.className = 'manual-item-row';

    const label = document.createElement('label');
    const inputId = 'edit-qty-' + prod.id;
    label.setAttribute('for', inputId);
    label.textContent = prod.name + ' (' + formatSoles(prod.unitPriceCents) + ')';

    const input = document.createElement('input');
    input.type = 'number';
    input.id = inputId;
    input.className = 'form-input';
    input.min = '0';
    input.max = '500';
    input.value = String(qtyById.get(prod.id) || 0);
    input.setAttribute('data-edit-product', prod.id);
    input.setAttribute('data-unit-price', String(prod.unitPriceCents));
    input.addEventListener('input', updateEditLiveTotal);

    row.appendChild(label);
    row.appendChild(input);
    editItemsList.appendChild(row);
  });

  updateEditLiveTotal();
  editModal.hidden = false;
}

function syncNewProductCategoriesSelect() {
  if (!newProdCategorySelect) return;
  const prev = newProdCategorySelect.value;
  newProdCategorySelect.textContent = '';
  categoriesState.forEach(function (cat) {
    const opt = document.createElement('option');
    opt.value = cat.id;
    opt.textContent = cat.label;
    if (cat.id === prev) opt.selected = true;
    newProdCategorySelect.appendChild(opt);
  });
}

function appendZoneRow(zone = { id: '', label: '', feeCents: 0 }) {
  if (!bizZonesListEl) return;
  const row = document.createElement('div');
  row.className = 'business-dynamic-row';

  const labelInput = document.createElement('input');
  labelInput.type = 'text';
  labelInput.className = 'form-input biz-zone-label';
  labelInput.maxLength = 60;
  labelInput.placeholder = 'Ej. Centro / Baños del Inca';
  labelInput.value = zone.label || '';
  labelInput.setAttribute('data-zone-id', zone.id || '');

  const feeInput = document.createElement('input');
  feeInput.type = 'number';
  feeInput.className = 'form-input biz-zone-fee';
  feeInput.min = '0';
  feeInput.max = '500';
  feeInput.step = '0.50';
  feeInput.placeholder = 'S/ 0.00';
  feeInput.value = (Number(zone.feeCents || 0) / 100).toFixed(2);

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'btn btn-outline-card btn-sm';
  removeBtn.textContent = 'Quitar';
  removeBtn.addEventListener('click', function () {
    row.remove();
  });

  row.appendChild(labelInput);
  row.appendChild(feeInput);
  row.appendChild(removeBtn);
  bizZonesListEl.appendChild(row);
}

function appendCategoryRow(cat = { id: '', label: '' }) {
  if (!bizCategoriesListEl) return;
  const row = document.createElement('div');
  row.className = 'business-dynamic-row business-cat-row';

  const labelInput = document.createElement('input');
  labelInput.type = 'text';
  labelInput.className = 'form-input biz-cat-label';
  labelInput.maxLength = 40;
  labelInput.placeholder = 'Ej. Bebidas / Postres';
  labelInput.value = cat.label || '';
  labelInput.setAttribute('data-cat-id', cat.id || '');

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'btn btn-outline-card btn-sm';
  removeBtn.textContent = 'Quitar';
  removeBtn.addEventListener('click', function () {
    if (bizCategoriesListEl.children.length <= 1) return;
    row.remove();
  });

  row.appendChild(labelInput);
  row.appendChild(removeBtn);
  bizCategoriesListEl.appendChild(row);
}

function renderStoreQr() {
  if (!qrPreviewEl) return;
  const storeUrl = window.location.origin + '/';
  if (qrUrlEl) qrUrlEl.textContent = storeUrl;

  const activePreset = themePresetsState.find(function (t) { return t.id === selectedThemePreset; }) || themePresetsState[0];
  const darkColor = activePreset ? activePreset.primary : '#263529';

  qrPreviewEl.textContent = '';
  try {
    const matrix = generateQrMatrix(storeUrl);
    const quiet = 4;
    const total = matrix.length + quiet * 2;
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + total + ' ' + total);
    svg.setAttribute('width', '220');
    svg.setAttribute('height', '220');
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Código QR de la tienda');

    const bg = document.createElementNS(svgNS, 'rect');
    bg.setAttribute('width', String(total));
    bg.setAttribute('height', String(total));
    bg.setAttribute('fill', '#FFFFFF');
    svg.appendChild(bg);

    const g = document.createElementNS(svgNS, 'g');
    g.setAttribute('fill', darkColor);
    for (let r = 0; r < matrix.length; r += 1) {
      for (let c = 0; c < matrix.length; c += 1) {
        if (matrix[r][c]) {
          const rect = document.createElementNS(svgNS, 'rect');
          rect.setAttribute('x', String(c + quiet));
          rect.setAttribute('y', String(r + quiet));
          rect.setAttribute('width', '1');
          rect.setAttribute('height', '1');
          g.appendChild(rect);
        }
      }
    }
    svg.appendChild(g);
    qrPreviewEl.appendChild(svg);
  } catch {
    qrPreviewEl.textContent = 'No se pudo generar el QR para esta URL.';
  }
}

function renderThemePresetCards() {
  if (!bizThemePresetsEl) return;
  bizThemePresetsEl.textContent = '';
  themePresetsState.forEach(function (preset) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-preset-card' + (preset.id === selectedThemePreset ? ' is-selected' : '');
    btn.setAttribute('role', 'radio');
    btn.setAttribute('data-theme-preset', preset.id);
    btn.setAttribute('aria-checked', preset.id === selectedThemePreset ? 'true' : 'false');

    const swatches = document.createElement('span');
    swatches.className = 'theme-swatches';
    [preset.primary, preset.accent, preset.gold].forEach(function (hex) {
      const dot = document.createElement('i');
      dot.style.backgroundColor = hex;
      swatches.appendChild(dot);
    });

    const label = document.createElement('strong');
    label.textContent = preset.label;

    btn.appendChild(swatches);
    btn.appendChild(label);
    btn.addEventListener('click', function () {
      selectedThemePreset = preset.id;
      document.documentElement.setAttribute('data-theme', preset.id);
      renderThemePresetCards();
      renderStoreQr();
    });
    bizThemePresetsEl.appendChild(btn);
  });
}

function renderBusinessAdmin() {
  if (!tenantState) return;
  if (bizNameInput) bizNameInput.value = tenantState.name || '';
  if (bizCityInput) bizCityInput.value = tenantState.city || '';
  if (bizTaglineInput) bizTaglineInput.value = tenantState.tagline || '';
  if (bizWaPrimaryInput) bizWaPrimaryInput.value = tenantState.whatsappPrimary || '';
  if (bizWaSecondaryInput) bizWaSecondaryInput.value = tenantState.whatsappSecondary || '';
  if (bizAddressInput) bizAddressInput.value = tenantState.pickupAddress || '';
  if (bizMapsUrlInput) bizMapsUrlInput.value = tenantState.pickupMapsUrl || '';
  if (bizScheduleInput) bizScheduleInput.value = tenantState.scheduleNote || '';
  if (bizPaymentInfoInput) bizPaymentInfoInput.value = tenantState.paymentInfo || '';

  selectedThemePreset = tenantState.themePreset || 'campo';
  document.documentElement.setAttribute('data-theme', selectedThemePreset);
  renderThemePresetCards();

  if (bizZonesListEl) {
    bizZonesListEl.textContent = '';
    const zones = Array.isArray(tenantState.deliveryZones) ? tenantState.deliveryZones : [];
    zones.forEach(appendZoneRow);
  }

  if (bizCategoriesListEl) {
    bizCategoriesListEl.textContent = '';
    categoriesState.forEach(appendCategoryRow);
  }

  syncNewProductCategoriesSelect();
  renderStoreQr();
}

async function loadDashboardData() {
  lastFetchTs = Date.now();
  clearBanners();
  try {
    const [ordersData, catalogData, tenantData] = await Promise.all([
      adminApi.fetchOrders(),
      adminApi.fetchCatalog(),
      adminApi.fetchTenant().catch(function () { return null; })
    ]);

    const nextOrders = Array.isArray(ordersData.orders) ? ordersData.orders : [];
    if (hasLoadedOnce) {
      const hasNewOrder = nextOrders.some(function (o) {
        return !knownOrderIds.has(o.id) && (o.status === 'por_confirmar' || o.status === 'nuevo');
      });
      if (hasNewOrder) playNewOrderChime();
    }
    knownOrderIds = new Set(nextOrders.map(function (o) { return o.id; }));
    hasLoadedOnce = true;

    ordersState = nextOrders;
    catalogState = Array.isArray(catalogData.products) ? catalogData.products : [];
    if (tenantData && tenantData.tenant) {
      tenantState = tenantData.tenant;
      ordersPausedState = Boolean(tenantState.ordersPaused);
      if (Array.isArray(tenantData.categories) && tenantData.categories.length > 0) {
        categoriesState = tenantData.categories;
      }
      if (Array.isArray(tenantData.themePresets) && tenantData.themePresets.length > 0) {
        themePresetsState = tenantData.themePresets;
      }
    }
    updateToolbarButtons();

    renderKanban();
    renderCatalogAdmin();
    renderManualItemsInputs();
    renderBusinessAdmin();
  } catch (err) {
    if (err.unauthorized) {
      setAuthenticatedUI(false, { expired: true });
      return;
    }
    showBanner(errorBanner, 'No se pudo cargar la información del panel.');
  }
}

function closeManualModal() {
  if (!manualModal || manualModal.hidden) return;
  manualModal.hidden = true;
  if (openManualBtn) openManualBtn.focus();
}

if (loginForm) {
  loginForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    loginErrorEl.hidden = true;
    try {
      await adminApi.login(passwordInput.value);
      passwordInput.value = '';
      setAuthenticatedUI(true);
      await loadDashboardData();
    } catch (err) {
      loginErrorEl.textContent = err.message || 'No se pudo iniciar sesión.';
      loginErrorEl.hidden = false;
    }
  });
}

if (logoutBtn) {
  logoutBtn.addEventListener('click', async function () {
    await adminApi.logout().catch(function () {});
    setAuthenticatedUI(false);
  });
}

viewTabs.forEach(function (tab) {
  tab.addEventListener('click', function () {
    activeView = tab.getAttribute('data-admin-view') || 'kanban';
    viewTabs.forEach(function (t) {
      const active = t.getAttribute('data-admin-view') === activeView;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    kanbanPanel.hidden = activeView !== 'kanban';
    catalogPanel.hidden = activeView !== 'catalog';
    if (businessPanel) businessPanel.hidden = activeView !== 'business';
  });
});

if (bizAddZoneBtn) {
  bizAddZoneBtn.addEventListener('click', function () {
    appendZoneRow({ id: '', label: '', feeCents: 0 });
  });
}

if (bizAddCatBtn) {
  bizAddCatBtn.addEventListener('click', function () {
    appendCategoryRow({ id: '', label: '' });
  });
}

if (businessForm) {
  businessForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    clearBanners();

    const zones = [];
    if (bizZonesListEl) {
      bizZonesListEl.querySelectorAll('.business-dynamic-row').forEach(function (row) {
        const labelInput = row.querySelector('.biz-zone-label');
        const feeInput = row.querySelector('.biz-zone-fee');
        const label = labelInput ? labelInput.value.trim() : '';
        if (!label) return;
        const feeVal = parseFloat(feeInput ? feeInput.value : '0');
        zones.push({
          id: labelInput.getAttribute('data-zone-id') || '',
          label: label,
          feeCents: Number.isFinite(feeVal) && feeVal >= 0 ? Math.round(feeVal * 100) : 0
        });
      });
    }

    const categories = [];
    if (bizCategoriesListEl) {
      bizCategoriesListEl.querySelectorAll('.business-cat-row').forEach(function (row) {
        const labelInput = row.querySelector('.biz-cat-label');
        const label = labelInput ? labelInput.value.trim() : '';
        if (!label) return;
        categories.push({
          id: labelInput.getAttribute('data-cat-id') || '',
          label: label
        });
      });
    }

    try {
      const res = await adminApi.updateTenant({
        name: bizNameInput ? bizNameInput.value : '',
        city: bizCityInput ? bizCityInput.value : '',
        tagline: bizTaglineInput ? bizTaglineInput.value : '',
        whatsappPrimary: bizWaPrimaryInput ? bizWaPrimaryInput.value : '',
        whatsappSecondary: bizWaSecondaryInput ? bizWaSecondaryInput.value : '',
        pickupAddress: bizAddressInput ? bizAddressInput.value : '',
        pickupMapsUrl: bizMapsUrlInput ? bizMapsUrlInput.value : '',
        scheduleNote: bizScheduleInput ? bizScheduleInput.value : '',
        paymentInfo: bizPaymentInfoInput ? bizPaymentInfoInput.value : '',
        themePreset: selectedThemePreset,
        deliveryZones: zones,
        categories: categories
      });

      if (res && res.tenant) tenantState = res.tenant;
      if (res && Array.isArray(res.categories)) categoriesState = res.categories;
      renderBusinessAdmin();
      renderCatalogAdmin();
      showBanner(statusBanner, 'Configuración del negocio guardada correctamente.');
    } catch (err) {
      if (err.unauthorized) {
        setAuthenticatedUI(false, { expired: true });
        return;
      }
      showBanner(errorBanner, err.message || 'No se pudo guardar la configuración del negocio.');
    }
  });
}

if (qrDownloadBtn) {
  qrDownloadBtn.addEventListener('click', function () {
    const storeUrl = window.location.origin + '/';
    const activePreset = themePresetsState.find(function (t) { return t.id === selectedThemePreset; }) || themePresetsState[0];
    const svgText = buildQrSvgString(storeUrl, {
      darkColor: activePreset ? activePreset.primary : '#263529'
    });
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'qr-' + ((tenantState && tenantState.slug) || 'tienda') + '.svg';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });
}

if (qrCopyUrlBtn) {
  qrCopyUrlBtn.addEventListener('click', function () {
    copyWithButtonFeedback(window.location.origin + '/', qrCopyUrlBtn);
  });
}

mobileTabButtons.forEach(function (btn) {
  btn.addEventListener('click', function () {
    activeMobileCol = btn.getAttribute('data-mobile-col') || 'nuevo';
    applyMobileColumnVisibility();
  });
});

if (togglePwBtn && passwordInput) {
  togglePwBtn.addEventListener('click', function () {
    const isHidden = passwordInput.type === 'password';
    passwordInput.type = isHidden ? 'text' : 'password';
    togglePwBtn.textContent = isHidden ? 'Ocultar' : 'Ver';
  });
}

if (soundBtn) {
  soundBtn.addEventListener('click', function () {
    soundEnabled = !soundEnabled;
    updateToolbarButtons();
    if (soundEnabled) playNewOrderChime();
  });
}

if (pauseBtn) {
  pauseBtn.addEventListener('click', async function () {
    const nextPaused = !ordersPausedState;
    try {
      const res = await adminApi.updateSettings({ ordersPaused: nextPaused });
      ordersPausedState = Boolean(res?.settings?.ordersPaused);
      updateToolbarButtons();
      showBanner(
        statusBanner,
        ordersPausedState
          ? 'Pedidos web pausados por hoy. Los clientes verán un aviso para escribir por WhatsApp.'
          : 'Pedidos web reactivados.'
      );
    } catch (err) {
      if (err.unauthorized) {
        setAuthenticatedUI(false, { expired: true });
        return;
      }
      showBanner(errorBanner, err.message || 'No se pudo cambiar el estado de la tienda.');
    }
  });
}

if (refreshBtn) {
  refreshBtn.addEventListener('click', loadDashboardData);
}

if (openManualBtn) {
  openManualBtn.addEventListener('click', function () {
    manualErrorEl.hidden = true;
    manualModal.hidden = false;
    if (manualModeSelect) {
      syncModeModalFields(manualModeSelect.value, manualDeliveryFields, manualAddressLabel, manualAddressInput, manualFeeLabel);
    }
    if (manualDateInput) manualDateInput.min = toLocalIsoDate();
    updateManualLiveTotal();
    document.getElementById('manual-name').focus();
  });
}

if (manualCloseBtn) manualCloseBtn.addEventListener('click', closeManualModal);
if (manualCancelBtn) manualCancelBtn.addEventListener('click', closeManualModal);

if (manualModal) {
  manualModal.addEventListener('click', function (event) {
    if (event.target === manualModal) {
      closeManualModal();
    }
  });
}

document.addEventListener('keydown', function (event) {
  if (event.key === 'Escape') {
    if (manualModal && !manualModal.hidden) closeManualModal();
    if (editModal && !editModal.hidden) closeEditOrderModal();
  }
});

if (manualModeSelect) {
  manualModeSelect.addEventListener('change', function () {
    syncModeModalFields(manualModeSelect.value, manualDeliveryFields, manualAddressLabel, manualAddressInput, manualFeeLabel);
    updateManualLiveTotal();
  });
}

if (manualFeeInput) {
  manualFeeInput.addEventListener('input', updateManualLiveTotal);
}

if (manualDateInput && manualScheduledInput) {
  manualDateInput.addEventListener('change', function () {
    if (manualDateInput.value) {
      manualScheduledInput.value = manualDateInput.value;
    }
  });
}

if (searchInput) {
  searchInput.addEventListener('input', function () {
    searchQuery = searchInput.value || '';
    renderKanban();
  });
}

filterButtons.forEach(function (btn) {
  btn.addEventListener('click', function () {
    activeFilter = btn.getAttribute('data-admin-filter') || 'todos';
    renderKanban();
  });
});

densityButtons.forEach(function (btn) {
  btn.addEventListener('click', function () {
    const next = btn.getAttribute('data-density') === 'compact' ? 'compact' : 'detailed';
    if (next === boardDensity) return;
    boardDensity = next;
    saveDensity(boardDensity);
    toggledCardIds.clear();
    renderKanban();
  });
});

if (clearFiltersBtn) {
  clearFiltersBtn.addEventListener('click', function () {
    searchQuery = '';
    activeFilter = 'todos';
    if (searchInput) searchInput.value = '';
    renderKanban();
  });
}

if (manualForm) {
  manualForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    manualErrorEl.hidden = true;

    const items = [];
    manualItemsList.querySelectorAll('[data-manual-product]').forEach(function (input) {
      const qty = parseInt(input.value, 10);
      if (!isNaN(qty) && qty > 0) {
        items.push({ productId: input.getAttribute('data-manual-product'), quantity: qty });
      }
    });

    if (items.length === 0) {
      manualErrorEl.textContent = 'Agrega al menos 1 unidad al pedido.';
      manualErrorEl.hidden = false;
      return;
    }

    const feeVal = parseFloat((manualFeeInput && manualFeeInput.value) || '0');
    const manualMode = manualModeSelect.value;
    const payload = {
      customerName: document.getElementById('manual-name').value,
      customerPhone: document.getElementById('manual-phone').value,
      deliveryMode: manualMode,
      deliveryAddress: document.getElementById('manual-address').value,
      scheduledFor: manualScheduledInput ? manualScheduledInput.value : 'Hoy',
      deliveryFeeCents: (manualMode === 'delivery' || manualMode === 'punto') && !isNaN(feeVal) ? Math.round(feeVal * 100) : 0,
      notes: document.getElementById('manual-notes').value,
      items
    };

    try {
      const data = await adminApi.createManualOrder(payload);
      manualForm.reset();
      if (manualScheduledInput) manualScheduledInput.value = 'Hoy';
      manualDeliveryFields.hidden = true;
      closeManualModal();
      await loadDashboardData();
      showManualCreatedBanner(data.order);
    } catch (err) {
      if (err.unauthorized) {
        closeManualModal();
        setAuthenticatedUI(false, { expired: true });
        return;
      }
      manualErrorEl.textContent = err.message || 'No se pudo guardar el pedido manual.';
      manualErrorEl.hidden = false;
    }
  });
}

if (cleanupGhostsBtn) {
  cleanupGhostsBtn.addEventListener('click', async function () {
    const cutoffMs = Date.now() - STALE_PENDING_HOURS * 3600 * 1000;
    const staleCount = ordersState.filter(function (o) {
      if (o.status !== 'por_confirmar') return false;
      const ts = new Date(o.createdAt).getTime();
      return !Number.isNaN(ts) && ts <= cutoffMs;
    }).length;
    if (staleCount === 0) return;

    if (!window.confirm('¿Eliminar ' + staleCount + ' pedido(s) sin confirmar de hace más de 24 horas? Los pedidos confirmados y recientes no se tocarán.')) {
      return;
    }

    clearBanners();
    try {
      const res = await adminApi.cleanupStalePending({ olderThanHours: STALE_PENDING_HOURS });
      await loadDashboardData();
      showBanner(statusBanner, 'Se eliminaron ' + (res.deletedCount || 0) + ' pedido(s) fantasma antiguos.');
    } catch (err) {
      if (err.unauthorized) {
        setAuthenticatedUI(false, { expired: true });
        return;
      }
      showBanner(errorBanner, err.message || 'No se pudieron limpiar los pedidos antiguos.');
    }
  });
}

if (editCloseBtn) editCloseBtn.addEventListener('click', closeEditOrderModal);
if (editCancelBtn) editCancelBtn.addEventListener('click', closeEditOrderModal);
if (editModal) {
  editModal.addEventListener('click', function (event) {
    if (event.target === editModal) closeEditOrderModal();
  });
}
if (editModeSelect) {
  editModeSelect.addEventListener('change', function () {
    const nextMode = editModeSelect.value;
    if (nextMode === 'punto' && editingOrder && editingOrder.deliveryMode === 'delivery' && editFeeInput) {
      editFeeInput.value = '0.00';
    }
    syncModeModalFields(nextMode, editDeliveryFields, editAddressLabel, editAddressInput, editFeeLabel);
    updateEditLiveTotal();
  });
}
if (editFeeInput) editFeeInput.addEventListener('input', updateEditLiveTotal);
if (editDepositInput) editDepositInput.addEventListener('input', updateEditLiveTotal);
if (editDateInput && editScheduledInput) {
  editDateInput.addEventListener('change', function () {
    if (editDateInput.value) editScheduledInput.value = editDateInput.value;
  });
}
if (editDeposit50Btn && editDepositInput) {
  editDeposit50Btn.addEventListener('click', function () {
    const t = getEditLiveTotals();
    editDepositInput.value = ((Math.round(t.totalCents / 2)) / 100).toFixed(2);
    updateEditLiveTotal();
  });
}
if (editForm) {
  editForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (!editingOrder) return;
    if (editErrorEl) editErrorEl.hidden = true;

    const items = [];
    editItemsList.querySelectorAll('[data-edit-product]').forEach(function (input) {
      const qty = parseInt(input.value, 10);
      if (!isNaN(qty) && qty > 0) {
        items.push({ productId: input.getAttribute('data-edit-product'), quantity: qty });
      }
    });

    if (items.length === 0) {
      editErrorEl.textContent = 'El pedido debe tener al menos 1 unidad.';
      editErrorEl.hidden = false;
      return;
    }

    const mode = editModeSelect ? editModeSelect.value : 'recojo';
    const address = editAddressInput ? editAddressInput.value.trim() : '';
    if (mode === 'delivery' && address.length < 3) {
      editErrorEl.textContent = 'Para delivery indica la dirección o referencia.';
      editErrorEl.hidden = false;
      return;
    }

    const t = getEditLiveTotals();
    const prevDeposit = Number(editingOrder.depositCents || 0);
    const depositValChanged = Math.abs(t.depositCents - prevDeposit) > 0;
    const payload = {
      items,
      deliveryMode: mode,
      deliveryAddress: (mode === 'delivery' || mode === 'punto') ? address : '',
      deliveryFeeCents: (mode === 'delivery' || mode === 'punto') ? t.feeCents : 0,
      scheduledFor: editScheduledInput ? editScheduledInput.value.trim() || 'Hoy' : 'Hoy',
      notes: editNotesInput ? editNotesInput.value.trim() : ''
    };

    if (depositValChanged) {
      if (t.depositCents > t.totalCents) {
        editErrorEl.textContent = 'El adelanto no puede superar el total del pedido (' + formatSoles(t.totalCents) + ').';
        editErrorEl.hidden = false;
        return;
      }
      payload.depositCents = t.depositCents;
    }

    if (editSubmitBtn) {
      editSubmitBtn.disabled = true;
      editSubmitBtn.textContent = 'Guardando...';
    }
    try {
      const res = await patchOrder(editingOrder.id, payload);
      if (res && res.order) {
        closeEditOrderModal();
      }
    } finally {
      if (editSubmitBtn) {
        editSubmitBtn.disabled = false;
        editSubmitBtn.textContent = 'Guardar cambios';
      }
    }
  });
}

if (addProductForm) {
  addProductForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    clearBanners();
    const priceVal = parseFloat(document.getElementById('new-prod-price').value);
    if (isNaN(priceVal) || priceVal < 0.5) {
      showBanner(errorBanner, 'El precio debe ser al menos S/ 0.50.');
      return;
    }
    try {
      const data = await adminApi.createProduct({
        name: document.getElementById('new-prod-name').value,
        category: document.getElementById('new-prod-category').value,
        description: document.getElementById('new-prod-desc').value,
        unitPriceCents: Math.round(priceVal * 100),
        available: true
      });
      addProductForm.reset();
      document.getElementById('new-prod-price').value = '2.00';
      await loadDashboardData();
      showBanner(statusBanner, 'Presentación "' + data.product.name + '" agregada al catálogo.');
    } catch (err) {
      if (err.unauthorized) {
        setAuthenticatedUI(false, { expired: true });
        return;
      }
      showBanner(errorBanner, err.message || 'No se pudo agregar la presentación.');
    }
  });
}

window.addEventListener('resize', applyMobileColumnVisibility);

document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'visible' && !dashboardView.hidden) {
    if (Date.now() - lastFetchTs >= VISIBILITY_COOLDOWN_MS) {
      loadDashboardData();
    }
  }
});

async function initAdmin() {
  try {
    const data = await adminApi.getSession();
    const isAuth = Boolean(data && data.authenticated);
    setAuthenticatedUI(isAuth);
    if (isAuth) {
      await loadDashboardData();
    }
  } catch {
    setAuthenticatedUI(false);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAdmin);
} else {
  initAdmin();
}
