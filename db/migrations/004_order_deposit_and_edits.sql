-- Migración 004: control de adelanto (deposit_cents), estado parcial y edición segura de pedidos

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS deposit_cents INTEGER NOT NULL DEFAULT 0;

-- Backfill para pedidos ya marcados como pagados antes de esta migración
UPDATE orders
SET deposit_cents = total_cents
WHERE payment_status IN ('yape_plin', 'efectivo')
  AND deposit_cents = 0;

-- Normalizar cualquier valor fuera de rango antes de aplicar el CHECK
UPDATE orders
SET deposit_cents = LEAST(GREATEST(deposit_cents, 0), total_cents)
WHERE deposit_cents < 0 OR deposit_cents > total_cents;

ALTER TABLE orders
  DROP CONSTRAINT IF EXISTS orders_deposit_check;

ALTER TABLE orders
  ADD CONSTRAINT orders_deposit_check
  CHECK (deposit_cents >= 0 AND deposit_cents <= total_cents);

-- Reemplazar cualquier CHECK previo sobre payment_status (incluyendo nombres autogenerados)
DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'orders'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%payment_status%'
  LOOP
    EXECUTE format('ALTER TABLE orders DROP CONSTRAINT IF EXISTS %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE orders
  ADD CONSTRAINT orders_payment_status_check
  CHECK (payment_status IN ('pendiente', 'parcial', 'yape_plin', 'efectivo'));
