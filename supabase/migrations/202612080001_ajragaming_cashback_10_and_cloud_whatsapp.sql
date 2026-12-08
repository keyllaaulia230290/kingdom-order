-- AJRAGAMING 8 Dec 2026: default JraPay cashback is 10%, still configurable in Admin.
INSERT INTO rss.site_settings(setting_key, setting_value)
VALUES ('deposit_cashback_percent', '10'::jsonb)
ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value;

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
  cashback_percent numeric := 10;
BEGIN
  SELECT * INTO d FROM rss.wallet_deposits WHERE id = p_deposit_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'reason', 'DEPOSIT_NOT_FOUND'); END IF;
  IF d.status = 'paid' THEN RETURN jsonb_build_object('success', true, 'duplicate', true); END IF;
  IF d.status <> 'waiting_payment' THEN RETURN jsonb_build_object('success', false, 'reason', 'INVALID_STATE'); END IF;
  SELECT COALESCE((setting_value #>> '{}')::numeric, 10)
    INTO cashback_percent FROM rss.site_settings WHERE setting_key = 'deposit_cashback_percent';
  cashback_percent := GREATEST(0, LEAST(30, COALESCE(cashback_percent, 10)));
  bonus := floor(d.amount * cashback_percent / 100);
  UPDATE rss.wallet_deposits SET status = 'paid', cashback = bonus, paid_at = COALESCE(p_paid_at, now()) WHERE id = d.id;
  UPDATE rss.member_wallets SET balance = balance + d.amount + bonus, updated_at = now() WHERE user_id = d.user_id;
  IF NOT FOUND THEN INSERT INTO rss.member_wallets(user_id, balance) VALUES (d.user_id, d.amount + bonus); END IF;
  INSERT INTO rss.wallet_transactions(user_id, deposit_id, type, amount, description)
  VALUES (d.user_id, d.id, 'deposit', d.amount, 'Deposit JraPay'),
         (d.user_id, d.id, 'cashback', bonus, 'Cashback deposit ' || cashback_percent || '%');
  RETURN jsonb_build_object('success', true, 'duplicate', false, 'deposit', d.amount, 'cashback', bonus, 'cashback_percent', cashback_percent);
END;
$$;
REVOKE ALL ON FUNCTION rss.confirm_wallet_deposit(uuid,timestamptz) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION rss.confirm_wallet_deposit(uuid,timestamptz) TO service_role;
NOTIFY pgrst, 'reload schema';
