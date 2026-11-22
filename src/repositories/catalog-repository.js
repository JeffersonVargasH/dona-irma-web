import { createDomainError } from '../domain/order-rules.js';
import { DEFAULT_TENANT_ID } from '../domain/tenant-rules.js';
import { defaultStorage } from './storage-client.js';

function mapProductRow(row) {
  return {
    id: row.id,
    tenantId: row.tenant_id || DEFAULT_TENANT_ID,
    category: row.category,
    categoryLabel: row.category_label,
    name: row.name,
    description: row.description || '',
    unitPriceCents: Number(row.unit_price_cents),
    available: Boolean(row.available),
    sortOrder: Number(row.sort_order),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at)
  };
}

export function createCatalogRepository(storage = defaultStorage) {
  return {
    async findAll({ tenantId = DEFAULT_TENANT_ID, includeUnavailable = false } = {}) {
      const sql = storage.getSqlClient();
      if (!sql) {
        const db = await storage.readLocalDb();
        return db.products
          .filter((p) => (p.tenantId || DEFAULT_TENANT_ID) === tenantId && (includeUnavailable || p.available))
          .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
      }

      const rows = includeUnavailable
        ? await sql`SELECT * FROM products WHERE tenant_id = ${tenantId} ORDER BY sort_order ASC, name ASC`
        : await sql`SELECT * FROM products WHERE tenant_id = ${tenantId} AND available = TRUE ORDER BY sort_order ASC, name ASC`;

      return rows.map(mapProductRow);
    },

    async upsert(productData, { tenantId = DEFAULT_TENANT_ID, isCreate = false } = {}) {
      const sql = storage.getSqlClient();
      if (!sql) {
        const db = await storage.readLocalDb();
        const now = new Date().toISOString();
        const idx = db.products.findIndex(
          (p) => p.id === productData.id && (p.tenantId || DEFAULT_TENANT_ID) === tenantId
        );

        if (idx >= 0) {
          if (isCreate) {
            throw createDomainError('Ya existe una presentación con ese identificador.', 409);
          }
          const existing = db.products[idx];
          db.products[idx] = {
            ...existing,
            tenantId,
            category: productData.category,
            categoryLabel: productData.categoryLabel,
            name: productData.name,
            description: productData.description,
            unitPriceCents: productData.unitPriceCents,
            available: productData.available,
            sortOrder: productData.sortOrder !== undefined ? productData.sortOrder : existing.sortOrder,
            updatedAt: now
          };
          await storage.writeLocalDb(db);
          return db.products[idx];
        }

        if (!isCreate) {
          throw createDomainError('Presentación no encontrada.', 404);
        }

        const tenantProducts = db.products.filter((p) => (p.tenantId || DEFAULT_TENANT_ID) === tenantId);
        const maxSort = tenantProducts.reduce((max, p) => Math.max(max, p.sortOrder || 0), 0);
        const created = {
          id: productData.id,
          tenantId,
          category: productData.category,
          categoryLabel: productData.categoryLabel,
          name: productData.name,
          description: productData.description,
          unitPriceCents: productData.unitPriceCents,
          available: productData.available,
          sortOrder: productData.sortOrder !== undefined ? productData.sortOrder : maxSort + 1,
          updatedAt: now
        };
        db.products.push(created);
        await storage.writeLocalDb(db);
        return created;
      }

      const [existing] = await sql`
        SELECT * FROM products WHERE id = ${productData.id} AND tenant_id = ${tenantId} LIMIT 1
      `;

      if (isCreate) {
        if (existing) {
          throw createDomainError('Ya existe una presentación con ese identificador.', 409);
        }
        const [maxRow] = await sql`
          SELECT COALESCE(MAX(sort_order), 0) AS max_sort FROM products WHERE tenant_id = ${tenantId}
        `;
        const sortOrder = productData.sortOrder !== undefined ? productData.sortOrder : Number(maxRow.max_sort) + 1;

        const [created] = await sql`
          INSERT INTO products (
            id, tenant_id, category, category_label, name, description, unit_price_cents, available, sort_order, updated_at
          )
          VALUES (
            ${productData.id},
            ${tenantId},
            ${productData.category},
            ${productData.categoryLabel},
            ${productData.name},
            ${productData.description},
            ${productData.unitPriceCents},
            ${productData.available},
            ${sortOrder},
            NOW()
          )
          RETURNING *
        `;
        return mapProductRow(created);
      }

      if (!existing) {
        throw createDomainError('Presentación no encontrada.', 404);
      }

      const sortOrder = productData.sortOrder !== undefined ? productData.sortOrder : Number(existing.sort_order);
      const [updated] = await sql`
        UPDATE products
        SET
          category = ${productData.category},
          category_label = ${productData.categoryLabel},
          name = ${productData.name},
          description = ${productData.description},
          unit_price_cents = ${productData.unitPriceCents},
          available = ${productData.available},
          sort_order = ${sortOrder},
          updated_at = NOW()
        WHERE id = ${productData.id} AND tenant_id = ${tenantId}
        RETURNING *
      `;
      return mapProductRow(updated);
    }
  };
}

export const catalogRepository = createCatalogRepository();
