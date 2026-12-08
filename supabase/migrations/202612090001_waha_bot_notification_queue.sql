-- WAHA bot lifecycle notification queue hardening.
ALTER TABLE public.bot_notification_log
  DROP CONSTRAINT IF EXISTS bot_notification_log_status_check;
ALTER TABLE public.bot_notification_log
  ADD CONSTRAINT bot_notification_log_status_check
  CHECK (status IN ('pending','sending','sent','failed'));
ALTER TABLE public.bot_notification_log
  ADD COLUMN IF NOT EXISTS attempt_count integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS bot_notification_log_pending_idx
  ON public.bot_notification_log(status, created_at)
  WHERE status IN ('pending','failed');
