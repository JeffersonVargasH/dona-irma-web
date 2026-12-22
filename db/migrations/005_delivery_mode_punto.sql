-- Migración 005: agregar modalidad 'punto' (Otro punto a coordinar con Doña Irma)

DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'orders'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%delivery_mode%'
  LOOP
    EXECUTE format('ALTER TABLE orders DROP CONSTRAINT IF EXISTS %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE orders
  ADD CONSTRAINT orders_delivery_mode_check
  CHECK (delivery_mode IN ('recojo', 'delivery', 'punto'));
