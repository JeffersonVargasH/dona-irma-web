import {
  BUSINESS_PHONES,
  buildWhatsAppUrl,
  copyToClipboard,
  formatSoles,
  readRecentOrders,
  saveRecentOrder,
  toLocalIsoDate
} from './shared/formatters.js';

/**
 * DOÑA IRMA — Interacciones, Asistente Rápido de WhatsApp y Accesibilidad
 * Sin dependencias externas, ligero y enfocado en conversión.
 */

/* 1. Configuración centralizada de números, mensajes y catálogo base */
const WHATSAPP_CONFIG = {
  principalPhone: BUSINESS_PHONES.principal,
  alternativoPhone: BUSINESS_PHONES.alternativo,
  messages: {
    general: 'Hola Doña Irma, quisiera saber si tiene tamales y humitas disponibles para hoy.',
    tamales: 'Hola Doña Irma, quisiera hacer un pedido de tamales para hoy.',
    humitas: 'Hola Doña Irma, quisiera hacer un pedido de humitas para hoy.',
    delivery: 'Hola Doña Irma, quisiera hacer un pedido con delivery en Cajamarca y consultar el costo de envío.',
    recojo: 'Hola Doña Irma, quisiera saber si tiene tamales y humitas disponibles para pasar a recoger hoy.',
    eventos: 'Hola Doña Irma, quisiera cotizar un encargo de tamales y humitas para un evento o reunión.'
  }
};

const DEFAULT_CATALOG = [
  {
    id: 'tamal-clasico',
    category: 'tamal',
    categoryLabel: 'Tamales',
    name: 'Tamal clásico',
    description: 'Presentación tradicional (precio ref.)',
    unitPriceCents: 200
  },
  {
    id: 'tamal-especial',
    category: 'tamal',
    categoryLabel: 'Tamales',
    name: 'Tamal especial / grande',
    description: 'Mayor tamaño y relleno (precio ref.)',
    unitPriceCents: 400
  },
  {
    id: 'humita-dulce',
    category: 'humita',
    categoryLabel: 'Humitas',
    name: 'Humita dulce',
    description: 'Suave y tradicional para compartir (precio ref.)',
    unitPriceCents: 200
  },
  {
    id: 'humita-salada',
    category: 'humita',
    categoryLabel: 'Humitas',
    name: 'Humita salada / con queso',
    description: 'Receta clásica cajamarquina (precio ref.)',
    unitPriceCents: 200
  }
];

/* Inicializar todos los enlaces declarativos con data-wa-intent */
function initWhatsAppLinks() {
  const links = document.querySelectorAll('[data-wa-intent]');
  links.forEach(function (link) {
    const intent = link.getAttribute('data-wa-intent');
    const targetNumber = link.getAttribute('data-wa-target') === 'alternativo'
      ? WHATSAPP_CONFIG.alternativoPhone
      : WHATSAPP_CONFIG.principalPhone;

    const msg = WHATSAPP_CONFIG.messages[intent] || WHATSAPP_CONFIG.messages.general;
    link.href = buildWhatsAppUrl(targetNumber, msg);
  });
}

  function initQuickOrderBuilder() {
    const CUSTOMER_PROFILE_KEY = 'di_customer_profile';
    const builder = document.getElementById('armar-pedido');
    const lastOrderBanner = document.getElementById('qo-last-order-banner');
    const recentOrdersList = document.getElementById('qo-recent-orders-list');
    const catalogList = document.getElementById('qo-catalog-list');
    const presetEventBtn = document.getElementById('qo-preset-event');
    const clearAllBtn = document.getElementById('qo-clear-all');
    const summaryBar = document.getElementById('qo-summary-bar');
    const summaryBreakdown = document.getElementById('qo-summary-breakdown');
    const totalUnitsEl = document.getElementById('qo-total-units');
    const totalPriceEl = document.getElementById('qo-total-price');
    const eventHint = document.getElementById('qo-event-hint');
    const clearProfileBtn = document.getElementById('qo-clear-profile');
    const nameInput = document.getElementById('qo-customer-name');
    const phoneInput = document.getElementById('qo-customer-phone');
    const heroMinPriceEl = document.getElementById('hero-min-price');
    const chipTamalesPriceEl = document.getElementById('chip-tamales-price');
    const chipHumitasPriceEl = document.getElementById('chip-humitas-price');
    const dateWrap = document.getElementById('qo-date-wrap');
    const datePickerInput = document.getElementById('qo-date-picker');
    const dateInput = document.getElementById('qo-date');
    const addressWrap = document.getElementById('qo-address-wrap');
    const addressLabelEl = document.getElementById('qo-address-label');
    const deliveryHintEl = document.getElementById('qo-delivery-hint');
    const zoneWrap = document.getElementById('qo-zone-wrap');
    const zoneSelect = document.getElementById('qo-delivery-zone');
    const paymentInfoEl = document.getElementById('qo-payment-info');
    const routeIndicatorEl = document.getElementById('qo-route-indicator');
    const addressInput = document.getElementById('qo-address');
    const notesInput = document.getElementById('qo-notes');
    const previewEl = document.getElementById('qo-preview');
    const formErrorEl = document.getElementById('qo-form-error');
    const submitBtn = document.getElementById('qo-submit');
    const altSubmitBtn = document.getElementById('qo-alt-submit');
    const copyBtn = document.getElementById('qo-copy');
    const confirmedCard = document.getElementById('qo-confirmed-card');
    const confirmedCodeEl = document.getElementById('qo-confirmed-code');
    const confirmedTrackEl = document.getElementById('qo-confirmed-track');
    const confirmedSummaryEl = document.getElementById('qo-confirmed-summary');
    const confirmedWaEl = document.getElementById('qo-confirmed-wa');
    const confirmedCopyLinkBtn = document.getElementById('qo-confirmed-copy-link');
    const confirmedNewBtn = document.getElementById('qo-confirmed-new');
    const mobileStickyBar = document.getElementById('mobile-sticky-bar');
    const mobileStickyKicker = document.getElementById('mobile-sticky-kicker');
    const mobileStickyValue = document.getElementById('mobile-sticky-value');
    const mobileStickyCta = document.getElementById('mobile-sticky-cta');
    const mobileStickyWa = document.getElementById('mobile-sticky-wa');
    const globalPausedBanner = document.getElementById('global-paused-banner');

    if (!builder || !catalogList || !submitBtn) return;

    const whenButtons = builder.querySelectorAll('[data-qo-when]');
    const deliveryButtons = builder.querySelectorAll('[data-qo-delivery]');
    const prefillLinks = document.querySelectorAll('[data-prefill-product]');
    const addProductButtons = document.querySelectorAll('[data-add-product]');
    const productFeedbackBadges = document.querySelectorAll('[data-product-feedback]');
    const holidayComboButtons = document.querySelectorAll('[data-holiday-combo]');
    const holidayComboPriceEls = document.querySelectorAll('[data-combo-price]');

    const HOLIDAY_COMBO_SPECS = {
      'desayuno-12': [
        { id: 'tamal-clasico', category: 'tamal', qty: 6 },
        { id: 'humita-dulce', category: 'humita', qty: 6 }
      ],
      'cena-24': [
        { id: 'tamal-clasico', category: 'tamal', qty: 12 },
        { id: 'tamal-especial', category: 'tamal', qty: 6 },
        { id: 'humita-salada', category: 'humita', qty: 6 }
      ],
      'reunion-36': [
        { id: 'tamal-clasico', category: 'tamal', qty: 18 },
        { id: 'humita-dulce', category: 'humita', qty: 10 },
        { id: 'humita-salada', category: 'humita', qty: 8 }
      ]
    };

    let activeCatalog = DEFAULT_CATALOG.slice();
    let activeDeliveryZones = [];
    let lastConfirmedTrackingUrl = '';
    let isSubmitting = false;
    let isOrdersPaused = false;
    let confirmedOrderLock = null;

    const quantities = {};
    let itemRefs = {};
    activeCatalog.forEach(function (item) {
      quantities[item.id] = 0;
    });

    const state = {
      customerName: '',
      customerPhone: '',
      when: 'Hoy',
      dateIso: '',
      dateNote: '',
      delivery: 'recojo',
      deliveryZoneId: '',
      address: '',
      notes: ''
    };

    function getSelectedZone() {
      if (state.delivery !== 'delivery' || !state.deliveryZoneId) return null;
      return activeDeliveryZones.find(function (z) { return z.id === state.deliveryZoneId; }) || null;
    }

    if (datePickerInput) {
      datePickerInput.min = toLocalIsoDate();
    }

    function refreshLastOrderBanner() {
      if (!lastOrderBanner || !recentOrdersList) return;
      const recent = readRecentOrders();
      recentOrdersList.textContent = '';

      if (recent.length === 0) {
        lastOrderBanner.hidden = true;
        return;
      }

      recent.forEach(function (entry) {
        const a = document.createElement('a');
        a.className = 'recent-order-pill';
        a.href = entry.trackingPath;
        const details = [];
        if (entry.totalUnits > 0) {
          details.push(entry.totalUnits + ' und.');
        }
        if (entry.totalCents > 0) {
          details.push(formatSoles(entry.totalCents));
        }
        a.textContent = entry.orderCode + (details.length ? ' · ' + details.join(' · ') : '') + ' →';
        recentOrdersList.appendChild(a);
      });

      lastOrderBanner.hidden = false;
    }

    function getCatalogMinPriceCents() {
      let overallMin = null;
      activeCatalog.forEach(function (item) {
        const price = Number(item.unitPriceCents);
        if (isNaN(price) || price <= 0) return;
        if (overallMin === null || price < overallMin) overallMin = price;
      });
      return overallMin;
    }

    function normalizePeruvianMobile(rawPhone) {
      const digits = String(rawPhone || '').replace(/\D/g, '');
      const local9 = (digits.length === 11 && digits.startsWith('51')) ? digits.slice(2) : digits;
      return {
        valid: /^9\d{8}$/.test(local9),
        clean9: local9
      };
    }

    function resolveHolidayCombo(comboId) {
      const spec = HOLIDAY_COMBO_SPECS[comboId];
      if (!spec || activeCatalog.length === 0) return null;

      const allocation = {};
      let totalUnits = 0;
      let totalCents = 0;

      for (let i = 0; i < spec.length; i += 1) {
        const entry = spec[i];
        const target = activeCatalog.find(function (item) { return item.id === entry.id; }) ||
          activeCatalog.find(function (item) { return item.category === entry.category; });
        if (!target) return null;
        allocation[target.id] = (allocation[target.id] || 0) + entry.qty;
        totalUnits += entry.qty;
        totalCents += entry.qty * Number(target.unitPriceCents || 0);
      }

      return {
        allocation: allocation,
        totalUnits: totalUnits,
        totalCents: totalCents
      };
    }

    function syncActionAvailability() {
      const hasTamal = activeCatalog.some(function (item) { return item.category === 'tamal'; });
      const hasHumita = activeCatalog.some(function (item) { return item.category === 'humita'; });

      addProductButtons.forEach(function (btn) {
        const category = btn.getAttribute('data-add-product') === 'humita' ? 'humita' : 'tamal';
        const hasCat = category === 'humita' ? hasHumita : hasTamal;
        const disabled = isOrdersPaused || !hasCat;
        btn.disabled = disabled;
        if (!btn.classList.contains('is-just-added')) {
          if (isOrdersPaused) btn.textContent = 'Pedidos pausados';
          else if (!hasCat) btn.textContent = 'Agotado por hoy';
          else btn.textContent = '+ Agregar al pedido';
        }
      });

      prefillLinks.forEach(function (link) {
        const chosen = link.getAttribute('data-prefill-product');
        const hasCat = chosen === 'humitas' ? hasHumita : hasTamal;
        link.classList.toggle('is-disabled', isOrdersPaused || !hasCat);
        link.setAttribute('aria-disabled', (isOrdersPaused || !hasCat) ? 'true' : 'false');
      });

      holidayComboButtons.forEach(function (btn) {
        if (!btn.dataset.originalLabel) {
          btn.dataset.originalLabel = btn.textContent.trim();
        }
        const comboId = btn.getAttribute('data-holiday-combo');
        const resolved = resolveHolidayCombo(comboId);
        const disabled = isOrdersPaused || !resolved;
        btn.disabled = disabled;
        if (!btn.classList.contains('is-loaded')) {
          if (isOrdersPaused) btn.textContent = 'Pedidos pausados';
          else if (!resolved) btn.textContent = 'No disponible';
          else btn.textContent = btn.dataset.originalLabel;
        }
      });

      if (presetEventBtn) {
        presetEventBtn.disabled = isOrdersPaused || activeCatalog.length === 0;
      }
    }

    function syncHolidayComboPrices() {
      holidayComboPriceEls.forEach(function (el) {
        const comboId = el.getAttribute('data-combo-price');
        const resolved = resolveHolidayCombo(comboId);
        el.textContent = (resolved && resolved.totalCents > 0)
          ? formatSoles(resolved.totalCents)
          : 'No disponible';
      });
      syncActionAvailability();
    }

    function syncMinPriceBadges() {
      let overallMin = null;
      let tamalMin = null;
      let humitaMin = null;

      (activeCatalog || []).forEach(function (item) {
        const price = Number(item.unitPriceCents);
        if (isNaN(price) || price <= 0) return;
        if (overallMin === null || price < overallMin) overallMin = price;
        if (item.category === 'tamal' && (tamalMin === null || price < tamalMin)) tamalMin = price;
        if (item.category === 'humita' && (humitaMin === null || price < humitaMin)) humitaMin = price;
      });

      if (heroMinPriceEl) {
        heroMinPriceEl.textContent = overallMin !== null ? formatSoles(overallMin) : 'Consultar';
      }
      if (chipTamalesPriceEl) {
        chipTamalesPriceEl.textContent = tamalMin !== null ? 'Desde ' + formatSoles(tamalMin) : 'No disponible';
      }
      if (chipHumitasPriceEl) {
        chipHumitasPriceEl.textContent = humitaMin !== null ? 'Desde ' + formatSoles(humitaMin) : 'No disponible';
      }
      syncHolidayComboPrices();
    }

    function loadCustomerProfile() {
      try {
        const raw = window.localStorage.getItem(CUSTOMER_PROFILE_KEY);
        if (!raw) return;
        const profile = JSON.parse(raw);
        if (!profile || typeof profile !== 'object') return;

        let hasAny = false;
        if (typeof profile.name === 'string' && profile.name.trim()) {
          state.customerName = profile.name;
          if (nameInput) nameInput.value = profile.name;
          hasAny = true;
        }
        if (typeof profile.phone === 'string' && profile.phone.trim()) {
          state.customerPhone = profile.phone;
          if (phoneInput) phoneInput.value = profile.phone;
          hasAny = true;
        }
        if (profile.delivery === 'delivery' || profile.delivery === 'recojo' || profile.delivery === 'punto') {
          state.delivery = profile.delivery;
        }
        if (typeof profile.address === 'string' && profile.address.trim()) {
          state.address = profile.address;
          if (addressInput) addressInput.value = profile.address;
        }
        if (clearProfileBtn) clearProfileBtn.hidden = !hasAny;
      } catch {
        // Ignorar errores de almacenamiento privado.
      }
    }

    function saveCustomerProfile() {
      try {
        window.localStorage.setItem(CUSTOMER_PROFILE_KEY, JSON.stringify({
          name: state.customerName.trim(),
          phone: state.customerPhone.trim(),
          delivery: state.delivery,
          address: (state.delivery === 'delivery' || state.delivery === 'punto') ? state.address.trim() : ''
        }));
        if (clearProfileBtn) clearProfileBtn.hidden = false;
      } catch {
        // Ignorar errores de almacenamiento privado.
      }
    }

    function clearCustomerProfile() {
      try {
        window.localStorage.removeItem(CUSTOMER_PROFILE_KEY);
      } catch {
        // Ignorar errores de almacenamiento privado.
      }
      state.customerName = '';
      state.customerPhone = '';
      state.address = '';
      state.delivery = 'recojo';
      if (nameInput) nameInput.value = '';
      if (phoneInput) phoneInput.value = '';
      if (addressInput) addressInput.value = '';
      if (clearProfileBtn) clearProfileBtn.hidden = true;
      clearFormError();
      renderQuickOrder(null);
    }

    function showFormError(message) {
      if (!formErrorEl) return;
      formErrorEl.textContent = message;
      formErrorEl.hidden = false;
    }

    function clearFormError() {
      if (!formErrorEl) return;
      formErrorEl.textContent = '';
      formErrorEl.hidden = true;
    }

    function syncButtonGroup(buttons, attrName, activeValue) {
      buttons.forEach(function (btn) {
        const isSelected = btn.getAttribute(attrName) === activeValue;
        btn.classList.toggle('is-active', isSelected);
        btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      });
    }

    function clampQty(value) {
      const parsed = parseInt(value, 10);
      if (isNaN(parsed) || parsed < 0) return 0;
      if (parsed > 500) return 500;
      return parsed;
    }

    function getTotals() {
      const selectedItems = [];
      let totalUnits = 0;
      let subtotalCents = 0;

      activeCatalog.forEach(function (item) {
        const qty = quantities[item.id] || 0;
        if (qty > 0) {
          const lineCents = qty * item.unitPriceCents;
          selectedItems.push({
            item: item,
            qty: qty,
            lineCents: lineCents
          });
          totalUnits += qty;
          subtotalCents += lineCents;
        }
      });

      return {
        selectedItems: selectedItems,
        totalUnits: totalUnits,
        subtotalCents: subtotalCents
      };
    }

    function getScheduledText() {
      const cleanDateIso = state.dateIso.trim();
      const cleanNote = state.dateNote.trim();
      if (state.when === 'Otra fecha') {
        if (cleanDateIso && cleanNote) return cleanDateIso + ' · ' + cleanNote;
        if (cleanDateIso) return cleanDateIso;
        return cleanNote || 'Otra fecha (por confirmar)';
      }
      if (cleanDateIso && cleanNote) return cleanDateIso + ' · ' + cleanNote;
      if (cleanDateIso) return cleanDateIso;
      return cleanNote ? state.when + ' (' + cleanNote + ')' : state.when;
    }

    function buildQuickOrderMessage(totals, extra) {
      const lines = [];
      const cleanName = state.customerName.trim();
      const phoneCheck = normalizePeruvianMobile(state.customerPhone);
      const cleanPhone = phoneCheck.valid ? phoneCheck.clean9 : state.customerPhone.trim();
      const cleanAddress = state.address.trim();
      const cleanNotes = state.notes.trim();
      const selectedZone = getSelectedZone();
      const zoneFeeCents = selectedZone ? Number(selectedZone.feeCents || 0) : 0;
      const grandTotalCents = totals.subtotalCents + zoneFeeCents;

      if (totals.totalUnits === 0) {
        lines.push('Hola Doña Irma, quisiera consultar disponibilidad de tamales y humitas.');
      } else {
        const isEvent = state.when === 'Otra fecha' || totals.totalUnits >= 20;
        if (extra && extra.orderCode) {
          lines.push(
            isEvent
              ? 'Hola Doña Irma, registré mi encargo para reunión/evento (' + extra.orderCode + '):'
              : 'Hola Doña Irma, registré mi pedido (' + extra.orderCode + '):'
          );
        } else {
          lines.push(
            isEvent
              ? 'Hola Doña Irma, quisiera coordinar un encargo para reunión o evento:'
              : 'Hola Doña Irma, quisiera hacer el siguiente pedido:'
          );
        }

        totals.selectedItems.forEach(function (entry) {
          lines.push(
            '- ' + entry.qty + 'x ' + entry.item.name + ' (' + formatSoles(entry.lineCents) + ')'
          );
        });

        const unitWord = totals.totalUnits === 1 ? 'unidad' : 'unidades';
        if (state.delivery === 'delivery' && selectedZone) {
          if (zoneFeeCents > 0) {
            lines.push('Subtotal productos (' + totals.totalUnits + ' ' + unitWord + '): ' + formatSoles(totals.subtotalCents));
            lines.push('Delivery (' + selectedZone.label + '): ' + formatSoles(zoneFeeCents));
            lines.push('Total: ' + formatSoles(grandTotalCents));
          } else {
            lines.push(
              'Subtotal productos (' + totals.totalUnits + ' ' + unitWord + '): ' +
              formatSoles(totals.subtotalCents) + ' (+ delivery: ' + selectedZone.label + ')'
            );
          }
        } else if (state.delivery === 'punto') {
          lines.push(
            'Total: ' + totals.totalUnits + ' ' + unitWord + ' · Subtotal aprox.: ' + formatSoles(totals.subtotalCents) + ' (Otro punto a coordinar)'
          );
        } else {
          lines.push(
            'Total: ' + totals.totalUnits + ' ' + unitWord + ' · Subtotal aprox.: ' + formatSoles(totals.subtotalCents)
          );
        }
      }

      if (cleanName || cleanPhone) {
        const clientParts = [];
        if (cleanName) clientParts.push(cleanName);
        if (cleanPhone) clientParts.push('Cel: ' + cleanPhone);
        lines.push('Cliente: ' + clientParts.join(' · '));
      }

      lines.push('Para: ' + getScheduledText());

      if (state.delivery === 'delivery') {
        const zoneSuffix = selectedZone ? selectedZone.label : '';
        if (cleanAddress && zoneSuffix) {
          lines.push('Modalidad: Delivery — ' + zoneSuffix + ' (' + cleanAddress + ')');
        } else if (cleanAddress) {
          lines.push('Modalidad: Delivery en Cajamarca (' + cleanAddress + ')');
        } else if (zoneSuffix) {
          lines.push('Modalidad: Delivery — ' + zoneSuffix);
        } else {
          lines.push('Modalidad: Delivery en Cajamarca (consultar costo de envío)');
        }
      } else if (state.delivery === 'punto') {
        lines.push(
          cleanAddress
            ? 'Modalidad: Otro punto (a coordinar con Doña Irma) — Ref.: ' + cleanAddress
            : 'Modalidad: Otro punto (a coordinar con Doña Irma)'
        );
      } else {
        lines.push('Modalidad: Recojo en punto de venta (frente a MegaPlaza)');
      }

      if (cleanNotes) {
        lines.push('Nota: ' + cleanNotes);
      }

      if (extra && extra.trackingUrl) {
        lines.push('Seguimiento: ' + extra.trackingUrl);
      }

      return lines.join('\n');
    }

    function setItemQuantity(itemId, nextQty, skipInputSync) {
      if (confirmedOrderLock) {
        confirmedOrderLock = null;
        if (confirmedCard) confirmedCard.hidden = true;
      }
      quantities[itemId] = clampQty(nextQty);
      clearFormError();
      renderQuickOrder(skipInputSync ? itemId : null);
    }

    function renderCatalogCards() {
      catalogList.textContent = '';
      itemRefs = {};

      if (activeCatalog.length === 0) {
        const emptyMsg = document.createElement('p');
        emptyMsg.className = 'qo-catalog-empty';
        emptyMsg.textContent = 'Por ahora no hay presentaciones activas. Consúltanos directo por WhatsApp.';
        catalogList.appendChild(emptyMsg);
        return;
      }

      activeCatalog.forEach(function (item) {
        if (quantities[item.id] === undefined) {
          quantities[item.id] = 0;
        }

        const card = document.createElement('div');
        card.className = 'qo-item-card';
        card.setAttribute('data-item-id', item.id);

        const top = document.createElement('div');
        top.className = 'qo-item-top';

        const categoryBadge = document.createElement('span');
        categoryBadge.className = 'qo-item-category';
        categoryBadge.textContent = item.categoryLabel || (item.category === 'humita' ? 'Humitas' : 'Tamales');

        const priceTag = document.createElement('span');
        priceTag.className = 'qo-item-price';
        priceTag.textContent = formatSoles(item.unitPriceCents) + ' c/u';

        top.appendChild(categoryBadge);
        top.appendChild(priceTag);

        const title = document.createElement('h4');
        title.className = 'qo-item-title';
        title.textContent = item.name;

        const desc = document.createElement('p');
        desc.className = 'qo-item-desc';
        desc.textContent = item.description || '';

        const controls = document.createElement('div');
        controls.className = 'qo-item-controls';

        const stepper = document.createElement('div');
        stepper.className = 'qo-stepper-lg';

        const minusBtn = document.createElement('button');
        minusBtn.type = 'button';
        minusBtn.className = 'qo-stepper-btn';
        minusBtn.textContent = '−';
        minusBtn.setAttribute('aria-label', 'Quitar una unidad de ' + item.name);

        const qtyInput = document.createElement('input');
        qtyInput.type = 'number';
        qtyInput.className = 'qo-qty-input';
        qtyInput.min = '0';
        qtyInput.max = '500';
        qtyInput.value = String(quantities[item.id] || 0);
        qtyInput.setAttribute('aria-label', 'Cantidad de ' + item.name);

        const plusBtn = document.createElement('button');
        plusBtn.type = 'button';
        plusBtn.className = 'qo-stepper-btn qo-stepper-plus';
        plusBtn.textContent = '+';
        plusBtn.setAttribute('aria-label', 'Agregar una unidad de ' + item.name);

        stepper.appendChild(minusBtn);
        stepper.appendChild(qtyInput);
        stepper.appendChild(plusBtn);

        const quickGroup = document.createElement('div');
        quickGroup.className = 'qo-quick-add-group';

        [5, 10].forEach(function (step) {
          const addBtn = document.createElement('button');
          addBtn.type = 'button';
          addBtn.className = 'qo-quick-add';
          addBtn.textContent = '+' + step;
          addBtn.setAttribute('aria-label', 'Sumar ' + step + ' unidades de ' + item.name);
          addBtn.addEventListener('click', function () {
            setItemQuantity(item.id, (quantities[item.id] || 0) + step, false);
          });
          quickGroup.appendChild(addBtn);
        });

        const subtotalEl = document.createElement('span');
        subtotalEl.className = 'qo-item-subtotal';
        subtotalEl.textContent = '0 und.';

        controls.appendChild(stepper);
        controls.appendChild(quickGroup);
        controls.appendChild(subtotalEl);

        card.appendChild(top);
        card.appendChild(title);
        card.appendChild(desc);
        card.appendChild(controls);

        minusBtn.addEventListener('click', function () {
          setItemQuantity(item.id, (quantities[item.id] || 0) - 1, false);
        });

        plusBtn.addEventListener('click', function () {
          setItemQuantity(item.id, (quantities[item.id] || 0) + 1, false);
        });

        qtyInput.addEventListener('input', function () {
          const raw = qtyInput.value.trim();
          const nextVal = raw === '' ? 0 : clampQty(raw);
          setItemQuantity(item.id, nextVal, true);
        });

        qtyInput.addEventListener('change', function () {
          setItemQuantity(item.id, qtyInput.value, false);
        });

        itemRefs[item.id] = {
          cardEl: card,
          inputEl: qtyInput,
          subtotalEl: subtotalEl,
          minusBtn: minusBtn
        };

        catalogList.appendChild(card);
      });
    }

    function renderQuickOrder(skipInputId) {
      const totals = getTotals();

      activeCatalog.forEach(function (item) {
        const refs = itemRefs[item.id];
        if (!refs) return;

        const qty = quantities[item.id] || 0;
        const lineCents = qty * item.unitPriceCents;

        refs.cardEl.classList.toggle('is-selected', qty > 0);
        refs.minusBtn.disabled = qty <= 0;
        refs.subtotalEl.textContent = qty > 0 ? formatSoles(lineCents) : '0 und.';

        if (!(skipInputId === item.id && document.activeElement === refs.inputEl)) {
          refs.inputEl.value = String(qty);
        }
      });

      const selectedZone = getSelectedZone();
      const zoneFeeCents = selectedZone ? Number(selectedZone.feeCents || 0) : 0;
      const grandTotalCents = totals.subtotalCents + zoneFeeCents;

      if (totalUnitsEl) totalUnitsEl.textContent = String(totals.totalUnits);
      if (totalPriceEl) {
        totalPriceEl.textContent = zoneFeeCents > 0
          ? formatSoles(grandTotalCents) + ' (inc. delivery)'
          : formatSoles(totals.subtotalCents);
      }
      if (summaryBar) summaryBar.classList.toggle('has-items', totals.totalUnits > 0);

      if (summaryBreakdown) {
        if (totals.selectedItems.length === 0) {
          summaryBreakdown.textContent = 'Aún no agregaste unidades. Usa los botones + arriba.';
        } else {
          const itemsLabel = totals.selectedItems.map(function (entry) {
            return entry.qty + ' ' + entry.item.name;
          }).join(' · ');
          if (state.delivery === 'punto') {
            const refTxt = state.address.trim();
            summaryBreakdown.textContent = itemsLabel + (refTxt
              ? ' · Otro punto (' + refTxt + ')'
              : ' · Otro punto (a coordinar)');
          } else {
            summaryBreakdown.textContent = itemsLabel;
          }
        }
      }

      syncButtonGroup(whenButtons, 'data-qo-when', state.when);
      syncButtonGroup(deliveryButtons, 'data-qo-delivery', state.delivery);

      const isScheduledOrGroup = totals.totalUnits >= 20 || (totals.totalUnits > 0 && state.when === 'Otra fecha');
      if (eventHint) eventHint.hidden = !isScheduledOrGroup;
      if (dateWrap) dateWrap.hidden = state.when !== 'Otra fecha';
      if (addressWrap) addressWrap.hidden = state.delivery === 'recojo';
      if (zoneWrap) zoneWrap.hidden = state.delivery !== 'delivery' || activeDeliveryZones.length === 0;
      if (addressLabelEl && addressInput) {
        if (state.delivery === 'punto') {
          addressLabelEl.textContent = 'Punto de encuentro o referencia (opcional)';
          addressInput.placeholder = 'Ej. Plaza de Armas, Óvalo... (opcional — se coordina con Doña Irma)';
        } else {
          addressLabelEl.textContent = 'Dirección o referencia *';
          addressInput.placeholder = 'Ej. Jr. El Comercio 420 / Baños del Inca';
        }
      }
      if (deliveryHintEl) {
        if (state.delivery === 'recojo') {
          deliveryHintEl.textContent = 'Recojo frente a MegaPlaza (Av. Hoyos Rubio con Jr. San Roque).';
        } else if (state.delivery === 'delivery') {
          deliveryHintEl.textContent = 'Envío a domicilio en Cajamarca según zona o dirección.';
        } else {
          deliveryHintEl.textContent = 'Otro punto (a coordinar con Doña Irma por WhatsApp, sin costo fijo previo).';
        }
      }

      if (!isSubmitting) {
        if (isOrdersPaused) {
          submitBtn.disabled = true;
          submitBtn.textContent = 'Pedidos web pausados por hoy';
        } else if (confirmedOrderLock) {
          submitBtn.disabled = true;
          submitBtn.textContent = 'Pedido ' + confirmedOrderLock.orderCode + ' registrado ✓';
        } else {
          submitBtn.disabled = false;
          submitBtn.textContent = totals.totalUnits === 0
            ? 'Consultar por WhatsApp ↗'
            : 'Confirmar pedido y abrir WhatsApp ↗';
        }
      }

      const message = confirmedOrderLock
        ? confirmedOrderLock.finalMessage
        : buildQuickOrderMessage(totals);
      if (previewEl) previewEl.textContent = message;

      if (altSubmitBtn) {
        altSubmitBtn.href = buildWhatsAppUrl(WHATSAPP_CONFIG.alternativoPhone, message);
      }

      syncProductFeedbackBadges();
      syncMobileStickyBar(totals, grandTotalCents, zoneFeeCents, message);
    }

    function getCategoryUnits(category) {
      let units = 0;
      activeCatalog.forEach(function (item) {
        if (item.category === category) {
          units += quantities[item.id] || 0;
        }
      });
      return units;
    }

    function syncProductFeedbackBadges() {
      productFeedbackBadges.forEach(function (badge) {
        const category = badge.getAttribute('data-product-feedback');
        const units = getCategoryUnits(category);
        if (units > 0) {
          badge.textContent = '✓ ' + units + ' en pedido · Ver ↓';
          badge.hidden = false;
        } else {
          badge.textContent = '';
          badge.hidden = true;
        }
      });
    }

    function isCustomerFormReady() {
      const cleanName = state.customerName.trim();
      const phoneCheck = normalizePeruvianMobile(state.customerPhone);
      const cleanAddress = state.address.trim();
      if (cleanName.length < 2) return false;
      if (!phoneCheck.valid) return false;
      if (state.delivery === 'delivery' && cleanAddress.length < 3) return false;
      return true;
    }

    function syncMobileStickyBar(totals, grandTotalCents, zoneFeeCents, message) {
      if (!mobileStickyBar) return;

      if (confirmedOrderLock) {
        mobileStickyBar.classList.add('has-items');
        if (mobileStickyKicker) {
          mobileStickyKicker.textContent = confirmedOrderLock.orderCode + ' registrado';
        }
        if (mobileStickyValue) {
          mobileStickyValue.textContent = formatSoles(confirmedOrderLock.grandTotalCents);
        }
        if (mobileStickyWa) {
          mobileStickyWa.href = confirmedOrderLock.waUrl;
        }
        if (mobileStickyCta && !isSubmitting) {
          mobileStickyCta.disabled = false;
          mobileStickyCta.textContent = 'Ver mi pedido ✓';
        }
        return;
      }

      const hasItems = totals.totalUnits > 0;
      mobileStickyBar.classList.toggle('has-items', hasItems);

      if (mobileStickyKicker) {
        mobileStickyKicker.textContent = hasItems
          ? totals.totalUnits + (totals.totalUnits === 1 ? ' unidad' : ' unidades')
          : 'Tu pedido';
      }

      if (mobileStickyValue) {
        if (hasItems) {
          if (zoneFeeCents > 0) {
            mobileStickyValue.textContent = formatSoles(grandTotalCents) + ' inc. envío';
          } else if (state.delivery === 'punto') {
            mobileStickyValue.textContent = formatSoles(totals.subtotalCents) + ' · Otro punto';
          } else {
            mobileStickyValue.textContent = formatSoles(totals.subtotalCents);
          }
        } else {
          const minCents = getCatalogMinPriceCents();
          mobileStickyValue.textContent = minCents !== null
            ? 'Desde ' + formatSoles(minCents)
            : 'Ver catálogo';
        }
      }

      if (mobileStickyWa) {
        const waMsg = hasItems ? message : WHATSAPP_CONFIG.messages.general;
        mobileStickyWa.href = buildWhatsAppUrl(WHATSAPP_CONFIG.principalPhone, waMsg);
      }

      if (mobileStickyCta && !isSubmitting) {
        if (isOrdersPaused) {
          mobileStickyCta.disabled = true;
          mobileStickyCta.textContent = 'Pedidos pausados';
        } else {
          mobileStickyCta.disabled = false;
          if (!hasItems) {
            mobileStickyCta.textContent = 'Armar pedido';
          } else if (isCustomerFormReady()) {
            mobileStickyCta.textContent = 'Confirmar pedido ↗';
          } else {
            mobileStickyCta.textContent = 'Completar pedido';
          }
        }
      }
    }

    function resetBuilderForNewOrder() {
      confirmedOrderLock = null;
      activeCatalog.forEach(function (item) {
        quantities[item.id] = 0;
      });
      state.when = 'Hoy';
      state.dateIso = '';
      state.dateNote = '';
      state.delivery = 'recojo';
      state.address = '';
      state.notes = '';
      if (datePickerInput) datePickerInput.value = '';
      if (dateInput) dateInput.value = '';
      if (addressInput) addressInput.value = '';
      if (notesInput) notesInput.value = '';
      if (confirmedCard) confirmedCard.hidden = true;
      clearFormError();
      renderQuickOrder(null);
    }

    async function handleOrderSubmit() {
      if (isSubmitting || isOrdersPaused || confirmedOrderLock) return;
      clearFormError();

      const totals = getTotals();
      if (totals.totalUnits === 0) {
        const inquiryMsg = buildQuickOrderMessage(totals);
        window.open(buildWhatsAppUrl(WHATSAPP_CONFIG.principalPhone, inquiryMsg), '_blank', 'noopener,noreferrer');
        return;
      }

      const cleanName = state.customerName.trim();
      const phoneCheck = normalizePeruvianMobile(state.customerPhone);
      const cleanAddress = state.address.trim();

      if (cleanName.length < 2) {
        showFormError('Ingresa tu nombre para registrar tu pedido.');
        if (nameInput) {
          nameInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
          nameInput.focus();
        }
        return;
      }

      if (!phoneCheck.valid) {
        showFormError('Ingresa un celular peruano válido de 9 dígitos (iniciando con 9, ej. 947 000 000).');
        if (phoneInput) {
          phoneInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
          phoneInput.focus();
        }
        return;
      }

      if (state.delivery === 'delivery' && cleanAddress.length < 3) {
        showFormError('Para delivery indica tu dirección o referencia.');
        if (addressInput) {
          addressInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
          addressInput.focus();
        }
        return;
      }

      const selectedZone = getSelectedZone();
      const zoneFeeCents = selectedZone ? Number(selectedZone.feeCents || 0) : 0;
      const grandTotalCents = totals.subtotalCents + zoneFeeCents;

      isSubmitting = true;
      submitBtn.disabled = true;
      submitBtn.textContent = 'Registrando pedido...';

      const payload = {
        customerName: cleanName,
        customerPhone: phoneCheck.clean9,
        deliveryMode: state.delivery,
        deliveryZoneId: state.delivery === 'delivery' ? state.deliveryZoneId : '',
        deliveryAddress: (state.delivery === 'delivery' || state.delivery === 'punto') ? cleanAddress : '',
        scheduledFor: getScheduledText(),
        notes: state.notes.trim(),
        items: totals.selectedItems.map(function (entry) {
          return {
            productId: entry.item.id,
            quantity: entry.qty
          };
        })
      };

      try {
        const resp = await fetch('/api/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        const data = await resp.json().catch(function () { return {}; });

        if (!resp.ok) {
          if (resp.status >= 400 && resp.status < 500 && data && data.error) {
            showFormError(data.error);
            return;
          }
          throw new Error((data && data.error) || 'server_error');
        }

        const trackingPath = data.trackingPath || ('/seguimiento?t=' + data.trackingToken);
        const trackingUrl = window.location.origin + trackingPath;
        lastConfirmedTrackingUrl = trackingUrl;

        const finalMessage = buildQuickOrderMessage(totals, {
          orderCode: data.orderCode,
          trackingUrl: trackingUrl
        });
        const waUrl = buildWhatsAppUrl(WHATSAPP_CONFIG.principalPhone, finalMessage);
        const waAltUrl = buildWhatsAppUrl(WHATSAPP_CONFIG.alternativoPhone, finalMessage);

        confirmedOrderLock = {
          orderCode: data.orderCode,
          totalUnits: totals.totalUnits,
          grandTotalCents: grandTotalCents,
          waUrl: waUrl,
          finalMessage: finalMessage
        };

        activeCatalog.forEach(function (item) {
          quantities[item.id] = 0;
        });

        saveRecentOrder({
          orderCode: data.orderCode,
          trackingPath: trackingPath,
          totalUnits: totals.totalUnits,
          totalCents: grandTotalCents
        });
        saveCustomerProfile();
        refreshLastOrderBanner();

        if (previewEl) previewEl.textContent = finalMessage;
        if (altSubmitBtn) altSubmitBtn.href = waAltUrl;
        if (confirmedCodeEl) confirmedCodeEl.textContent = data.orderCode;
        if (confirmedTrackEl) confirmedTrackEl.href = trackingPath;
        if (confirmedWaEl) confirmedWaEl.href = waUrl;
        if (confirmedSummaryEl) {
          const unitWord = totals.totalUnits === 1 ? 'unidad' : 'unidades';
          let moneyDesc = 'Subtotal aprox. ' + formatSoles(totals.subtotalCents);
          if (state.delivery === 'delivery' && selectedZone) {
            moneyDesc = zoneFeeCents > 0
              ? 'Productos ' + formatSoles(totals.subtotalCents) + ' + Delivery ' + formatSoles(zoneFeeCents) + ' · Total ' + formatSoles(grandTotalCents)
              : 'Subtotal aprox. ' + formatSoles(totals.subtotalCents) + ' (+ delivery ' + selectedZone.label + ')';
          } else if (state.delivery === 'punto') {
            moneyDesc = 'Subtotal aprox. ' + formatSoles(totals.subtotalCents) + ' · Otro punto (a coordinar' +
              (cleanAddress ? ': ' + cleanAddress : '') + ')';
          }
          confirmedSummaryEl.textContent = totals.totalUnits + ' ' + unitWord + ' · ' +
            moneyDesc + ' · Guarda tu enlace para ver el avance en tiempo real.';
        }
        if (confirmedCard) {
          confirmedCard.hidden = false;
          confirmedCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }

        window.open(waUrl, '_blank', 'noopener,noreferrer');
      } catch {
        const fallbackMessage = buildQuickOrderMessage(totals);
        showFormError('No se pudo guardar en línea en este momento; puedes enviarlo directo por WhatsApp.');
        window.open(buildWhatsAppUrl(WHATSAPP_CONFIG.principalPhone, fallbackMessage), '_blank', 'noopener,noreferrer');
      } finally {
        isSubmitting = false;
        renderQuickOrder(null);
      }
    }

    function applyTenantConfig(tenant) {
      if (!tenant || typeof tenant !== 'object') return;
      if (tenant.themePreset) {
        document.documentElement.setAttribute('data-theme', tenant.themePreset);
      }
      if (tenant.whatsappPrimary) {
        WHATSAPP_CONFIG.principalPhone = tenant.whatsappPrimary;
        if (routeIndicatorEl) {
          routeIndicatorEl.textContent = 'Canal oficial: ' + tenant.whatsappPrimary.replace(/^51/, '');
        }
      }
      if (tenant.whatsappSecondary) {
        WHATSAPP_CONFIG.alternativoPhone = tenant.whatsappSecondary;
      }
      initWhatsAppLinks();

      if (paymentInfoEl) {
        if (tenant.paymentInfo) {
          paymentInfoEl.textContent = 'Medios de pago: ' + tenant.paymentInfo;
          paymentInfoEl.hidden = false;
        } else {
          paymentInfoEl.hidden = true;
        }
      }

      activeDeliveryZones = Array.isArray(tenant.deliveryZones) ? tenant.deliveryZones : [];
      if (zoneSelect && zoneWrap) {
        zoneSelect.textContent = '';
        if (activeDeliveryZones.length > 0) {
          activeDeliveryZones.forEach(function (zone) {
            const opt = document.createElement('option');
            opt.value = zone.id;
            opt.textContent = zone.feeCents > 0
              ? zone.label + ' (+' + formatSoles(zone.feeCents) + ')'
              : zone.label + ' (tarifa por coordinar)';
            zoneSelect.appendChild(opt);
          });
          state.deliveryZoneId = activeDeliveryZones[0].id;
          zoneSelect.value = state.deliveryZoneId;
          zoneWrap.hidden = false;
        } else {
          state.deliveryZoneId = '';
          zoneWrap.hidden = true;
        }
      }
    }

    async function loadLiveCatalog() {
      try {
        const resp = await fetch('/api/catalog', { cache: 'no-store' });
        if (!resp.ok) return;
        const data = await resp.json();
        if (data && data.tenant) {
          applyTenantConfig(data.tenant);
        }
        if (data && Array.isArray(data.products)) {
          activeCatalog = data.products;
          Object.keys(quantities).forEach(function (id) {
            if (!activeCatalog.some(function (p) { return p.id === id; })) {
              delete quantities[id];
            }
          });
          syncMinPriceBadges();
          renderCatalogCards();
        }
        applyOrdersPausedState(Boolean(data?.ordersPaused));
      } catch {
        // En vista estática pura sin API se mantiene DEFAULT_CATALOG.
      }
    }

    function applyOrdersPausedState(isPaused) {
      isOrdersPaused = Boolean(isPaused);
      if (globalPausedBanner) {
        globalPausedBanner.hidden = !isOrdersPaused;
      }

      let banner = document.getElementById('qo-paused-banner');
      if (isOrdersPaused) {
        if (!banner && builder) {
          banner = document.createElement('div');
          banner.id = 'qo-paused-banner';
          banner.className = 'qo-paused-banner';
          banner.setAttribute('role', 'status');
          banner.textContent = 'Por hoy ya cerramos pedidos web. Escríbenos por WhatsApp si deseas consultar disponibilidad o agendar para mañana.';
          const header = builder.querySelector('.quick-order-header');
          if (header && header.nextSibling) {
            builder.insertBefore(banner, header.nextSibling);
          } else {
            builder.prepend(banner);
          }
        }
      } else if (banner) {
        banner.remove();
      }

      syncActionAvailability();
      renderQuickOrder(null);
    }

    if (presetEventBtn) {
      presetEventBtn.addEventListener('click', function () {
        if (isOrdersPaused) return;
        if (confirmedOrderLock) {
          confirmedOrderLock = null;
          if (confirmedCard) confirmedCard.hidden = true;
        }
        activeCatalog.forEach(function (item) {
          quantities[item.id] = 0;
        });
        const firstTamal = activeCatalog.find(function (item) { return item.category === 'tamal'; });
        const firstHumita = activeCatalog.find(function (item) { return item.category === 'humita'; });
        if (firstTamal && firstHumita) {
          quantities[firstTamal.id] = 10;
          quantities[firstHumita.id] = 10;
        } else if (activeCatalog[0]) {
          quantities[activeCatalog[0].id] = 20;
        }
        if (state.when === 'Hoy') {
          state.when = 'Otra fecha';
        }
        clearFormError();
        renderQuickOrder(null);
      });
    }

    if (clearAllBtn) {
      clearAllBtn.addEventListener('click', function () {
        activeCatalog.forEach(function (item) {
          quantities[item.id] = 0;
        });
        clearFormError();
        renderQuickOrder(null);
      });
    }

    whenButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.when = btn.getAttribute('data-qo-when') || 'Hoy';
        if (state.when !== 'Otra fecha') {
          state.dateIso = '';
          if (datePickerInput) datePickerInput.value = '';
        }
        clearFormError();
        renderQuickOrder(null);
        if (dateWrap && !dateWrap.hidden && (datePickerInput || dateInput)) {
          (datePickerInput || dateInput).focus();
        }
      });
    });

    deliveryButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.delivery = btn.getAttribute('data-qo-delivery') || 'recojo';
        clearFormError();
        renderQuickOrder(null);
        if (addressWrap && !addressWrap.hidden && addressInput) {
          addressInput.focus();
        }
      });
    });

    if (nameInput) {
      nameInput.addEventListener('input', function () {
        state.customerName = nameInput.value;
        clearFormError();
        renderQuickOrder(null);
      });
    }

    if (phoneInput) {
      phoneInput.addEventListener('input', function () {
        state.customerPhone = phoneInput.value;
        clearFormError();
        renderQuickOrder(null);
      });
    }

    if (datePickerInput) {
      datePickerInput.addEventListener('change', function () {
        state.dateIso = datePickerInput.value || '';
        renderQuickOrder(null);
      });
    }

    if (dateInput) {
      dateInput.addEventListener('input', function () {
        state.dateNote = dateInput.value;
        renderQuickOrder(null);
      });
    }

    if (addressInput) {
      addressInput.addEventListener('input', function () {
        state.address = addressInput.value;
        clearFormError();
        renderQuickOrder(null);
      });
    }

    if (zoneSelect) {
      zoneSelect.addEventListener('change', function () {
        state.deliveryZoneId = zoneSelect.value;
        renderQuickOrder(null);
      });
    }

    if (notesInput) {
      notesInput.addEventListener('input', function () {
        state.notes = notesInput.value;
        renderQuickOrder(null);
      });
    }

    addProductButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (isOrdersPaused) return;
        const category = btn.getAttribute('data-add-product') === 'humita' ? 'humita' : 'tamal';
        const targetItem = activeCatalog.find(function (item) { return item.category === category; });
        if (!targetItem) return;

        if (confirmedOrderLock) {
          confirmedOrderLock = null;
          if (confirmedCard) confirmedCard.hidden = true;
        }

        setItemQuantity(targetItem.id, (quantities[targetItem.id] || 0) + 1, false);

        btn.classList.add('is-just-added');
        btn.textContent = '✓ Agregado (+1)';
        window.clearTimeout(btn._addedTimer);
        btn._addedTimer = window.setTimeout(function () {
          btn.classList.remove('is-just-added');
          syncActionAvailability();
        }, 1100);

        const targetRefs = itemRefs[targetItem.id];
        if (targetRefs && targetRefs.cardEl) {
          targetRefs.cardEl.classList.add('is-flash');
          window.setTimeout(function () {
            targetRefs.cardEl.classList.remove('is-flash');
          }, 900);
        }
      });
    });

    holidayComboButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (isOrdersPaused) return;
        const comboId = btn.getAttribute('data-holiday-combo');
        const resolved = resolveHolidayCombo(comboId);
        if (!resolved) return;

        if (confirmedOrderLock) {
          confirmedOrderLock = null;
          if (confirmedCard) confirmedCard.hidden = true;
        }

        activeCatalog.forEach(function (item) {
          quantities[item.id] = resolved.allocation[item.id] || 0;
        });

        if (resolved.totalUnits >= 20 && state.when === 'Hoy') {
          state.when = 'Otra fecha';
        }

        clearFormError();
        renderQuickOrder(null);

        if (!btn.dataset.originalLabel) {
          btn.dataset.originalLabel = btn.textContent.trim();
        }
        btn.classList.add('is-loaded');
        btn.textContent = '✓ Cargado en tu pedido';
        window.clearTimeout(btn._comboTimer);
        btn._comboTimer = window.setTimeout(function () {
          btn.classList.remove('is-loaded');
          syncActionAvailability();
        }, 2000);

        Object.keys(resolved.allocation).forEach(function (itemId) {
          const targetRefs = itemRefs[itemId];
          if (targetRefs && targetRefs.cardEl) {
            targetRefs.cardEl.classList.add('is-flash');
            window.setTimeout(function () {
              targetRefs.cardEl.classList.remove('is-flash');
            }, 1100);
          }
        });

        builder.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    if (mobileStickyCta) {
      mobileStickyCta.addEventListener('click', function () {
        if (isOrdersPaused) return;
        if (confirmedOrderLock && confirmedCard) {
          confirmedCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
        const totals = getTotals();
        if (totals.totalUnits === 0) {
          builder.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        handleOrderSubmit();
      });
    }

    prefillLinks.forEach(function (link) {
      link.addEventListener('click', function () {
        if (isOrdersPaused) return;
        const chosen = link.getAttribute('data-prefill-product');
        const targetCategory = chosen === 'humitas' ? 'humita' : 'tamal';
        const targetItem = activeCatalog.find(function (item) { return item.category === targetCategory; });
        if (!targetItem) return;

        if (confirmedOrderLock) {
          confirmedOrderLock = null;
          if (confirmedCard) confirmedCard.hidden = true;
        }

        let categoryUnits = 0;
        activeCatalog.forEach(function (item) {
          if (item.category === targetCategory) {
            categoryUnits += quantities[item.id] || 0;
          }
        });

        if (categoryUnits === 0) {
          quantities[targetItem.id] = 2;
        }

        clearFormError();
        renderQuickOrder(null);

        const targetRefs = itemRefs[targetItem.id];
        if (targetRefs && targetRefs.cardEl) {
          targetRefs.cardEl.classList.add('is-flash');
          window.setTimeout(function () {
            targetRefs.cardEl.classList.remove('is-flash');
          }, 900);
        }
      });
    });

    submitBtn.addEventListener('click', handleOrderSubmit);

    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        const message = previewEl ? previewEl.textContent : buildQuickOrderMessage(getTotals());
        const originalText = copyBtn.textContent;
        copyToClipboard(message).then(function () {
          copyBtn.textContent = '¡Mensaje copiado!';
          window.setTimeout(function () {
            copyBtn.textContent = originalText;
          }, 2000);
        }).catch(function () {
          copyBtn.textContent = 'No se pudo copiar';
          window.setTimeout(function () {
            copyBtn.textContent = originalText;
          }, 2000);
        });
      });
    }

    if (confirmedCopyLinkBtn) {
      confirmedCopyLinkBtn.addEventListener('click', function () {
        if (!lastConfirmedTrackingUrl) return;
        const originalText = confirmedCopyLinkBtn.textContent;
        copyToClipboard(lastConfirmedTrackingUrl).then(function () {
          confirmedCopyLinkBtn.textContent = '¡Enlace copiado!';
          window.setTimeout(function () {
            confirmedCopyLinkBtn.textContent = originalText;
          }, 2000);
        });
      });
    }

    if (confirmedNewBtn) {
      confirmedNewBtn.addEventListener('click', resetBuilderForNewOrder);
    }

    if (clearProfileBtn) {
      clearProfileBtn.addEventListener('click', clearCustomerProfile);
    }

    loadCustomerProfile();
    syncMinPriceBadges();
    renderCatalogCards();
    renderQuickOrder(null);
    refreshLastOrderBanner();
    loadLiveCatalog();
  }

  /* 2b. Compartir página por WhatsApp / Copiar enlace */
  function initShareButtons() {
    const shareButtons = document.querySelectorAll('[data-share-page]');
    if (shareButtons.length === 0) return;

    shareButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const shareUrl = window.location.href.split('#')[0];
        const originalText = btn.textContent;

        if (navigator.share) {
          navigator.share({
            title: 'Doña Irma — Tamales y Humitas en Cajamarca',
            text: 'Mira las opciones de tamales y humitas de Doña Irma y arma tu pedido por WhatsApp:',
            url: shareUrl
          }).catch(function () {
            // El usuario canceló el diálogo nativo; no mostrar error.
          });
          return;
        }

        copyToClipboard(shareUrl).then(function () {
          btn.textContent = '¡Enlace copiado!';
          window.setTimeout(function () {
            btn.textContent = originalText;
          }, 2200);
        }).catch(function () {
          btn.textContent = 'Copia la barra de dirección';
          window.setTimeout(function () {
            btn.textContent = originalText;
          }, 2200);
        });
      });
    });
  }

  /* 3. Control del Header y Menú Móvil Accesible */
  function initNavigation() {
    const header = document.querySelector('.site-header');
    const menuToggle = document.getElementById('menu-toggle');
    const mobileMenu = document.getElementById('mobile-menu');

    if (header) {
      window.addEventListener('scroll', function () {
        if (window.scrollY > 12) {
          header.classList.add('is-scrolled');
        } else {
          header.classList.remove('is-scrolled');
        }
      }, { passive: true });
    }

    if (!menuToggle || !mobileMenu) return;

    function closeMenu() {
      menuToggle.setAttribute('aria-expanded', 'false');
      menuToggle.setAttribute('aria-label', 'Abrir menú de navegación');
      mobileMenu.hidden = true;
    }

    function openMenu() {
      menuToggle.setAttribute('aria-expanded', 'true');
      menuToggle.setAttribute('aria-label', 'Cerrar menú de navegación');
      mobileMenu.hidden = false;
    }

    menuToggle.addEventListener('click', function () {
      const isExpanded = menuToggle.getAttribute('aria-expanded') === 'true';
      if (isExpanded) {
        closeMenu();
      } else {
        openMenu();
      }
    });

    const mobileLinks = mobileMenu.querySelectorAll('a');
    mobileLinks.forEach(function (link) {
      link.addEventListener('click', closeMenu);
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !mobileMenu.hidden) {
        closeMenu();
        menuToggle.focus();
      }
    });

    window.addEventListener('resize', function () {
      if (window.innerWidth > 768 && !mobileMenu.hidden) {
        closeMenu();
      }
    });
  }

  /* 4. Animaciones suaves al hacer scroll (IntersectionObserver) */
  function initScrollReveal() {
    const elements = document.querySelectorAll('.reveal');
    if (!('IntersectionObserver' in window) || elements.length === 0) return;

    const observer = new IntersectionObserver(function (entries, obs) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          obs.unobserve(entry.target);
        }
      });
    }, {
      threshold: 0.12,
      rootMargin: '0px 0px -30px 0px'
    });

    elements.forEach(function (el) {
      observer.observe(el);
    });
  }

  /* 5. Año dinámico en el footer */
  function initFooterYear() {
    const yearEl = document.getElementById('current-year');
    if (yearEl) {
      yearEl.textContent = new Date().getFullYear();
    }
  }

function startApp() {
  initWhatsAppLinks();
  initQuickOrderBuilder();
  initShareButtons();
  initNavigation();
  initScrollReveal();
  initFooterYear();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', startApp);
} else {
  startApp();
}
