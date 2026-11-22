-- Rollback migración 002

DROP TABLE IF EXISTS store_settings;

ALTER TABLE orders
  DROP COLUMN IF EXISTS payment_status;

UPDATE orders
  SET status = 'nuevo'
  WHERE status = 'por_confirmar';

ALTER TABLE orders
  DROP CONSTRAINT IF EXISTS orders_status_check;

ALTER TABLE orders
  ADD CONSTRAINT orders_status_check
  CHECK (status IN ('nuevo', 'preparando', 'listo', 'entregado', 'cancelado'));
