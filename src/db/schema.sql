-- Telegram AutoOrder Bot & Owner Management Portal
-- PostgreSQL Schema (compatible with PostgreSQL 14+ and embedded PGlite)

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'SUPERADMIN',
  display_name TEXT NOT NULL DEFAULT 'Super Admin SUPPORTDEHAN',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS owners (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  telegram_id TEXT NOT NULL DEFAULT '',
  store_name TEXT NOT NULL DEFAULT 'AutoOrder Store',
  notes TEXT NOT NULL DEFAULT '',
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS access_keys (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL UNIQUE REFERENCES owners(id) ON DELETE CASCADE,
  key_hash TEXT NOT NULL UNIQUE,
  key_encrypted TEXT NOT NULL,
  key_masked TEXT NOT NULL,
  duration_type TEXT NOT NULL CHECK (duration_type IN ('PERBULAN', 'PERTAHUN', 'PERMANEN')),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'AKTIF' CHECK (status IN ('AKTIF', 'KEDALUWARSA', 'DINONAKTIFKAN', 'PERMANEN')),
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('OWNER', 'SUPERADMIN')),
  actor_id INTEGER NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  ip_address TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, name)
);

CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  duration_label TEXT NOT NULL,
  sort_number INTEGER NOT NULL DEFAULT 1,
  price INTEGER NOT NULL CHECK (price >= 0),
  snk_rules TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stock (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  input_method TEXT NOT NULL CHECK (input_method IN ('TXT', 'MANUAL')),
  source_filename TEXT NOT NULL DEFAULT '',
  added_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_accounts (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  stock_batch_id INTEGER REFERENCES stock(id) ON DELETE SET NULL,
  username TEXT NOT NULL,
  password_encrypted TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'reserved', 'sold')),
  order_id INTEGER,
  sold_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS qris_settings (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL UNIQUE REFERENCES owners(id) ON DELETE CASCADE,
  mode TEXT NOT NULL DEFAULT 'STATIC' CHECK (mode IN ('DYNAMIC', 'STATIC')),
  provider TEXT NOT NULL DEFAULT 'MANUAL' CHECK (provider IN ('MANUAL', 'EMVCO', 'MIDTRANS', 'XENDIT', 'TRIPAY')),
  qris_image_path TEXT NOT NULL DEFAULT '',
  qris_payload_raw TEXT NOT NULL DEFAULT '',
  owner_name TEXT NOT NULL DEFAULT '',
  payment_notes TEXT NOT NULL DEFAULT 'Silakan transfer sesuai nominal yang tertera pada invoice.',
  min_amount INTEGER NOT NULL DEFAULT 1000,
  max_amount INTEGER NOT NULL DEFAULT 10000000,
  expiry_minutes INTEGER NOT NULL DEFAULT 15,
  use_unique_code BOOLEAN NOT NULL DEFAULT FALSE,
  gateway_config_encrypted TEXT NOT NULL DEFAULT '',
  webhook_secret_encrypted TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS telegram_bots (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL UNIQUE REFERENCES owners(id) ON DELETE CASCADE,
  bot_name TEXT NOT NULL DEFAULT '',
  bot_username TEXT NOT NULL DEFAULT '',
  token_encrypted TEXT NOT NULL DEFAULT '',
  token_masked TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'OFFLINE' CHECK (status IN ('OFFLINE', 'CONNECTING', 'ONLINE', 'ERROR')),
  desired_state TEXT NOT NULL DEFAULT 'STOPPED' CHECK (desired_state IN ('RUNNING', 'STOPPED')),
  run_mode TEXT NOT NULL DEFAULT 'POLLING' CHECK (run_mode IN ('POLLING', 'WEBHOOK')),
  webhook_url TEXT NOT NULL DEFAULT '',
  webhook_secret TEXT NOT NULL DEFAULT '',
  last_error TEXT NOT NULL DEFAULT '',
  last_heartbeat_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bot_appearances (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL UNIQUE REFERENCES owners(id) ON DELETE CASCADE,
  welcome_image_path TEXT NOT NULL DEFAULT '',
  welcome_caption TEXT NOT NULL DEFAULT E'HELLO! SELAMAT DATANG DI AUTOORDER STORE.\n\nSelamat datang di toko kami!\nSilakan pilih menu di bawah untuk melihat produk yang tersedia.',
  btn_start_label TEXT NOT NULL DEFAULT 'MULAI ORDER',
  btn_catalog_label TEXT NOT NULL DEFAULT 'DAFTAR APLIKASI TERSEDIA',
  btn_help_label TEXT NOT NULL DEFAULT 'BANTUAN',
  btn_admin_label TEXT NOT NULL DEFAULT 'HUBUNGI ADMIN',
  help_text TEXT NOT NULL DEFAULT 'Pilih menu Daftar Aplikasi Tersedia, tentukan produk sesuai nomor, lalu lakukan pembayaran melalui QRIS. Akun otomatis dikirim setelah pembayaran berhasil.',
  admin_contact TEXT NOT NULL DEFAULT '',
  extra_info TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS telegram_customers (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  telegram_id TEXT NOT NULL,
  username TEXT NOT NULL DEFAULT '',
  first_name TEXT NOT NULL DEFAULT '',
  last_name TEXT NOT NULL DEFAULT '',
  is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  allow_broadcast BOOLEAN NOT NULL DEFAULT TRUE,
  pending_proof_order_code TEXT NOT NULL DEFAULT '',
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, telegram_id)
);

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  order_code TEXT NOT NULL UNIQUE,
  owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  customer_id INTEGER REFERENCES telegram_customers(id) ON DELETE SET NULL,
  telegram_id TEXT NOT NULL,
  buyer_name TEXT NOT NULL DEFAULT '',
  buyer_username TEXT NOT NULL DEFAULT '',
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  product_duration TEXT NOT NULL,
  product_snk TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL,
  unique_code INTEGER NOT NULL DEFAULT 0,
  total_amount INTEGER NOT NULL,
  payment_method TEXT NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (payment_status IN ('PENDING', 'WAITING_VERIFICATION', 'PAID', 'FAILED', 'EXPIRED', 'REFUNDED')),
  delivery_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (delivery_status IN ('PENDING', 'DELIVERED', 'FAILED', 'CANCELLED', 'REFUNDED')),
  delivered_account_id INTEGER REFERENCES product_accounts(id) ON DELETE SET NULL,
  telegram_message_id TEXT NOT NULL DEFAULT '',
  expires_at TIMESTAMPTZ NOT NULL,
  paid_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  external_ref TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL,
  qris_string TEXT NOT NULL DEFAULT '',
  qris_image_path TEXT NOT NULL DEFAULT '',
  proof_image_path TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'WAITING_VERIFICATION', 'PAID', 'FAILED', 'EXPIRED', 'REFUNDED')),
  webhook_payload JSONB,
  verified_by TEXT NOT NULL DEFAULT '',
  verified_at TIMESTAMPTZ,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transactions (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  payment_id INTEGER REFERENCES payments(id) ON DELETE SET NULL,
  type TEXT NOT NULL DEFAULT 'SALE' CHECK (type IN ('SALE', 'REFUND')),
  amount INTEGER NOT NULL,
  status TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS broadcasts (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  message_text TEXT NOT NULL,
  image_path TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  total_recipients INTEGER NOT NULL DEFAULT 0,
  sent_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'SENDING', 'COMPLETED', 'FAILED')),
  error_summary TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('SUPERADMIN', 'OWNER', 'SYSTEM', 'WEBHOOK', 'BOT')),
  actor_id INTEGER,
  owner_id INTEGER REFERENCES owners(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT '',
  target_id TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS website_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for fast multi-tenant queries
CREATE INDEX IF NOT EXISTS idx_categories_owner ON categories(owner_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_products_owner_cat ON products(owner_id, category_id, sort_number);
CREATE INDEX IF NOT EXISTS idx_product_accounts_claim ON product_accounts(owner_id, product_id, status, id);
CREATE INDEX IF NOT EXISTS idx_orders_owner_created ON orders(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_expiry ON orders(payment_status, expires_at);
CREATE INDEX IF NOT EXISTS idx_payments_owner_status ON payments(owner_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_customers_owner ON telegram_customers(owner_id, telegram_id);
CREATE INDEX IF NOT EXISTS idx_transactions_owner_created ON transactions(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_owner_created ON audit_logs(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
