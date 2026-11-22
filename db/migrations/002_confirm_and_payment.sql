-- Migración 002: bandeja de confirmación previa, estado de pago y pausa de pedidos web

ALTER TABLE orders
  DROP CONSTRAINT IF EXISTS orders_status_check;

ALTER TABLE orders
  ADD CONSTRAINT orders_status_check
  CHECK (status IN ('por_confirmar', 'nuevo', 'preparando', 'listo', 'entregado', 'cancelado'));

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'pendiente'
  CHECK (payment_status IN ('pendiente', 'yape_plin', 'efectivo'));

CREATE TABLE IF NOT EXISTS store_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  orders_paused BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO store_settings (id, orders_paused)
VALUES ('default', FALSE)
ON CONFLICT (id) DO NOTHING;
