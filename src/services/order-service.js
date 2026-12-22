import crypto from 'node:crypto';
import {
  EDITABLE_ORDER_STATUSES,
  createDomainError,
  reconcilePaymentAndDeposit,
  resolveDeliveryZone,
  resolveOrderItems
} from '../domain/order-rules.js';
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
      } else if (input.deliveryMode === 'punto') {
        deliveryZoneLabel = '';
        deliveryFeeCents = source === 'manual' && input.deliveryFeeCents !== undefined && input.deliveryFeeCents > 0
          ? input.deliveryFeeCents
          : 0;
      }

      const totalCents = subtotalCents + deliveryFeeCents;
      const trackingToken = crypto.randomBytes(16).toString('hex');
      const initialStatus = source === 'manual' ? 'nuevo' : 'por_confirmar';

      return orderRepo.insertOrder(
        {
          ...input,
          status: initialStatus,
          paymentStatus: input.paymentStatus || 'pendiente',
          depositCents: 0,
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
      if (typeof orderRepo.findById !== 'function') {
        const order = await orderRepo.updateById(orderId, patch, { tenantId });
        return { order, meta: { depositAdjusted: false, depositExcessCents: 0 } };
      }

      const existing = await orderRepo.findById(orderId, { tenantId });
      if (!existing) {
        throw createDomainError('Pedido no encontrado.', 404);
      }

      const isContentOrMoneyEdit =
        patch.items !== undefined ||
        patch.deliveryMode !== undefined ||
        patch.deliveryZoneId !== undefined ||
        patch.deliveryAddress !== undefined ||
        patch.deliveryFeeCents !== undefined ||
        patch.scheduledFor !== undefined ||
        patch.notes !== undefined ||
        patch.depositCents !== undefined;

      if (isContentOrMoneyEdit && !EDITABLE_ORDER_STATUSES.includes(existing.status)) {
        throw createDomainError('Solo se pueden editar pedidos activos (no entregados ni cancelados).', 400);
      }

      const nextFields = {};
      if (patch.status !== undefined) nextFields.status = patch.status;
      if (patch.scheduledFor !== undefined) nextFields.scheduledFor = patch.scheduledFor;
      if (patch.notes !== undefined) nextFields.notes = patch.notes;

      let nextSubtotalCents = Number(existing.subtotalCents || 0);
      let nextTotalUnits = Number(existing.totalUnits || 0);

      if (patch.items !== undefined) {
        const catalog = await catalogRepo.findAll({ tenantId, includeUnavailable: true });
        const mergedCatalog = catalog.slice();
        const seenIds = new Set(mergedCatalog.map((p) => p.id));

        (existing.items || []).forEach((oldItem) => {
          if (oldItem.productId && !seenIds.has(oldItem.productId)) {
            seenIds.add(oldItem.productId);
            mergedCatalog.push({
              id: oldItem.productId,
              name: oldItem.productNameSnapshot,
              unitPriceCents: Number(oldItem.unitPriceCents || 0),
              available: true
            });
          }
        });

        const resolvedResult = resolveOrderItems(mergedCatalog, patch.items, {
          allowUnavailable: true
        });
        nextFields.resolvedItems = resolvedResult.resolved;
        nextFields.subtotalCents = resolvedResult.subtotalCents;
        nextFields.totalUnits = resolvedResult.totalUnits;
        nextSubtotalCents = resolvedResult.subtotalCents;
        nextTotalUnits = resolvedResult.totalUnits;
      }

      const nextDeliveryMode = patch.deliveryMode !== undefined ? patch.deliveryMode : existing.deliveryMode;
      let nextDeliveryFeeCents = Number(existing.deliveryFeeCents || 0);
      let nextDeliveryZoneLabel = existing.deliveryZoneLabel || '';
      let nextDeliveryAddress = patch.deliveryAddress !== undefined ? patch.deliveryAddress : existing.deliveryAddress || '';

      if (nextDeliveryMode === 'recojo') {
        nextDeliveryFeeCents = 0;
        nextDeliveryZoneLabel = '';
        nextDeliveryAddress = '';
      } else if (nextDeliveryMode === 'punto') {
        nextDeliveryZoneLabel = '';
        if (patch.deliveryFeeCents !== undefined) {
          nextDeliveryFeeCents = patch.deliveryFeeCents;
        } else if (existing.deliveryMode === 'delivery') {
          nextDeliveryFeeCents = 0;
        }
      } else {
        if (patch.deliveryZoneId) {
          const tenant = typeof tenantRepo?.findById === 'function' ? await tenantRepo.findById(tenantId) : null;
          if (tenant?.deliveryZones?.length) {
            const resolvedZone = resolveDeliveryZone(tenant.deliveryZones, patch.deliveryZoneId);
            nextDeliveryZoneLabel = resolvedZone.label;
            if (patch.deliveryFeeCents === undefined) {
              nextDeliveryFeeCents = resolvedZone.feeCents;
            }
          }
        }
        if (patch.deliveryFeeCents !== undefined) {
          nextDeliveryFeeCents = patch.deliveryFeeCents;
        }
        if (isContentOrMoneyEdit && patch.deliveryMode === 'delivery' && nextDeliveryAddress.trim().length < 3) {
          throw createDomainError('Para delivery indica la dirección o referencia del cliente.', 400);
        }
      }

      nextFields.deliveryMode = nextDeliveryMode;
      nextFields.deliveryZoneLabel = nextDeliveryZoneLabel;
      nextFields.deliveryAddress = nextDeliveryAddress;
      nextFields.deliveryFeeCents = nextDeliveryFeeCents;

      const nextTotalCents = nextSubtotalCents + nextDeliveryFeeCents;
      const reconciled = reconcilePaymentAndDeposit({
        currentTotalCents: existing.totalCents,
        currentDepositCents: existing.depositCents,
        currentPaymentStatus: existing.paymentStatus,
        nextTotalCents,
        nextDepositCentsInput: patch.depositCents,
        nextPaymentStatusInput: patch.paymentStatus
      });

      nextFields.depositCents = reconciled.depositCents;
      nextFields.paymentStatus = reconciled.paymentStatus;

      const updatedOrder = await orderRepo.updateById(orderId, nextFields, { tenantId });
      return {
        order: updatedOrder,
        meta: {
          depositAdjusted: reconciled.depositAdjusted,
          depositExcessCents: reconciled.depositExcessCents
        }
      };
    },

    async cleanupStalePendingOrders({ tenantId = DEFAULT_TENANT_ID, olderThanHours = 24, id = null } = {}) {
      if (id !== null && id !== undefined) {
        const parsedId = Number(id);
        if (!Number.isInteger(parsedId) || parsedId < 1) {
          throw createDomainError('Identificador de pedido inválido.', 400);
        }
        return orderRepo.deleteStalePending({ tenantId, id: parsedId });
      }
      const hours = Number(olderThanHours);
      if (!Number.isInteger(hours) || hours < 1 || hours > 720) {
        throw createDomainError('El umbral de horas debe ser un entero entre 1 y 720.', 400);
      }
      return orderRepo.deleteStalePending({ tenantId, olderThanHours: hours });
    }
  };
}

export const orderService = createOrderService();
