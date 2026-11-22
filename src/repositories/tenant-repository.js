import { createDomainError } from '../domain/order-rules.js';
import { DEFAULT_CATEGORIES, DEFAULT_TENANT, DEFAULT_TENANT_ID } from '../domain/tenant-rules.js';
import { defaultStorage } from './storage-client.js';

function mapTenantRow(row) {
  let zones = [];
  if (Array.isArray(row.delivery_zones)) {
    zones = row.delivery_zones;
  } else if (typeof row.delivery_zones === 'string') {
    try {
      zones = JSON.parse(row.delivery_zones);
    } catch {
      zones = [];
    }
  }

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    tagline: row.tagline || '',
    city: row.city || '',
    whatsappPrimary: row.whatsapp_primary || '',
    whatsappSecondary: row.whatsapp_secondary || '',
    pickupAddress: row.pickup_address || '',
    pickupMapsUrl: row.pickup_maps_url || '',
    scheduleNote: row.schedule_note || '',
    themePreset: row.theme_preset || 'campo',
    paymentInfo: row.payment_info || '',
    deliveryZones: zones,
    ordersPaused: Boolean(row.orders_paused),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at || '')
  };
}

function mapCategoryRow(row) {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    label: row.label,
    sortOrder: Number(row.sort_order)
  };
}

export function createTenantRepository(storage = defaultStorage) {
  return {
    async findById(tenantId = DEFAULT_TENANT_ID) {
      const sql = storage.getSqlClient();
      if (!sql) {
        const db = await storage.readLocalDb();
        return db.tenants.find((t) => t.id === tenantId) || { ...DEFAULT_TENANT };
      }

      const [row] = await sql`SELECT * FROM tenants WHERE id = ${tenantId} LIMIT 1`;
      if (!row) return null;
      return mapTenantRow(row);
    },

    async listCategories(tenantId = DEFAULT_TENANT_ID) {
      const sql = storage.getSqlClient();
      if (!sql) {
        const db = await storage.readLocalDb();
        const cats = (db.categories || [])
          .filter((c) => c.tenantId === tenantId)
          .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label));
        return cats.length > 0 ? cats : DEFAULT_CATEGORIES.map((c) => ({ tenantId, ...c }));
      }

      const rows = await sql`
        SELECT * FROM categories
        WHERE tenant_id = ${tenantId}
        ORDER BY sort_order ASC, label ASC
      `;
      return rows.map(mapCategoryRow);
    },

    async updateById(tenantId = DEFAULT_TENANT_ID, patch = {}) {
      const sql = storage.getSqlClient();
      if (!sql) {
        const db = await storage.readLocalDb();
        const idx = db.tenants.findIndex((t) => t.id === tenantId);
        if (idx < 0) {
          throw createDomainError('Negocio no encontrado.', 404);
        }

        const existing = db.tenants[idx];
        const updated = {
          ...existing,
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.tagline !== undefined ? { tagline: patch.tagline } : {}),
          ...(patch.city !== undefined ? { city: patch.city } : {}),
          ...(patch.whatsappPrimary !== undefined ? { whatsappPrimary: patch.whatsappPrimary } : {}),
          ...(patch.whatsappSecondary !== undefined ? { whatsappSecondary: patch.whatsappSecondary } : {}),
          ...(patch.pickupAddress !== undefined ? { pickupAddress: patch.pickupAddress } : {}),
          ...(patch.pickupMapsUrl !== undefined ? { pickupMapsUrl: patch.pickupMapsUrl } : {}),
          ...(patch.scheduleNote !== undefined ? { scheduleNote: patch.scheduleNote } : {}),
          ...(patch.themePreset !== undefined ? { themePreset: patch.themePreset } : {}),
          ...(patch.paymentInfo !== undefined ? { paymentInfo: patch.paymentInfo } : {}),
          ...(patch.deliveryZones !== undefined ? { deliveryZones: patch.deliveryZones } : {}),
          ...(patch.ordersPaused !== undefined ? { ordersPaused: patch.ordersPaused } : {}),
          updatedAt: new Date().toISOString()
        };
        db.tenants[idx] = updated;

        if (patch.ordersPaused !== undefined) {
          db.settings = { ...(db.settings || {}), ordersPaused: patch.ordersPaused };
        }

        if (Array.isArray(patch.categories)) {
          const otherTenantsCats = (db.categories || []).filter((c) => c.tenantId !== tenantId);
          db.categories = [
            ...otherTenantsCats,
            ...patch.categories.map((c, i) => ({
              tenantId,
              id: c.id,
              label: c.label,
              sortOrder: c.sortOrder || i + 1
            }))
          ];
          const labelByCat = new Map(patch.categories.map((c) => [c.id, c.label]));
          db.products.forEach((p) => {
            if (p.tenantId === tenantId && labelByCat.has(p.category)) {
              p.categoryLabel = labelByCat.get(p.category);
            }
          });
        }

        await storage.writeLocalDb(db);
        return updated;
      }

      const [existing] = await sql`SELECT * FROM tenants WHERE id = ${tenantId} LIMIT 1`;
      if (!existing) {
        throw createDomainError('Negocio no encontrado.', 404);
      }

      const nextName = patch.name !== undefined ? patch.name : existing.name;
      const nextTagline = patch.tagline !== undefined ? patch.tagline : existing.tagline;
      const nextCity = patch.city !== undefined ? patch.city : existing.city;
      const nextWa1 = patch.whatsappPrimary !== undefined ? patch.whatsappPrimary : existing.whatsapp_primary;
      const nextWa2 = patch.whatsappSecondary !== undefined ? patch.whatsappSecondary : existing.whatsapp_secondary;
      const nextAddress = patch.pickupAddress !== undefined ? patch.pickupAddress : existing.pickup_address;
      const nextMaps = patch.pickupMapsUrl !== undefined ? patch.pickupMapsUrl : existing.pickup_maps_url;
      const nextSchedule = patch.scheduleNote !== undefined ? patch.scheduleNote : existing.schedule_note;
      const nextTheme = patch.themePreset !== undefined ? patch.themePreset : existing.theme_preset;
      const nextPayment = patch.paymentInfo !== undefined ? patch.paymentInfo : existing.payment_info;
      const nextZonesJson = JSON.stringify(
        patch.deliveryZones !== undefined ? patch.deliveryZones : existing.delivery_zones || []
      );
      const nextPaused = patch.ordersPaused !== undefined ? patch.ordersPaused : Boolean(existing.orders_paused);

      const [updated] = await sql`
        UPDATE tenants
        SET
          name = ${nextName},
          tagline = ${nextTagline},
          city = ${nextCity},
          whatsapp_primary = ${nextWa1},
          whatsapp_secondary = ${nextWa2},
          pickup_address = ${nextAddress},
          pickup_maps_url = ${nextMaps},
          schedule_note = ${nextSchedule},
          theme_preset = ${nextTheme},
          payment_info = ${nextPayment},
          delivery_zones = ${nextZonesJson}::jsonb,
          orders_paused = ${nextPaused},
          updated_at = NOW()
        WHERE id = ${tenantId}
        RETURNING *
      `;

      if (Array.isArray(patch.categories)) {
        await sql`DELETE FROM categories WHERE tenant_id = ${tenantId}`;
        for (let i = 0; i < patch.categories.length; i += 1) {
          const cat = patch.categories[i];
          await sql`
            INSERT INTO categories (tenant_id, id, label, sort_order)
            VALUES (${tenantId}, ${cat.id}, ${cat.label}, ${cat.sortOrder || i + 1})
          `;
          await sql`
            UPDATE products
            SET category_label = ${cat.label}
            WHERE tenant_id = ${tenantId} AND category = ${cat.id}
          `;
        }
      }

      return mapTenantRow(updated);
    }
  };
}

export const tenantRepository = createTenantRepository();
