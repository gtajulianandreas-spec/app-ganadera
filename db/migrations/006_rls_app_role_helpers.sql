-- ============================================================================
-- Migration 006: Narrow SECURITY DEFINER Helpers for NOBYPASSRLS App Role
-- Compatible with PostgreSQL 15+ (Neon)
-- ============================================================================

-- 1. Check whether a farm has any active member other than the given user
--    (used safely by sync/push farm-create and account deletion cleanup).
CREATE OR REPLACE FUNCTION farm_has_other_active_member(p_farm_id TEXT, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM farm_memberships fm
    WHERE fm.farm_id = p_farm_id
      AND fm.user_id <> p_user_id
      AND fm.revoked_at IS NULL
  );
$$;

-- 2. Check whether a user still has any active membership in another farm
--    (used during member revocation to scope session invalidation for device accounts).
CREATE OR REPLACE FUNCTION user_has_other_active_farm(p_user_id UUID, p_excluded_farm_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM farm_memberships fm
    WHERE fm.user_id = p_user_id
      AND fm.farm_id <> p_excluded_farm_id
      AND fm.revoked_at IS NULL
  );
$$;

-- 3. Resolve primary billing owner/admin for a farm ONLY if caller is an active member.
CREATE OR REPLACE FUNCTION get_farm_billing_owner(p_farm_id TEXT, p_actor_user_id UUID)
RETURNS TABLE (
  user_id UUID,
  full_name TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT fm.user_id, u.full_name
  FROM farm_memberships fm
  INNER JOIN users u ON u.id = fm.user_id
  WHERE fm.farm_id = p_farm_id
    AND fm.revoked_at IS NULL
    AND fm.role IN ('owner', 'admin')
    AND EXISTS (
      SELECT 1
      FROM farm_memberships actor
      WHERE actor.farm_id = p_farm_id
        AND actor.user_id = p_actor_user_id
        AND actor.revoked_at IS NULL
    )
  ORDER BY CASE WHEN fm.role = 'owner' THEN 0 ELSE 1 END, fm.created_at ASC
  LIMIT 1;
$$;

-- 4. Atomically consume one use of an active farm invite strictly by id + code_hash.
CREATE OR REPLACE FUNCTION consume_farm_invite(p_invite_id UUID, p_code_hash TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE farm_invites
  SET uses_count = uses_count + 1
  WHERE id = p_invite_id
    AND code_hash = p_code_hash
    AND revoked_at IS NULL
    AND expires_at > NOW()
    AND uses_count < max_uses;
  RETURN FOUND;
END;
$$;

-- 5. Aggregate platform-wide farm/entity counts for verified SuperAdmin overview.
CREATE OR REPLACE FUNCTION get_platform_admin_farm_stats()
RETURNS TABLE (
  total_farms BIGINT,
  total_entities BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (SELECT COUNT(DISTINCT farm_id) FROM farm_memberships) AS total_farms,
    (SELECT COUNT(*) FROM farm_entities WHERE deleted_at IS NULL) AS total_entities;
$$;

-- Grant execute permissions to muumoria_app when the role exists.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'muumoria_app') THEN
    GRANT EXECUTE ON FUNCTION farm_has_other_active_member(TEXT, UUID) TO muumoria_app;
    GRANT EXECUTE ON FUNCTION user_has_other_active_farm(UUID, TEXT) TO muumoria_app;
    GRANT EXECUTE ON FUNCTION get_farm_billing_owner(TEXT, UUID) TO muumoria_app;
    GRANT EXECUTE ON FUNCTION consume_farm_invite(UUID, TEXT) TO muumoria_app;
    GRANT EXECUTE ON FUNCTION get_platform_admin_farm_stats() TO muumoria_app;
  END IF;
END;
$$;

INSERT INTO schema_migrations (version)
VALUES ('006_rls_app_role_helpers')
ON CONFLICT (version) DO NOTHING;
