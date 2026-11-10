/**
 * DOÑA IRMA — Interacciones, Asistente Rápido de WhatsApp y Accesibilidad
 * Sin dependencias externas, ligero y enfocado en conversión.
 */

(function () {
  'use strict';

  /* 1. Configuración centralizada de números y mensajes de WhatsApp */
  const WHATSAPP_CONFIG = {
    principalPhone: '51947478186', // 947 478 186 — Línea oficial principal (todos los pedidos)
    alternativoPhone: '51981194366', // 981 194 366 — Línea alternativa de atención / respaldo
    messages: {
      general: 'Hola Doña Irma, quisiera consultar qué tamales y humitas tienen disponibles para hoy.',
      tamales: 'Hola Doña Irma, quisiera consultar las presentaciones y precios disponibles de tamales.',
      humitas: 'Hola Doña Irma, quisiera consultar las presentaciones y precios disponibles de humitas.',
      delivery: 'Hola Doña Irma, quisiera consultar el costo de delivery en Cajamarca para un pedido.',
      recojo: 'Hola Doña Irma, quisiera confirmar el horario y disponibilidad para acercarme a recoger un pedido.',
      eventos: 'Hola Doña Irma, quisiera cotizar un encargo de tamales y humitas para una reunión o evento.'
    }
  };

  function buildWhatsAppUrl(phone, message) {
    return 'https://wa.me/' + phone + '?text=' + encodeURIComponent(message);
  }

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

  /* 2. Asistente Rápido de Pedido por WhatsApp */
  function initQuickOrderBuilder() {
    const productSelect = document.getElementById('qo-product');
    const typeSelect = document.getElementById('qo-type');
    const deliverySelect = document.getElementById('qo-delivery');
    const submitBtn = document.getElementById('qo-submit');
    const altSubmitBtn = document.getElementById('qo-alt-submit');
    const routeIndicator = document.getElementById('qo-route-indicator');

    if (!productSelect || !typeSelect || !deliverySelect || !submitBtn) return;

    function updateQuickOrderLink() {
      const product = productSelect.value;
      const orderType = typeSelect.value;
      const delivery = deliverySelect.value;

      const isEvent = orderType === 'encargo';
      let message = '';

      if (isEvent) {
        message = 'Hola Doña Irma, quisiera cotizar un encargo para evento (+40 unidades) de ' + product + '. Modalidad preferida: ' + delivery + '.';
      } else {
        message = 'Hola Doña Irma, quisiera pedir ' + product + ' (' + orderType + '). Modalidad: ' + delivery + '.';
      }

      if (routeIndicator) {
        routeIndicator.textContent = 'Canal oficial: 947 478 186';
      }

      // El botón principal siempre va a la línea oficial 947 478 186
      submitBtn.href = buildWhatsAppUrl(WHATSAPP_CONFIG.principalPhone, message);

      // Si existe el enlace alternativo, lleva el mismo mensaje a la línea secundaria 981 194 366
      if (altSubmitBtn) {
        altSubmitBtn.href = buildWhatsAppUrl(WHATSAPP_CONFIG.alternativoPhone, message);
      }
    }

    productSelect.addEventListener('change', updateQuickOrderLink);
    typeSelect.addEventListener('change', updateQuickOrderLink);
    deliverySelect.addEventListener('change', updateQuickOrderLink);

    updateQuickOrderLink();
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

  document.addEventListener('DOMContentLoaded', function () {
    initWhatsAppLinks();
    initQuickOrderBuilder();
    initNavigation();
    initScrollReveal();
    initFooterYear();
  });
})();
