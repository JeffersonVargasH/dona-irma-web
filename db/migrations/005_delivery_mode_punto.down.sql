-- Rollback migración 005

UPDATE orders
SET delivery_mode = 'recojo'
WHERE delivery_mode = 'punto';

ALTER TABLE orders
  DROP CONSTRAINT IF EXISTS orders_delivery_mode_check;

ALTER TABLE orders
  ADD CONSTRAINT orders_delivery_mode_check
  CHECK (delivery_mode IN ('recojo', 'delivery'));
