-- Rollback migración 003

DROP INDEX IF EXISTS idx_orders_tenant_status_created;
ALTER TABLE orders DROP COLUMN IF EXISTS delivery_zone_label;
ALTER TABLE orders DROP COLUMN IF EXISTS tenant_id;

DROP INDEX IF EXISTS idx_products_tenant_sort;
ALTER TABLE products DROP COLUMN IF EXISTS tenant_id;

DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS tenants;
