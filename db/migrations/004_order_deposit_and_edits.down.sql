-- Rollback migración 004

UPDATE orders
SET payment_status = 'pendiente'
WHERE payment_status = 'parcial';

ALTER TABLE orders
  DROP CONSTRAINT IF EXISTS orders_payment_status_check;

ALTER TABLE orders
  ADD CONSTRAINT orders_payment_status_check
  CHECK (payment_status IN ('pendiente', 'yape_plin', 'efectivo'));

ALTER TABLE orders
  DROP CONSTRAINT IF EXISTS orders_deposit_check;

ALTER TABLE orders
  DROP COLUMN IF EXISTS deposit_cents;
