-- Shared Stripe event dedupe, written by both the platform relay receiver
-- (lib/shipsite-relay.mjs) and this site's own /api/pay/webhook path, so a
-- delivery that arrives through either is processed once.
CREATE TABLE IF NOT EXISTS shipsite_relay_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  processed_at_ms INTEGER NOT NULL
);
