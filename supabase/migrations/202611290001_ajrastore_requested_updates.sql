-- AJRASTORE requested catalog/pricing corrections. Safe, non-destructive upsert/update.
-- Apply manually in Supabase SQL Editor after reviewing the target rows.
UPDATE public.product_catalog
SET price_label = 'Rp1.500 / kepala', updated_at = now()
WHERE slug = 'full-prison-manual';

INSERT INTO public.product_catalog (slug, name, category, description, image_url, price_label, is_active, is_coming_soon, sort_order, checkout_type)
VALUES
 ('bot-tracker','BOT TRACKER','BOT','Fitur pelacakan bot — segera hadir.','/products/game-art-1-2.webp','Coming Soon',true,true,8,NULL),
 ('jasa-grim-reaper','JASA GRIM REAPER','BOT','Layanan Grim Reaper — segera hadir.','/products/game-art-2-2.webp','Coming Soon',true,true,9,NULL)
ON CONFLICT (slug) DO UPDATE SET
 name = EXCLUDED.name, category = EXCLUDED.category, description = EXCLUDED.description,
 price_label = EXCLUDED.price_label, is_active = true, is_coming_soon = true,
 checkout_type = NULL, updated_at = now();

-- Durable idempotency log for bot lifecycle reminders.
CREATE TABLE IF NOT EXISTS public.bot_notification_log (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 bot_account_id uuid NOT NULL REFERENCES public.bot_accounts(id) ON DELETE CASCADE,
 event_key text NOT NULL CHECK (event_key IN ('H7','H3','H1','EXPIRED','INFO','REMINDER_MANUAL','EXPIRED_MANUAL')),
 recipient text NOT NULL,
 message text,
 sent_at timestamptz,
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')) ,
 error text,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (bot_account_id, event_key)
);
CREATE INDEX IF NOT EXISTS bot_notification_log_status_idx ON public.bot_notification_log(status, created_at);
ALTER TABLE public.bot_notification_log ENABLE ROW LEVEL SECURITY;

-- If the reminder log was created by an earlier draft, add message safely.
ALTER TABLE public.bot_notification_log ADD COLUMN IF NOT EXISTS message text;
