-- ============================================================================
-- VYRA Role & Schema Privilege Grants
-- Run this in Supabase SQL Editor if service_role or authenticated gets
-- "permission denied for table ..." errors.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_meeting_member(UUID, UUID) TO authenticated;

-- Protect encrypted TeamFlow tokens from direct client PostgREST reads
REVOKE SELECT (encrypted_access_token) ON public.teamflow_connections FROM authenticated, anon;
