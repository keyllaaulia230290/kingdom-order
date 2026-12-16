-- KiPay QRIS migration. Additive only; existing BuatQRIS transaction references remain intact.
-- New manual orders store the exact provider amount (including KiPay unique code)
-- so webhook and status checks can verify the paid amount before marking an order paid.
ALTER TABLE public.manual_orders
  ADD COLUMN IF NOT EXISTS payment_provider_total bigint;

CREATE INDEX IF NOT EXISTS manual_orders_transaction_id_idx
  ON public.manual_orders(transaction_id);

NOTIFY pgrst, 'reload schema';
