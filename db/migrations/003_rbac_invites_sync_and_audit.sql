-- ============================================================================
-- Migration 003: Multi-User RBAC, Email-less Farm Invites, Field-Level Sync & Audit
-- Compatible with PostgreSQL 15+ (Neon)
-- ============================================================================

-- 1. Support optional email / device-scoped accounts in `users`
ALTER TABLE users
  ALTER COLUMN email DROP NOT NULL;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_device_account BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS device_label TEXT,
  ADD COLUMN IF NOT EXISTS created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users
  ADD CONSTRAINT users_role_check
  CHECK (role IN ('owner', 'admin', 'zootechnician', 'investor', 'veterinarian', 'worker'));

-- 2. Extend `farm_memberships` with 'owner' role, device metadata & revocation
ALTER TABLE farm_memberships
  ADD COLUMN IF NOT EXISTS device_label TEXT,
  ADD COLUMN IF NOT EXISTS joined_via_invite_id UUID,
  ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ;

ALTER TABLE farm_memberships DROP CONSTRAINT IF EXISTS farm_memberships_role_check;
ALTER TABLE farm_memberships
  ADD CONSTRAINT farm_memberships_role_check
  CHECK (role IN ('owner', 'admin', 'zootechnician', 'investor', 'veterinarian', 'worker'));

-- Promote earliest existing 'admin' per farm to 'owner' if no 'owner' exists yet
WITH ranked_admins AS (
  SELECT
    farm_id,
    user_id,
    ROW_NUMBER() OVER (PARTITION BY farm_id ORDER BY created_at ASC) AS rn
  FROM farm_memberships
  WHERE role = 'admin'
    AND revoked_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM farm_memberships fm2
      WHERE fm2.farm_id = farm_memberships.farm_id
        AND fm2.role = 'owner'
        AND fm2.revoked_at IS NULL
    )
)
UPDATE farm_memberships fm
SET role = 'owner', updated_at = NOW()
FROM ranked_admins ra
WHERE fm.farm_id = ra.farm_id
  AND fm.user_id = ra.user_id
  AND ra.rn = 1;

-- 3. Short-lived Farm Invite Codes (hashed at rest)
CREATE TABLE IF NOT EXISTS farm_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id TEXT NOT NULL,
  code_hash TEXT NOT NULL UNIQUE,
  code_preview TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'zootechnician', 'investor', 'veterinarian', 'worker')),
  max_uses INTEGER NOT NULL DEFAULT 1 CHECK (max_uses >= 1 AND max_uses <= 100),
  uses_count INTEGER NOT NULL DEFAULT 0,
  created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_farm_invites_farm ON farm_invites (farm_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_farm_invites_expires ON farm_invites (expires_at);

-- 4. Field-level clocks & author attribution on `farm_entities`
ALTER TABLE farm_entities
  ADD COLUMN IF NOT EXISTS field_clocks JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS client_hlc TEXT,
  ADD COLUMN IF NOT EXISTS last_modified_by UUID REFERENCES users(id) ON DELETE SET NULL;

-- 5. Protected Entity Modification Audit Trail (TASK-112)
CREATE TABLE IF NOT EXISTS farm_entity_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id TEXT NOT NULL,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_name TEXT,
  actor_role TEXT,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action_type TEXT NOT NULL,
  changed_fields TEXT[] NOT NULL DEFAULT '{}',
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_farm_entity_audit_farm_time
  ON farm_entity_audit_logs (farm_id, created_at DESC);

-- 6. Updated Strict Row-Level Security (RLS) Policies
-- Security-definer helper prevents self-referential RLS recursion on farm_memberships
CREATE OR REPLACE FUNCTION is_farm_manager(target_farm_id TEXT, actor_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM farm_memberships fm
    WHERE fm.farm_id = target_farm_id
      AND fm.user_id = actor_id
      AND fm.revoked_at IS NULL
      AND fm.role IN ('owner', 'admin')
  );
$$;

DROP POLICY IF EXISTS farm_memberships_isolation ON farm_memberships;
CREATE POLICY farm_memberships_isolation ON farm_memberships
  USING (
    user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    OR is_farm_manager(farm_memberships.farm_id, NULLIF(current_setting('app.current_user_id', true), '')::uuid)
  )
  WITH CHECK (
    user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    OR is_farm_manager(farm_memberships.farm_id, NULLIF(current_setting('app.current_user_id', true), '')::uuid)
  );

DROP POLICY IF EXISTS farm_entities_isolation ON farm_entities;
CREATE POLICY farm_entities_isolation ON farm_entities
  USING (
    EXISTS (
      SELECT 1
      FROM farm_memberships fm
      WHERE fm.farm_id = farm_entities.farm_id
        AND fm.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        AND fm.revoked_at IS NULL
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM farm_memberships fm
      WHERE fm.farm_id = farm_entities.farm_id
        AND fm.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        AND fm.revoked_at IS NULL
        AND fm.role IN ('owner', 'admin', 'zootechnician', 'veterinarian', 'worker')
    )
  );

ALTER TABLE farm_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE farm_invites FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS farm_invites_isolation ON farm_invites;
CREATE POLICY farm_invites_isolation ON farm_invites
  USING (
    EXISTS (
      SELECT 1
      FROM farm_memberships fm
      WHERE fm.farm_id = farm_invites.farm_id
        AND fm.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        AND fm.revoked_at IS NULL
        AND fm.role IN ('owner', 'admin')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM farm_memberships fm
      WHERE fm.farm_id = farm_invites.farm_id
        AND fm.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        AND fm.revoked_at IS NULL
        AND fm.role IN ('owner', 'admin')
    )
  );

ALTER TABLE farm_entity_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE farm_entity_audit_logs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS farm_entity_audit_isolation ON farm_entity_audit_logs;
CREATE POLICY farm_entity_audit_isolation ON farm_entity_audit_logs
  USING (
    EXISTS (
      SELECT 1
      FROM farm_memberships fm
      WHERE fm.farm_id = farm_entity_audit_logs.farm_id
        AND fm.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        AND fm.revoked_at IS NULL
        AND fm.role IN ('owner', 'admin')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM farm_memberships fm
      WHERE fm.farm_id = farm_entity_audit_logs.farm_id
        AND fm.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        AND fm.revoked_at IS NULL
    )
  );

INSERT INTO schema_migrations (version)
VALUES ('003_rbac_invites_sync_and_audit')
ON CONFLICT (version) DO NOTHING;
