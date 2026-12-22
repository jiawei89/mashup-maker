-- The email the buyer paid with, captured from the provider's verified
-- checkout contact at grant time. Guest purchase restore (POST /api/pay/restore)
-- matches this column server-side; nothing is granted from a return URL.
ALTER TABLE shipsite_orders ADD COLUMN buyer_email TEXT;
