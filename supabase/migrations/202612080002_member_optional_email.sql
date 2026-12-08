ALTER TABLE rss.member_profiles ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE rss.member_otp_challenges ADD COLUMN IF NOT EXISTS email text;
NOTIFY pgrst, 'reload schema';
