-- Mashup Maker initial schema. One migration, applied to the preview DB and the
-- production DB with `npx wrangler d1 migrations apply DB --env <env> --remote`.
-- The platform-fixed shapes first (owner-accounts.md), then the site's own tables.

-- First-party analytics events (kit POST /api/_site/events).
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT,
  path TEXT,
  props TEXT,
  occurred_at TEXT,
  sid TEXT
);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_occurred ON shipsite_events (occurred_at);

-- Contact form (POST /api/_site/contact).
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT,
  payload TEXT,
  created_at TEXT
);

-- Google sign-in accounts (only the Worker reads and writes).
CREATE TABLE IF NOT EXISTS shipsite_users (
  sub TEXT PRIMARY KEY,
  email TEXT,
  name TEXT,
  picture TEXT,
  plan TEXT DEFAULT 'free',
  stripe_customer_id TEXT,
  created_at TEXT
);

-- Sessions: token stored only as its SHA-256 hex.
CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT,
  user_sub TEXT,
  user_email TEXT,
  expires_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_shipsite_sessions_token ON shipsite_sessions (token_hash);

-- Orders: one row per provider checkout, granted only after verified payment.
CREATE TABLE IF NOT EXISTS shipsite_orders (
  id TEXT PRIMARY KEY,
  user_sub TEXT,
  session_id TEXT,
  provider TEXT,
  provider_order_id TEXT,
  tier TEXT,
  period TEXT,
  amount_usd REAL,
  currency TEXT,
  status TEXT,
  test INTEGER DEFAULT 0,
  created_at TEXT,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_shipsite_orders_provider_order ON shipsite_orders (provider_order_id);

-- Cloud separation usage ledger (per account; rows are never written for the
-- in-browser mixing lane, which makes no server call at all).
CREATE TABLE IF NOT EXISTS shipsite_separations (
  id TEXT PRIMARY KEY,
  user_sub TEXT,
  kind TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_shipsite_separations_user ON shipsite_separations (user_sub, created_at);
