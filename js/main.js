/**
 * DOÑA IRMA — Interacciones y configuración de WhatsApp
 * Sin dependencias externas, ligero y accesible.
 */

(function () {
  'use strict';

  /* 1. Configuración centralizada de números y mensajes de WhatsApp */
  const WHATSAPP_CONFIG = {
    pedidosPhone: '51947478186', // 947 478 186
    eventosPhone: '51981194366', // 981 194 366
    messages: {
      general: 'Hola Doña Irma, quisiera realizar un pedido de tamales y humitas.',
      tamales: 'Hola Doña Irma, quisiera consultar disponibilidad para pedir tamales.',
      humitas: 'Hola Doña Irma, quisiera consultar disponibilidad para pedir humitas.',
      delivery: 'Hola Doña Irma, quisiera consultar las opciones de entrega o recojo para un pedido.',
      eventos: 'Hola Doña Irma, quisiera consultar una cotización de tamales y humitas para un evento o reunión.'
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
      if (intent === 'eventos') {
        link.href = buildWhatsAppUrl(WHATSAPP_CONFIG.eventosPhone, WHATSAPP_CONFIG.messages.eventos);
      } else {
        const msg = WHATSAPP_CONFIG.messages[intent] || WHATSAPP_CONFIG.messages.general;
        link.href = buildWhatsAppUrl(WHATSAPP_CONFIG.pedidosPhone, msg);
      }
    });
  }

  /* 2. Control del Header y Menú Móvil Accesible */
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

    /* Cerrar al hacer clic en cualquier enlace del menú móvil */
    const mobileLinks = mobileMenu.querySelectorAll('a');
    mobileLinks.forEach(function (link) {
      link.addEventListener('click', closeMenu);
    });

    /* Cerrar con tecla Escape */
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !mobileMenu.hidden) {
        closeMenu();
        menuToggle.focus();
      }
    });

    /* Cerrar si la pantalla pasa a modo escritorio */
    window.addEventListener('resize', function () {
      if (window.innerWidth > 768 && !mobileMenu.hidden) {
        closeMenu();
      }
    });
  }

  /* 3. Año dinámico en el footer */
  function initFooterYear() {
    const yearEl = document.getElementById('current-year');
    if (yearEl) {
      yearEl.textContent = new Date().getFullYear();
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    initWhatsAppLinks();
    initNavigation();
    initFooterYear();
  });
})();

