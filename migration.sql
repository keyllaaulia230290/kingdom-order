-- AJRAGAMING consolidated additive migrations. Review INSTALLATION.md before applying.
-- AJRAGAMING: official Meta WhatsApp Cloud API outbox hardening.
-- Additive only; keeps existing order and notification history intact.
ALTER TABLE public.whatsapp_notification_outbox
  ADD COLUMN IF NOT EXISTS attempt_count integer NOT NULL DEFAULT 0;
ALTER TABLE public.whatsapp_notification_outbox
  ADD COLUMN IF NOT EXISTS provider_message_id text;
CREATE INDEX IF NOT EXISTS whatsapp_outbox_pending_idx
  ON public.whatsapp_notification_outbox(status, created_at)
  WHERE status IN ('pending', 'failed');

-- Conversation state storage for the WhatsApp RSS order flow.
-- No plaintext payment credentials or game-account passwords are stored here.
CREATE TABLE IF NOT EXISTS public.whatsapp_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wa_id text NOT NULL UNIQUE,
  state text NOT NULL DEFAULT 'idle',
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_human_handoff boolean NOT NULL DEFAULT false,
  last_message_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS whatsapp_conversations_state_idx
  ON public.whatsapp_conversations(state, updated_at);
ALTER TABLE public.whatsapp_conversations ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.whatsapp_inbound_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_message_id text NOT NULL UNIQUE,
  wa_id text NOT NULL,
  message_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS whatsapp_inbound_wa_idx
  ON public.whatsapp_inbound_events(wa_id, created_at DESC);
ALTER TABLE public.whatsapp_inbound_events ENABLE ROW LEVEL SECURITY;

-- These tables are service-role only. No anon/authenticated policies are added.

-- Fast lookup for a WhatsApp checkout when its QRIS payment callback arrives.
CREATE INDEX IF NOT EXISTS whatsapp_conversations_context_gin_idx
  ON public.whatsapp_conversations USING gin (context jsonb_path_ops);

-- ===== NEXT MIGRATION =====
-- AJRAGAMING catalog and manual-order pricing corrections. Additive and reversible by restoring prior row values.
UPDATE public.product_catalog
SET name = 'SEWA 30 AKUN BOT BANYAK FITUR',
    description = '30 akun bot; Rp250.000 per bulan; mendukung KD 1–2012; maksimal dua migrasi per bulan.',
    price_label = 'Rp250.000 / bulan',
    checkout_type = 'bot-help',
    is_active = true,
    is_coming_soon = false,
    updated_at = now()
WHERE slug = 'bot-help';

UPDATE public.product_catalog
SET name = 'FULL PRISON — 30 HERO',
    description = 'Paket tetap 30 Hero seharga Rp45.000. Pemesanan diproses bersama admin.',
    price_label = 'Rp45.000 / 30 Hero',
    checkout_type = 'prison-manual',
    is_active = true,
    is_coming_soon = false,
    updated_at = now()
WHERE slug = 'full-prison-manual';

UPDATE public.product_catalog
SET is_active = false, updated_at = now()
WHERE slug = 'gb-kills-auto';

UPDATE public.product_catalog
SET name = 'GB KILLS',
    description = 'Paket 1B dan 10B Kills. Setelah pembayaran, koordinasi Kingdom dan proses dilakukan bersama admin.',
    price_label = '1B Rp40.000 · 10B Rp350.000',
    checkout_type = 'kills-manual',
    is_active = true,
    is_coming_soon = false,
    updated_at = now()
WHERE slug = 'gb-kills-manual';

-- ===== NEXT MIGRATION =====
-- AJRAGAMING: Bot War trial management and API-only supplier status polling.
-- Additive migration: existing customer/order data is retained.

CREATE TABLE IF NOT EXISTS public.bot_war_trial_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  whatsapp text NOT NULL UNIQUE,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','rejected','expired')),
  starts_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bot_war_trial_status_idx ON public.bot_war_trial_requests(status, created_at DESC);
ALTER TABLE public.bot_war_trial_requests ENABLE ROW LEVEL SECURITY;
-- Service-role only. No anonymous write/read policy is created.

-- The new worker records terminal supplier states. Keep existing rows untouched.
DO $$ BEGIN
  ALTER TABLE rss.supplier_api_submissions DROP CONSTRAINT IF EXISTS supplier_api_submissions_status_check;
  ALTER TABLE rss.supplier_api_submissions ADD CONSTRAINT supplier_api_submissions_status_check
    CHECK (status IN ('submitting','submitted','failed','completed'));
EXCEPTION WHEN undefined_table THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE rss.whatsapp_event_outbox DROP CONSTRAINT IF EXISTS whatsapp_event_outbox_event_type_check;
  ALTER TABLE rss.whatsapp_event_outbox ADD CONSTRAINT whatsapp_event_outbox_event_type_check
    CHECK (event_type IN ('order_created','payment_confirmed','delivery_processing','delivery_submitted','delivery_completed','manual_review','order_cancelled'));
EXCEPTION WHEN undefined_table THEN NULL;
END $$;

-- Product catalog entry; the app still enforces the amount server-side.
INSERT INTO public.product_catalog
  (slug, name, category, description, image_url, price_label, is_active, is_coming_soon, sort_order, checkout_type)
VALUES
  ('bot-war', 'BOT WAR', 'BOT', 'Bot War dengan fitur otomatisasi lengkap. Trial gratis 1 jam, paket 1 minggu Rp10.000 dan 1 bulan Rp30.000.', '/products/game-art-2-2.webp', 'Mulai Rp10.000', true, false, 5, 'bot-war')
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name, category = EXCLUDED.category, description = EXCLUDED.description,
  price_label = EXCLUDED.price_label, is_active = true, is_coming_soon = false,
  checkout_type = EXCLUDED.checkout_type, updated_at = now();

INSERT INTO rss.site_settings(setting_key, setting_value)
VALUES
  ('bot_war_trial_duration_minutes', '60'::jsonb),
  ('bot_war_price_week', '10000'::jsonb),
  ('bot_war_price_month', '30000'::jsonb),
  ('bot_help_monthly_price', '250000'::jsonb),
  ('bot_help_max_kingdom', '2012'::jsonb)
ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value;

NOTIFY pgrst, 'reload schema';

ALTER TABLE rss.promo_codes
  ADD COLUMN IF NOT EXISTS product_slugs text[] NOT NULL DEFAULT '{}'::text[];

-- Manual-order promo references now use the same RSS master promo table as RSS checkout.
-- Keep historical promo_id values intact; remove only the old FK that forced public.promo_codes.
ALTER TABLE public.manual_orders DROP CONSTRAINT IF EXISTS manual_orders_promo_id_fkey;

-- Make JraPay deposit cashback use the value configured in Admin Settings.
CREATE OR REPLACE FUNCTION rss.confirm_wallet_deposit(
  p_deposit_id uuid,
  p_paid_at timestamptz DEFAULT now()
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = rss, public, pg_temp
AS $$
DECLARE
  d rss.wallet_deposits%rowtype;
  bonus bigint;
  cashback_percent numeric := 5;
BEGIN
  SELECT * INTO d FROM rss.wallet_deposits WHERE id = p_deposit_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'reason', 'DEPOSIT_NOT_FOUND'); END IF;
  IF d.status = 'paid' THEN RETURN jsonb_build_object('success', true, 'duplicate', true); END IF;
  IF d.status <> 'waiting_payment' THEN RETURN jsonb_build_object('success', false, 'reason', 'INVALID_STATE'); END IF;

  SELECT COALESCE((setting_value #>> '{}')::numeric, 5)
    INTO cashback_percent FROM rss.site_settings WHERE setting_key = 'deposit_cashback_percent';
  cashback_percent := GREATEST(0, LEAST(30, COALESCE(cashback_percent, 5)));
  bonus := floor(d.amount * cashback_percent / 100);

  UPDATE rss.wallet_deposits
    SET status = 'paid', cashback = bonus, paid_at = COALESCE(p_paid_at, now())
    WHERE id = d.id;
  UPDATE rss.member_wallets
    SET balance = balance + d.amount + bonus, updated_at = now()
    WHERE user_id = d.user_id;
  IF NOT FOUND THEN
    INSERT INTO rss.member_wallets(user_id, balance) VALUES (d.user_id, d.amount + bonus);
  END IF;
  INSERT INTO rss.wallet_transactions(user_id, deposit_id, type, amount, description)
  VALUES
    (d.user_id, d.id, 'deposit', d.amount, 'Deposit JraPay'),
    (d.user_id, d.id, 'cashback', bonus, 'Cashback deposit ' || cashback_percent || '%');
  RETURN jsonb_build_object('success', true, 'duplicate', false, 'deposit', d.amount, 'cashback', bonus, 'cashback_percent', cashback_percent);
END;
$$;
REVOKE ALL ON FUNCTION rss.confirm_wallet_deposit(uuid,timestamptz) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION rss.confirm_wallet_deposit(uuid,timestamptz) TO service_role;

NOTIFY pgrst, 'reload schema';

-- Allow all manual products to use the existing member JraPay wallet atomically.
ALTER TABLE public.manual_orders ADD COLUMN IF NOT EXISTS member_id uuid REFERENCES auth.users(id);
ALTER TABLE public.manual_orders ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'qris';
ALTER TABLE rss.wallet_transactions ADD COLUMN IF NOT EXISTS manual_order_id uuid REFERENCES public.manual_orders(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS rss_wallet_transactions_manual_order_purchase_uidx
  ON rss.wallet_transactions(manual_order_id)
  WHERE manual_order_id IS NOT NULL AND type = 'purchase';

CREATE OR REPLACE FUNCTION rss.pay_manual_order_with_jrapay(p_manual_order_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = rss, public, pg_temp
AS $$
DECLARE
  mo public.manual_orders%rowtype;
  wallet rss.member_wallets%rowtype;
  existing_ledger rss.wallet_transactions%rowtype;
  new_balance bigint;
BEGIN
  SELECT * INTO mo FROM public.manual_orders WHERE id = p_manual_order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'reason', 'ORDER_NOT_FOUND'); END IF;
  IF mo.member_id IS DISTINCT FROM p_user_id THEN RETURN jsonb_build_object('success', false, 'reason', 'NOT_ORDER_OWNER'); END IF;
  IF mo.payment_method <> 'jrapay' THEN RETURN jsonb_build_object('success', false, 'reason', 'INVALID_PAYMENT_METHOD'); END IF;
  SELECT * INTO existing_ledger FROM rss.wallet_transactions WHERE manual_order_id = mo.id AND type = 'purchase' LIMIT 1;
  IF FOUND THEN
    SELECT balance INTO new_balance FROM rss.member_wallets WHERE user_id = p_user_id;
    RETURN jsonb_build_object('success', true, 'duplicate', true, 'balance', COALESCE(new_balance, 0));
  END IF;
  IF mo.payment_status <> 'pending' THEN RETURN jsonb_build_object('success', false, 'reason', 'INVALID_PAYMENT_STATE'); END IF;
  SELECT * INTO wallet FROM rss.member_wallets WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'reason', 'WALLET_NOT_FOUND'); END IF;
  IF wallet.balance < mo.amount THEN RETURN jsonb_build_object('success', false, 'reason', 'INSUFFICIENT_BALANCE', 'balance', wallet.balance, 'required', mo.amount); END IF;
  UPDATE rss.member_wallets SET balance = balance - mo.amount, updated_at = now() WHERE user_id = p_user_id RETURNING balance INTO new_balance;
  INSERT INTO rss.wallet_transactions(user_id, manual_order_id, type, amount, description)
    VALUES (p_user_id, mo.id, 'purchase', -mo.amount, 'Pembayaran JraPay ' || mo.product_name);
  UPDATE public.manual_orders SET payment_status = 'paid', paid_at = now() WHERE id = mo.id AND payment_status = 'pending';
  RETURN jsonb_build_object('success', true, 'duplicate', false, 'balance', new_balance, 'order_id', mo.id);
END;
$$;
REVOKE ALL ON FUNCTION rss.pay_manual_order_with_jrapay(uuid,uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION rss.pay_manual_order_with_jrapay(uuid,uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
DROP TRIGGER IF EXISTS manual_order_promo_usage ON public.manual_orders;

-- === 202612070004_member_otp_content_and_bot_link.sql ===
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS rss.member_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT '',
  whatsapp text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS rss.member_wallets (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  balance bigint NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rss_member_profiles_whatsapp_idx ON rss.member_profiles(whatsapp);
ALTER TABLE rss.member_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE rss.member_wallets ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS rss.member_otp_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), phone text NOT NULL, code_hash text NOT NULL,
  display_name text NOT NULL DEFAULT '', mode text NOT NULL CHECK (mode IN ('login','register')),
  expires_at timestamptz NOT NULL, attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS member_otp_phone_created_idx ON rss.member_otp_challenges(phone, created_at DESC);
ALTER TABLE rss.member_otp_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rss.member_otp_challenges FROM anon, authenticated;
INSERT INTO rss.site_settings(setting_key,setting_value) VALUES
 ('site_logo_url','"/ajra-mark.png"'::jsonb),('site_favicon_url','"/ajra-favicon.png"'::jsonb),
 ('site_description','"Solusi kebutuhan Lords Mobile dalam satu tempat."'::jsonb),('site_hero_title','"AJRAGAMING"'::jsonb),
 ('site_hero_subtitle','"Layanan Lords Mobile dalam satu ekosistem."'::jsonb),('site_owner_image_url','"/owner-ajra.jpg"'::jsonb),
 ('site_cs_image_url','"/art-cs.jpg"'::jsonb),('site_footer_text','"CEPAT • JELAS • DIDAMPINGI"'::jsonb),
 ('site_instagram_url','"https://www.instagram.com/ajrastoree/"'::jsonb),('site_tiktok_url','"https://www.tiktok.com/@ajramarketlm"'::jsonb)
ON CONFLICT(setting_key) DO NOTHING;
CREATE INDEX IF NOT EXISTS bot_customers_phone_idx ON public.bot_customers(phone);
CREATE INDEX IF NOT EXISTS bot_accounts_customer_expiry_idx ON public.bot_accounts(customer_id, expired_at);
CREATE TABLE IF NOT EXISTS public.media_assets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text NOT NULL,storage_path text NOT NULL UNIQUE,public_url text NOT NULL,alt_text text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.media_assets ENABLE ROW LEVEL SECURITY;
NOTIFY pgrst, 'reload schema';

-- Public asset bucket used by the Admin Media Library (uploads require service-role server API).
INSERT INTO storage.buckets(id, name, public) VALUES ('ajra-media', 'ajra-media', true) ON CONFLICT (id) DO NOTHING;
