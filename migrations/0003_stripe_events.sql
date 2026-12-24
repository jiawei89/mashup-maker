-- Dedupe of Stripe events across the two fulfillment lanes (/api/pay/webhook
-- and /api/pay/relay -> fulfillStripeEvent in backend/api.mjs): the event id is
-- the primary key, so a retry or the other lane's delivery of the same event
-- sees changes = 0 and skips the grant.
CREATE TABLE IF NOT EXISTS shipsite_stripe_events (
  event_id TEXT PRIMARY KEY,
  seen_at TEXT NOT NULL
);
