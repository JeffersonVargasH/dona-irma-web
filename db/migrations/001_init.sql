-- Migración inicial: catálogo de productos, pedidos y detalle de ítems (Doña Irma)

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('tamal', 'humita')),
  category_label TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  available BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE SEQUENCE IF NOT EXISTS order_code_seq START 1001;

CREATE TABLE IF NOT EXISTS orders (
  id BIGSERIAL PRIMARY KEY,
  order_code TEXT NOT NULL UNIQUE,
  tracking_token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'nuevo' CHECK (status IN ('nuevo', 'preparando', 'listo', 'entregado', 'cancelado')),
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  phone_last4 TEXT NOT NULL,
  delivery_mode TEXT NOT NULL CHECK (delivery_mode IN ('recojo', 'delivery')),
  delivery_address TEXT NOT NULL DEFAULT '',
  scheduled_for TEXT NOT NULL DEFAULT 'Hoy',
  notes TEXT NOT NULL DEFAULT '',
  subtotal_cents INTEGER NOT NULL CHECK (subtotal_cents >= 0),
  delivery_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (delivery_fee_cents >= 0),
  total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
  total_units INTEGER NOT NULL CHECK (total_units > 0),
  source TEXT NOT NULL DEFAULT 'web' CHECK (source IN ('web', 'manual')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
  product_name_snapshot TEXT NOT NULL,
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  line_total_cents INTEGER NOT NULL CHECK (line_total_cents >= 0)
);

CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_code_last4 ON orders (order_code, phone_last4);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items (order_id);

-- Presentaciones iniciales (editables desde /admin)
INSERT INTO products (id, category, category_label, name, description, unit_price_cents, available, sort_order)
VALUES
  ('tamal-clasico', 'tamal', 'Tamales', 'Tamal clásico', 'Presentación tradicional (precio ref.)', 250, TRUE, 1),
  ('tamal-especial', 'tamal', 'Tamales', 'Tamal especial / grande', 'Mayor tamaño y relleno (precio ref.)', 400, TRUE, 2),
  ('humita-dulce', 'humita', 'Humitas', 'Humita dulce', 'Suave y tradicional para compartir (precio ref.)', 150, TRUE, 3),
  ('humita-salada', 'humita', 'Humitas', 'Humita salada / con queso', 'Receta clásica cajamarquina (precio ref.)', 200, TRUE, 4)
ON CONFLICT (id) DO NOTHING;
