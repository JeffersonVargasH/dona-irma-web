import crypto from 'node:crypto';
import { createDomainError, resolveDeliveryZone, resolveOrderItems } from '../domain/order-rules.js';
import { DEFAULT_TENANT_ID } from '../domain/tenant-rules.js';
import { catalogRepository } from '../repositories/catalog-repository.js';
import { orderRepository } from '../repositories/order-repository.js';
import { tenantRepository } from '../repositories/tenant-repository.js';

export function createOrderService({
  orderRepo = orderRepository,
  catalogRepo = catalogRepository,
  tenantRepo = tenantRepository
} = {}) {
  return {
    async createOrder(input, { tenantId = DEFAULT_TENANT_ID, source = 'web' } = {}) {
      let tenant = null;
      if (typeof tenantRepo?.findById === 'function') {
        tenant = await tenantRepo.findById(tenantId);
      }

      if (source === 'web') {
        const pausedFromTenant = Boolean(tenant?.ordersPaused);
        let pausedFromLegacy = false;
        if (typeof catalogRepo.getStoreSettings === 'function') {
          const settings = await catalogRepo.getStoreSettings(tenantId);
          pausedFromLegacy = Boolean(settings?.ordersPaused);
        }
        if (pausedFromTenant || pausedFromLegacy) {
          throw createDomainError(
            'Por hoy ya cerramos pedidos web. Escríbenos por WhatsApp para consultar disponibilidad.',
            409
          );
        }
      }

      const allowUnavailable = source === 'manual';
      const catalog = await catalogRepo.findAll({ tenantId, includeUnavailable: true });
      const { resolved, subtotalCents, totalUnits } = resolveOrderItems(catalog, input.items, {
        allowUnavailable
      });

      let deliveryFeeCents = 0;
      let deliveryZoneLabel = '';

      if (input.deliveryMode === 'delivery') {
        if (source === 'manual' && input.deliveryFeeCents !== undefined && input.deliveryFeeCents > 0) {
          deliveryFeeCents = input.deliveryFeeCents;
        } else if (input.deliveryZoneId && tenant?.deliveryZones) {
          const resolvedZone = resolveDeliveryZone(tenant.deliveryZones, input.deliveryZoneId);
          deliveryFeeCents = resolvedZone.feeCents;
          deliveryZoneLabel = resolvedZone.label;
        }
      }

      const totalCents = subtotalCents + deliveryFeeCents;
      const trackingToken = crypto.randomBytes(16).toString('hex');
      const initialStatus = source === 'manual' ? 'nuevo' : 'por_confirmar';

      return orderRepo.insertOrder(
        {
          ...input,
          status: initialStatus,
          paymentStatus: input.paymentStatus || 'pendiente',
          resolvedItems: resolved,
          subtotalCents,
          deliveryFeeCents,
          deliveryZoneLabel,
          totalCents,
          totalUnits,
          trackingToken,
          source
        },
        { tenantId }
      );
    },

    async trackOrderByToken(token) {
      if (typeof token !== 'string' || !/^[a-f0-9]{32}$/i.test(token)) {
        return null;
      }
      return orderRepo.findByToken(token.toLowerCase());
    },

    async trackOrderByCodeAndLast4(rawCode, rawLast4, { tenantId = DEFAULT_TENANT_ID } = {}) {
      if (typeof rawCode !== 'string' || typeof rawLast4 !== 'string') return null;
      const code = rawCode.trim().toUpperCase();
      const last4 = rawLast4.replace(/\D/g, '');
      if (!/^DI-\d{1,10}$/.test(code) || !/^\d{4}$/.test(last4)) {
        return null;
      }
      return orderRepo.findByCodeAndLast4(code, last4, { tenantId });
    },

    async listOrdersAdmin({ tenantId = DEFAULT_TENANT_ID } = {}) {
      return orderRepo.findAllAdmin({ tenantId });
    },

    async updateOrderAdmin(orderId, patch, { tenantId = DEFAULT_TENANT_ID } = {}) {
      return orderRepo.updateById(orderId, patch, { tenantId });
    }
  };
}

export const orderService = createOrderService();
