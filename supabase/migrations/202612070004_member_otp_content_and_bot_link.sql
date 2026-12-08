-- AJRAGAMING: WhatsApp OTP, managed site content, and member-to-bot linkage.
-- Safe additive migration. Existing bot/customer/order records are preserved.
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
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL,
  code_hash text NOT NULL,
  display_name text NOT NULL DEFAULT '',
  mode text NOT NULL CHECK (mode IN ('login','register')),
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS member_otp_phone_created_idx ON rss.member_otp_challenges(phone, created_at DESC);
ALTER TABLE rss.member_otp_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rss.member_otp_challenges FROM anon, authenticated;

-- Used by the server-only admin page. Values are public display content, never secrets.
INSERT INTO rss.site_settings(setting_key, setting_value) VALUES
 ('site_logo_url','"/ajra-mark.png"'::jsonb),
 ('site_favicon_url','"/ajra-favicon.png"'::jsonb),
 ('site_description','"Solusi kebutuhan Lords Mobile dalam satu tempat."'::jsonb),
 ('site_hero_title','"AJRAGAMING"'::jsonb),
 ('site_hero_subtitle','"Layanan Lords Mobile dalam satu ekosistem."'::jsonb),
 ('site_owner_image_url','"/owner-ajra.jpg"'::jsonb),
 ('site_cs_image_url','"/art-cs.jpg"'::jsonb),
 ('site_footer_text','"CEPAT • JELAS • DIDAMPINGI"'::jsonb),
 ('site_instagram_url','"https://www.instagram.com/ajrastoree/"'::jsonb),
 ('site_tiktok_url','"https://www.tiktok.com/@ajramarketlm"'::jsonb)
ON CONFLICT (setting_key) DO NOTHING;

-- Index legacy bot data for efficient phone-based account linking.
CREATE INDEX IF NOT EXISTS bot_customers_phone_idx ON public.bot_customers(phone);
CREATE INDEX IF NOT EXISTS bot_accounts_customer_expiry_idx ON public.bot_accounts(customer_id, expired_at);

-- Storage metadata table is optional for deployments that already created media_assets.
CREATE TABLE IF NOT EXISTS public.media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  storage_path text NOT NULL UNIQUE,
  public_url text NOT NULL,
  alt_text text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.media_assets ENABLE ROW LEVEL SECURITY;
NOTIFY pgrst, 'reload schema';

-- Public asset bucket used by the Admin Media Library (uploads require service-role server API).
INSERT INTO storage.buckets(id, name, public) VALUES ('ajra-media', 'ajra-media', true) ON CONFLICT (id) DO NOTHING;
