-- ============================================================================
-- Migration 004: Security Hardening Helpers for Least-Privilege RLS Role
-- Compatible with PostgreSQL 15+ (Neon)
-- ============================================================================

-- Narrow SECURITY DEFINER helper so a NOBYPASSRLS application role can look up
-- a single active farm invite strictly by exact SHA-256 code hash during join-code.
CREATE OR REPLACE FUNCTION lookup_active_farm_invite(p_code_hash TEXT)
RETURNS TABLE (
  id UUID,
  farm_id TEXT,
  role TEXT,
  max_uses INTEGER,
  uses_count INTEGER,
  created_by_user_id UUID
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT fi.id, fi.farm_id, fi.role, fi.max_uses, fi.uses_count, fi.created_by_user_id
  FROM farm_invites fi
  WHERE fi.code_hash = p_code_hash
    AND fi.revoked_at IS NULL
    AND fi.expires_at > NOW()
  LIMIT 1;
$$;

-- Manual Neon production setup guide (run once as neondb_owner in Neon SQL Editor):
--   CREATE ROLE muumoria_app LOGIN PASSWORD '<STRONG_GENERATED_PASSWORD>' NOBYPASSRLS;
--   GRANT USAGE ON SCHEMA public TO muumoria_app;
--   GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO muumoria_app;
--   GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO muumoria_app;
--   ALTER DEFAULT PRIVILEGES IN SCHEMA public
--     GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO muumoria_app;
--   ALTER DEFAULT PRIVILEGES IN SCHEMA public
--     GRANT USAGE, SELECT ON SEQUENCES TO muumoria_app;
-- Then update Vercel DATABASE_URL to connect as `muumoria_app`.

INSERT INTO schema_migrations (version)
VALUES ('004_security_hardening_rls')
ON CONFLICT (version) DO NOTHING;
