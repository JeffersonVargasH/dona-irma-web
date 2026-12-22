import { createDomainError } from '../domain/order-rules.js';
import { DEFAULT_TENANT_ID } from '../domain/tenant-rules.js';
import { defaultStorage } from './storage-client.js';

function mapOrderRow(row, items = []) {
  const totalCents = Number(row.total_cents);
  const paymentStatus = row.payment_status || 'pendiente';
  const depositCents = row.deposit_cents !== undefined && row.deposit_cents !== null
    ? Number(row.deposit_cents)
    : (paymentStatus === 'yape_plin' || paymentStatus === 'efectivo' ? totalCents : 0);

  return {
    id: Number(row.id),
    tenantId: row.tenant_id || DEFAULT_TENANT_ID,
    orderCode: row.order_code,
    trackingToken: row.tracking_token,
    status: row.status,
    paymentStatus,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    phoneLast4: row.phone_last4,
    deliveryMode: row.delivery_mode,
    deliveryZoneLabel: row.delivery_zone_label || '',
    deliveryAddress: row.delivery_address || '',
    scheduledFor: row.scheduled_for || 'Hoy',
    notes: row.notes || '',
    subtotalCents: Number(row.subtotal_cents),
    deliveryFeeCents: Number(row.delivery_fee_cents),
    totalCents,
    depositCents,
    remainingCents: Math.max(0, totalCents - depositCents),
    totalUnits: Number(row.total_units),
    source: row.source,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
    items
  };
}

function mapOrderItemRow(row) {
  return {
    id: Number(row.id),
    orderId: Number(row.order_id),
    productId: row.product_id,
    productNameSnapshot: row.product_name_snapshot,
    unitPriceCents: Number(row.unit_price_cents),
    quantity: Number(row.quantity),
    lineTotalCents: Number(row.line_total_cents)
  };
}

export function createOrderRepository(storage = defaultStorage) {
  return {
    async insertOrder(orderData, { tenantId = DEFAULT_TENANT_ID } = {}) {
      const sql = storage.getSqlClient();
      if (!sql) {
        const db = await storage.readLocalDb();
        const orderCode = `DI-${db.nextOrderSeq}`;
        const orderId = db.nextOrderId;
        const now = new Date().toISOString();

        db.nextOrderSeq += 1;
        db.nextOrderId += 1;

        const items = orderData.resolvedItems.map((entry) => {
          const itemId = db.nextItemId;
          db.nextItemId += 1;
          return { id: itemId, orderId, ...entry };
        });

        const depositCents = Number(orderData.depositCents || 0);
        const newOrder = {
          id: orderId,
          tenantId,
          orderCode,
          trackingToken: orderData.trackingToken,
          status: orderData.status || 'por_confirmar',
          paymentStatus: orderData.paymentStatus || 'pendiente',
          customerName: orderData.customerName,
          customerPhone: orderData.customerPhone,
          phoneLast4: orderData.phoneLast4,
          deliveryMode: orderData.deliveryMode,
          deliveryZoneLabel: orderData.deliveryZoneLabel || '',
          deliveryAddress: orderData.deliveryAddress,
          scheduledFor: orderData.scheduledFor,
          notes: orderData.notes,
          subtotalCents: orderData.subtotalCents,
          deliveryFeeCents: orderData.deliveryFeeCents,
          totalCents: orderData.totalCents,
          depositCents,
          remainingCents: Math.max(0, orderData.totalCents - depositCents),
          totalUnits: orderData.totalUnits,
          source: orderData.source,
          createdAt: now,
          updatedAt: now,
          items
        };

        db.orders.unshift(newOrder);
        await storage.writeLocalDb(db);
        return newOrder;
      }

      const itemsJson = JSON.stringify(
        orderData.resolvedItems.map((entry) => ({
          product_id: entry.productId,
          product_name_snapshot: entry.productNameSnapshot,
          unit_price_cents: entry.unitPriceCents,
          quantity: entry.quantity,
          line_total_cents: entry.lineTotalCents
        }))
      );

      const depositCents = Number(orderData.depositCents || 0);
      const [orderRow] = await sql`
        WITH next_seq AS (
          SELECT nextval('order_code_seq') AS seq_num
        ),
        new_order AS (
          INSERT INTO orders (
            tenant_id, order_code, tracking_token, status, payment_status,
            customer_name, customer_phone, phone_last4,
            delivery_mode, delivery_zone_label, delivery_address, scheduled_for, notes,
            subtotal_cents, delivery_fee_cents, total_cents, deposit_cents, total_units, source
          )
          SELECT
            ${tenantId},
            'DI-' || next_seq.seq_num::text,
            ${orderData.trackingToken},
            ${orderData.status || 'por_confirmar'},
            ${orderData.paymentStatus || 'pendiente'},
            ${orderData.customerName},
            ${orderData.customerPhone},
            ${orderData.phoneLast4},
            ${orderData.deliveryMode},
            ${orderData.deliveryZoneLabel || ''},
            ${orderData.deliveryAddress},
            ${orderData.scheduledFor},
            ${orderData.notes},
            ${orderData.subtotalCents},
            ${orderData.deliveryFeeCents},
            ${orderData.totalCents},
            ${depositCents},
            ${orderData.totalUnits},
            ${orderData.source}
          FROM next_seq
          RETURNING *
        ),
        ins_items AS (
          INSERT INTO order_items (
            order_id, product_id, product_name_snapshot, unit_price_cents, quantity, line_total_cents
          )
          SELECT
            new_order.id, x.product_id, x.product_name_snapshot, x.unit_price_cents, x.quantity, x.line_total_cents
          FROM new_order
          CROSS JOIN jsonb_to_recordset(${itemsJson}::jsonb) AS x(
            product_id text, product_name_snapshot text, unit_price_cents integer, quantity integer, line_total_cents integer
          )
          RETURNING *
        )
        SELECT * FROM new_order
      `;

      const itemRows = await sql`SELECT * FROM order_items WHERE order_id = ${orderRow.id} ORDER BY id ASC`;
      return mapOrderRow(orderRow, itemRows.map(mapOrderItemRow));
    },

    async findByToken(normalizedToken) {
      const sql = storage.getSqlClient();
      if (!sql) {
        const db = await storage.readLocalDb();
        return db.orders.find((o) => o.trackingToken === normalizedToken) || null;
      }

      const [orderRow] = await sql`SELECT * FROM orders WHERE tracking_token = ${normalizedToken} LIMIT 1`;
      if (!orderRow) return null;

      const itemRows = await sql`SELECT * FROM order_items WHERE order_id = ${orderRow.id} ORDER BY id ASC`;
      return mapOrderRow(orderRow, itemRows.map(mapOrderItemRow));
    },

    async findByCodeAndLast4(code, last4, { tenantId = DEFAULT_TENANT_ID } = {}) {
      const sql = storage.getSqlClient();
      if (!sql) {
        const db = await storage.readLocalDb();
        return (
          db.orders.find(
            (o) =>
              (o.tenantId || DEFAULT_TENANT_ID) === tenantId &&
              o.orderCode.toUpperCase() === code &&
              o.phoneLast4 === last4
          ) || null
        );
      }

      const [orderRow] = await sql`
        SELECT * FROM orders
        WHERE tenant_id = ${tenantId} AND order_code = ${code} AND phone_last4 = ${last4}
        LIMIT 1
      `;
      if (!orderRow) return null;

      const itemRows = await sql`SELECT * FROM order_items WHERE order_id = ${orderRow.id} ORDER BY id ASC`;
      return mapOrderRow(orderRow, itemRows.map(mapOrderItemRow));
    },

    async findAllAdmin({ tenantId = DEFAULT_TENANT_ID } = {}) {
      const sql = storage.getSqlClient();
      if (!sql) {
        const db = await storage.readLocalDb();
        return db.orders
          .filter((o) => (o.tenantId || DEFAULT_TENANT_ID) === tenantId)
          .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      }

      const orderRows = await sql`
        SELECT * FROM orders WHERE tenant_id = ${tenantId} ORDER BY created_at DESC LIMIT 200
      `;
      if (orderRows.length === 0) return [];

      const orderIds = orderRows.map((row) => Number(row.id));
      const itemRows = await sql`
        SELECT * FROM order_items WHERE order_id = ANY(${orderIds}::bigint[]) ORDER BY id ASC
      `;

      const itemsByOrder = new Map();
      for (const row of itemRows) {
        const orderId = Number(row.order_id);
        if (!itemsByOrder.has(orderId)) itemsByOrder.set(orderId, []);
        itemsByOrder.get(orderId).push(mapOrderItemRow(row));
      }

      return orderRows.map((row) => mapOrderRow(row, itemsByOrder.get(Number(row.id)) || []));
    },

    async findById(orderId, { tenantId = DEFAULT_TENANT_ID } = {}) {
      const sql = storage.getSqlClient();
      if (!sql) {
        const db = await storage.readLocalDb();
        return (
          db.orders.find((o) => o.id === orderId && (o.tenantId || DEFAULT_TENANT_ID) === tenantId) || null
        );
      }

      const [orderRow] = await sql`
        SELECT * FROM orders WHERE id = ${orderId} AND tenant_id = ${tenantId} LIMIT 1
      `;
      if (!orderRow) return null;

      const itemRows = await sql`SELECT * FROM order_items WHERE order_id = ${orderId} ORDER BY id ASC`;
      return mapOrderRow(orderRow, itemRows.map(mapOrderItemRow));
    },

    async updateById(orderId, patch, { tenantId = DEFAULT_TENANT_ID } = {}) {
      const sql = storage.getSqlClient();
      if (!sql) {
        const db = await storage.readLocalDb();
        const target = db.orders.find(
          (o) => o.id === orderId && (o.tenantId || DEFAULT_TENANT_ID) === tenantId
        );
        if (!target) {
          throw createDomainError('Pedido no encontrado.', 404);
        }

        if (patch.status !== undefined) target.status = patch.status;
        if (patch.paymentStatus !== undefined) target.paymentStatus = patch.paymentStatus;
        if (patch.deliveryMode !== undefined) target.deliveryMode = patch.deliveryMode;
        if (patch.deliveryZoneLabel !== undefined) target.deliveryZoneLabel = patch.deliveryZoneLabel;
        if (patch.deliveryAddress !== undefined) target.deliveryAddress = patch.deliveryAddress;
        if (patch.scheduledFor !== undefined) target.scheduledFor = patch.scheduledFor;
        if (patch.notes !== undefined) target.notes = patch.notes;

        if (Array.isArray(patch.resolvedItems)) {
          target.items = patch.resolvedItems.map((entry) => {
            const itemId = db.nextItemId;
            db.nextItemId += 1;
            return { id: itemId, orderId, ...entry };
          });
          target.subtotalCents = patch.subtotalCents;
          target.totalUnits = patch.totalUnits;
        }

        if (patch.deliveryFeeCents !== undefined) {
          target.deliveryFeeCents = patch.deliveryFeeCents;
        }

        target.totalCents = target.subtotalCents + (target.deliveryFeeCents || 0);
        if (patch.depositCents !== undefined) {
          target.depositCents = patch.depositCents;
        } else if (target.depositCents === undefined) {
          target.depositCents = 0;
        }
        target.remainingCents = Math.max(0, target.totalCents - (target.depositCents || 0));
        target.updatedAt = new Date().toISOString();

        await storage.writeLocalDb(db);
        return target;
      }

      const [existing] = await sql`
        SELECT * FROM orders WHERE id = ${orderId} AND tenant_id = ${tenantId} LIMIT 1
      `;
      if (!existing) {
        throw createDomainError('Pedido no encontrado.', 404);
      }

      const nextStatus = patch.status !== undefined ? patch.status : existing.status;
      const nextPaymentStatus =
        patch.paymentStatus !== undefined ? patch.paymentStatus : existing.payment_status || 'pendiente';
      const nextDeliveryMode = patch.deliveryMode !== undefined ? patch.deliveryMode : existing.delivery_mode;
      const nextZoneLabel =
        patch.deliveryZoneLabel !== undefined ? patch.deliveryZoneLabel : existing.delivery_zone_label || '';
      const nextAddress =
        patch.deliveryAddress !== undefined ? patch.deliveryAddress : existing.delivery_address || '';
      const nextScheduledFor = patch.scheduledFor !== undefined ? patch.scheduledFor : existing.scheduled_for || 'Hoy';
      const nextSubtotal =
        patch.subtotalCents !== undefined ? patch.subtotalCents : Number(existing.subtotal_cents);
      const nextTotalUnits =
        patch.totalUnits !== undefined ? patch.totalUnits : Number(existing.total_units);
      const nextFee =
        patch.deliveryFeeCents !== undefined ? patch.deliveryFeeCents : Number(existing.delivery_fee_cents);
      const nextTotal = nextSubtotal + nextFee;
      const nextDeposit =
        patch.depositCents !== undefined ? patch.depositCents : Number(existing.deposit_cents || 0);
      const nextNotes = patch.notes !== undefined ? patch.notes : existing.notes;

      let updated;
      if (Array.isArray(patch.resolvedItems)) {
        const itemsJson = JSON.stringify(
          patch.resolvedItems.map((entry) => ({
            product_id: entry.productId,
            product_name_snapshot: entry.productNameSnapshot,
            unit_price_cents: entry.unitPriceCents,
            quantity: entry.quantity,
            line_total_cents: entry.lineTotalCents
          }))
        );

        const [row] = await sql`
          WITH upd_order AS (
            UPDATE orders
            SET
              status = ${nextStatus},
              payment_status = ${nextPaymentStatus},
              delivery_mode = ${nextDeliveryMode},
              delivery_zone_label = ${nextZoneLabel},
              delivery_address = ${nextAddress},
              scheduled_for = ${nextScheduledFor},
              subtotal_cents = ${nextSubtotal},
              delivery_fee_cents = ${nextFee},
              total_cents = ${nextTotal},
              total_units = ${nextTotalUnits},
              deposit_cents = ${nextDeposit},
              notes = ${nextNotes},
              updated_at = NOW()
            WHERE id = ${orderId} AND tenant_id = ${tenantId}
            RETURNING *
          ),
          del_items AS (
            DELETE FROM order_items
            WHERE order_id = (SELECT id FROM upd_order)
          ),
          ins_items AS (
            INSERT INTO order_items (
              order_id, product_id, product_name_snapshot, unit_price_cents, quantity, line_total_cents
            )
            SELECT
              upd_order.id, x.product_id, x.product_name_snapshot, x.unit_price_cents, x.quantity, x.line_total_cents
            FROM upd_order
            CROSS JOIN jsonb_to_recordset(${itemsJson}::jsonb) AS x(
              product_id text, product_name_snapshot text, unit_price_cents integer, quantity integer, line_total_cents integer
            )
            RETURNING *
          )
          SELECT * FROM upd_order
        `;
        updated = row;
      } else {
        const [row] = await sql`
          UPDATE orders
          SET
            status = ${nextStatus},
            payment_status = ${nextPaymentStatus},
            delivery_mode = ${nextDeliveryMode},
            delivery_zone_label = ${nextZoneLabel},
            delivery_address = ${nextAddress},
            scheduled_for = ${nextScheduledFor},
            subtotal_cents = ${nextSubtotal},
            delivery_fee_cents = ${nextFee},
            total_cents = ${nextTotal},
            total_units = ${nextTotalUnits},
            deposit_cents = ${nextDeposit},
            notes = ${nextNotes},
            updated_at = NOW()
          WHERE id = ${orderId} AND tenant_id = ${tenantId}
          RETURNING *
        `;
        updated = row;
      }

      const itemRows = await sql`SELECT * FROM order_items WHERE order_id = ${orderId} ORDER BY id ASC`;
      return mapOrderRow(updated, itemRows.map(mapOrderItemRow));
    },

    async deleteStalePending({ tenantId = DEFAULT_TENANT_ID, olderThanHours = 24, id = null } = {}) {
      const sql = storage.getSqlClient();
      if (!sql) {
        const db = await storage.readLocalDb();
        const cutoffMs = Date.now() - Number(olderThanHours) * 3600 * 1000;
        const deletedCodes = [];

        db.orders = db.orders.filter((o) => {
          const sameTenant = (o.tenantId || DEFAULT_TENANT_ID) === tenantId;
          const isPendingConfirm = o.status === 'por_confirmar';
          if (!sameTenant || !isPendingConfirm) return true;

          if (id !== null && id !== undefined) {
            if (o.id === Number(id)) {
              deletedCodes.push(o.orderCode);
              return false;
            }
            return true;
          }

          const createdMs = new Date(o.createdAt).getTime();
          if (!Number.isNaN(createdMs) && createdMs <= cutoffMs) {
            deletedCodes.push(o.orderCode);
            return false;
          }
          return true;
        });

        if (deletedCodes.length > 0) {
          await storage.writeLocalDb(db);
        }
        return { deletedCount: deletedCodes.length, deletedCodes };
      }

      let rows;
      if (id !== null && id !== undefined) {
        rows = await sql`
          DELETE FROM orders
          WHERE id = ${Number(id)}
            AND tenant_id = ${tenantId}
            AND status = 'por_confirmar'
          RETURNING order_code
        `;
      } else {
        const safeHours = Math.max(1, Math.min(720, Number(olderThanHours || 24)));
        rows = await sql`
          DELETE FROM orders
          WHERE tenant_id = ${tenantId}
            AND status = 'por_confirmar'
            AND created_at <= NOW() - make_interval(hours => ${safeHours})
          RETURNING order_code
        `;
      }

      return {
        deletedCount: rows.length,
        deletedCodes: rows.map((r) => r.order_code)
      };
    }
  };
}

export const orderRepository = createOrderRepository();
