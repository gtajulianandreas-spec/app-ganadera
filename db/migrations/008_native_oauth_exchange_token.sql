-- Migration 008: Allow single-use native OAuth exchange tokens in auth_tokens
ALTER TABLE auth_tokens DROP CONSTRAINT IF EXISTS auth_tokens_type_check;
ALTER TABLE auth_tokens
  ADD CONSTRAINT auth_tokens_type_check
  CHECK (type IN ('email_verification', 'password_reset', 'email_change', 'native_oauth_exchange'));

INSERT INTO schema_migrations (version)
VALUES ('008_native_oauth_exchange_token')
ON CONFLICT (version) DO NOTHING;
