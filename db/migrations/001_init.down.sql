-- Rollback de la migración inicial

DROP INDEX IF EXISTS idx_order_items_order_id;
DROP INDEX IF EXISTS idx_orders_code_last4;
DROP INDEX IF EXISTS idx_orders_status_created;

DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP SEQUENCE IF EXISTS order_code_seq;
DROP TABLE IF EXISTS products;
