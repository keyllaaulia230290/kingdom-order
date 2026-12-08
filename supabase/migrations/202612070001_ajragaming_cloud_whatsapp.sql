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
