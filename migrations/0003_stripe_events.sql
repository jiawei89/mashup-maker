-- Dedupe for Stripe fulfillment across both lanes (the site webhook and the
-- platform relay): the first lane to record an event id does the work, a
-- replayed or duplicated event no-ops. The order-level dedupe in
-- fulfillStripeEvent's handlers (provider_order_id + status guards) stays as
-- the second, business-effect layer.
CREATE TABLE IF NOT EXISTS shipsite_stripe_events (
  event_id TEXT PRIMARY KEY,
  received_at TEXT NOT NULL
);
