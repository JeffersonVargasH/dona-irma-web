-- Migración 003: base multi-tenant (tenants, categories, tenant_id en products y orders)

CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  whatsapp_primary TEXT NOT NULL DEFAULT '',
  whatsapp_secondary TEXT NOT NULL DEFAULT '',
  pickup_address TEXT NOT NULL DEFAULT '',
  pickup_maps_url TEXT NOT NULL DEFAULT '',
  schedule_note TEXT NOT NULL DEFAULT '',
  theme_preset TEXT NOT NULL DEFAULT 'campo'
    CHECK (theme_preset IN ('campo', 'cacao', 'oliva', 'marino')),
  payment_info TEXT NOT NULL DEFAULT '',
  delivery_zones JSONB NOT NULL DEFAULT '[]'::jsonb,
  orders_paused BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO tenants (
  id, slug, name, tagline, city,
  whatsapp_primary, whatsapp_secondary,
  pickup_address, pickup_maps_url, schedule_note,
  theme_preset, payment_info, delivery_zones, orders_paused
)
VALUES (
  'dona-irma',
  'dona-irma',
  'Doña Irma',
  'Tamales y humitas en Cajamarca',
  'Cajamarca, Perú',
  '51947478186',
  '51981194366',
  'Av. Hoyos Rubio con Jr. San Roque, frente a MegaPlaza',
  'https://www.google.com/maps/search/?api=1&query=Av.+Hoyos+Rubio+Jr.+San+Roque+MegaPlaza+Cajamarca+Peru',
  'Pedidos para hoy y encargos para reuniones o eventos.',
  'campo',
  'Aceptamos Yape, Plin y efectivo contra entrega.',
  '[{"id":"coordinar","label":"A coordinar por WhatsApp","feeCents":0},{"id":"centro","label":"Cajamarca Centro","feeCents":500},{"id":"banos-inca","label":"Baños del Inca","feeCents":800}]'::jsonb,
  COALESCE((SELECT orders_paused FROM store_settings WHERE id = 'default' LIMIT 1), FALSE)
)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS categories (
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  label TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, id)
);

INSERT INTO categories (tenant_id, id, label, sort_order)
VALUES
  ('dona-irma', 'tamal', 'Tamales', 1),
  ('dona-irma', 'humita', 'Humitas', 2)
ON CONFLICT (tenant_id, id) DO NOTHING;

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS tenant_id TEXT NOT NULL DEFAULT 'dona-irma' REFERENCES tenants(id) ON DELETE CASCADE;

ALTER TABLE products
  DROP CONSTRAINT IF EXISTS products_category_check;

CREATE INDEX IF NOT EXISTS idx_products_tenant_sort ON products (tenant_id, sort_order ASC, name ASC);

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS tenant_id TEXT NOT NULL DEFAULT 'dona-irma' REFERENCES tenants(id) ON DELETE CASCADE;

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS delivery_zone_label TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_orders_tenant_status_created ON orders (tenant_id, status, created_at DESC);
