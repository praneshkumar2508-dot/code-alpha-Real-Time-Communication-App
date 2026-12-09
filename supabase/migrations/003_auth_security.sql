-- ============================================================================
-- VYRA Auth Security Enhancements (Password Reset Tokens & OAuth Profiles)
-- Run this in Supabase SQL Editor after 001_vyra_schema.sql and 002_grants.sql.
-- ============================================================================

-- 1. Single-use, time-limited password reset tokens (SHA-256 hashed at rest)
CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  requested_ip TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user_id
  ON public.password_reset_tokens(user_id);

CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_expires_at
  ON public.password_reset_tokens(expires_at);

ALTER TABLE public.password_reset_tokens ENABLE ROW LEVEL SECURITY;

-- Restrict direct client access; backend uses service_role only
REVOKE ALL ON TABLE public.password_reset_tokens FROM anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public.password_reset_tokens TO service_role;

-- 2. Update handle_new_user trigger to support Google OAuth user_metadata fields
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, display_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(
      NULLIF(TRIM(NEW.raw_user_meta_data ->> 'display_name'), ''),
      NULLIF(TRIM(NEW.raw_user_meta_data ->> 'full_name'), ''),
      NULLIF(TRIM(NEW.raw_user_meta_data ->> 'name'), ''),
      SPLIT_PART(COALESCE(NEW.email, 'User'), '@', 1)
    ),
    COALESCE(
      NULLIF(TRIM(NEW.raw_user_meta_data ->> 'avatar_url'), ''),
      NULLIF(TRIM(NEW.raw_user_meta_data ->> 'picture'), '')
    )
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
