-- ============================================================================
-- VYRA Database Schema (Supabase PostgreSQL)
-- Tagline: Meet. Collaborate. Execute.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Helper trigger function for updated_at columns
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. User Profiles
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  job_title TEXT DEFAULT '',
  organization TEXT DEFAULT '',
  bio TEXT DEFAULT '',
  default_mic_on BOOLEAN NOT NULL DEFAULT TRUE,
  default_cam_on BOOLEAN NOT NULL DEFAULT TRUE,
  transcription_consent_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(LOWER(email));

CREATE OR REPLACE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Automatically create a profile row when a new auth.users record is created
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

CREATE OR REPLACE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. Meetings
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.meetings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  agenda TEXT DEFAULT '',
  host_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  access_type TEXT NOT NULL DEFAULT 'approval_required'
    CHECK (access_type IN ('link', 'invite_only', 'approval_required')),
  status TEXT NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'active', 'ended')),
  scheduled_for TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  duration_seconds INTEGER DEFAULT 0,
  transcription_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  recording_consent_required BOOLEAN NOT NULL DEFAULT TRUE,
  teamflow_project_id TEXT,
  teamflow_project_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_meetings_host_id ON public.meetings(host_id);
CREATE INDEX IF NOT EXISTS idx_meetings_code ON public.meetings(meeting_code);
CREATE INDEX IF NOT EXISTS idx_meetings_status ON public.meetings(status);
CREATE INDEX IF NOT EXISTS idx_meetings_scheduled_for ON public.meetings(scheduled_for);

CREATE OR REPLACE TRIGGER trg_meetings_updated_at
  BEFORE UPDATE ON public.meetings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Meeting Participants
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.meeting_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id UUID NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'participant'
    CHECK (role IN ('host', 'co_host', 'participant')),
  status TEXT NOT NULL DEFAULT 'admitted'
    CHECK (status IN ('waiting', 'admitted', 'denied', 'left')),
  transcription_consent BOOLEAN NOT NULL DEFAULT FALSE,
  joined_at TIMESTAMPTZ,
  left_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (meeting_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_participants_meeting_id ON public.meeting_participants(meeting_id);
CREATE INDEX IF NOT EXISTS idx_participants_user_id ON public.meeting_participants(user_id);

-- ----------------------------------------------------------------------------
-- 4. Meeting Invitations
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.meeting_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id UUID NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  invited_email TEXT NOT NULL,
  invited_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined')),
  token TEXT NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(16), 'hex'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (meeting_id, invited_email)
);

CREATE INDEX IF NOT EXISTS idx_invitations_meeting_id ON public.meeting_invitations(meeting_id);
CREATE INDEX IF NOT EXISTS idx_invitations_email ON public.meeting_invitations(LOWER(invited_email));

-- ----------------------------------------------------------------------------
-- 5. Chat Messages
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id UUID NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sender_name TEXT NOT NULL,
  content TEXT NOT NULL,
  message_type TEXT NOT NULL DEFAULT 'text'
    CHECK (message_type IN ('text', 'system', 'bookmark')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_meeting_created ON public.chat_messages(meeting_id, created_at);

-- ----------------------------------------------------------------------------
-- 6. Shared Files
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shared_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id UUID NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  uploader_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  uploader_name TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size BIGINT NOT NULL CHECK (file_size >= 0),
  storage_path TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_files_meeting_id ON public.shared_files(meeting_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 7. Whiteboard Sessions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whiteboard_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id UUID NOT NULL UNIQUE REFERENCES public.meetings(id) ON DELETE CASCADE,
  strokes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  snapshot_storage_path TEXT,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE TRIGGER trg_whiteboard_updated_at
  BEFORE UPDATE ON public.whiteboard_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. Transcripts & Meeting Notes
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transcript_segments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id UUID NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  speaker_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  speaker_name TEXT NOT NULL,
  text TEXT NOT NULL,
  is_bookmarked BOOLEAN NOT NULL DEFAULT FALSE,
  timestamp_ms BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transcript_meeting_created ON public.transcript_segments(meeting_id, created_at);

CREATE TABLE IF NOT EXISTS public.meeting_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id UUID NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  content TEXT NOT NULL,
  is_bookmark BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notes_meeting_id ON public.meeting_notes(meeting_id, created_at);

CREATE OR REPLACE TRIGGER trg_notes_updated_at
  BEFORE UPDATE ON public.meeting_notes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 9. Meeting Summaries, Decisions & Action Items
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.meeting_summaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id UUID NOT NULL UNIQUE REFERENCES public.meetings(id) ON DELETE CASCADE,
  summary_text TEXT NOT NULL,
  key_points JSONB NOT NULL DEFAULT '[]'::jsonb,
  model_used TEXT,
  generated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE TRIGGER trg_summaries_updated_at
  BEFORE UPDATE ON public.meeting_summaries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.meeting_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id UUID NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  rationale TEXT DEFAULT '',
  decided_by TEXT DEFAULT '',
  source TEXT NOT NULL DEFAULT 'ai_suggested'
    CHECK (source IN ('ai_suggested', 'manual')),
  status TEXT NOT NULL DEFAULT 'suggested'
    CHECK (status IN ('suggested', 'confirmed')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_decisions_meeting_id ON public.meeting_decisions(meeting_id);

CREATE TABLE IF NOT EXISTS public.action_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id UUID NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  suggested_owner TEXT DEFAULT '',
  suggested_deadline DATE,
  priority TEXT NOT NULL DEFAULT 'MEDIUM'
    CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  status TEXT NOT NULL DEFAULT 'suggested'
    CHECK (status IN ('suggested', 'approved', 'pushed', 'dismissed')),
  teamflow_assignee_id TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_action_items_meeting_id ON public.action_items(meeting_id);

CREATE OR REPLACE TRIGGER trg_action_items_updated_at
  BEFORE UPDATE ON public.action_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 10. TeamFlow AI Integration & External Task References
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.teamflow_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  teamflow_base_url TEXT NOT NULL,
  teamflow_user_id TEXT,
  teamflow_user_email TEXT,
  teamflow_user_name TEXT,
  encrypted_access_token TEXT NOT NULL,
  token_expires_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'connected'
    CHECK (status IN ('connected', 'expired', 'disconnected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE TRIGGER trg_teamflow_connections_updated_at
  BEFORE UPDATE ON public.teamflow_connections
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.external_task_references (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id UUID NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  action_item_id UUID UNIQUE REFERENCES public.action_items(id) ON DELETE SET NULL,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  teamflow_project_id TEXT NOT NULL,
  teamflow_project_name TEXT DEFAULT '',
  teamflow_task_id TEXT NOT NULL,
  teamflow_task_title TEXT NOT NULL,
  teamflow_task_status TEXT NOT NULL DEFAULT 'TODO',
  teamflow_task_url TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ext_tasks_meeting_id ON public.external_task_references(meeting_id);
CREATE INDEX IF NOT EXISTS idx_ext_tasks_user_id ON public.external_task_references(user_id);

CREATE OR REPLACE TRIGGER trg_ext_tasks_updated_at
  BEFORE UPDATE ON public.external_task_references
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 11. Helper function for RLS authorization
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_meeting_member(p_meeting_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.meetings m
    WHERE m.id = p_meeting_id AND m.host_id = p_user_id
  )
  OR EXISTS (
    SELECT 1 FROM public.meeting_participants mp
    WHERE mp.meeting_id = p_meeting_id
      AND mp.user_id = p_user_id
      AND mp.status IN ('admitted', 'left')
  );
$$;

-- ----------------------------------------------------------------------------
-- 12. Row Level Security (RLS) Policies
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shared_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whiteboard_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transcript_segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.action_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teamflow_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.external_task_references ENABLE ROW LEVEL SECURITY;

-- Profiles
CREATE POLICY "profiles_select_authenticated"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (TRUE);

CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Meetings: visible to host, admitted/past participants, or invited email
CREATE POLICY "meetings_select_authorized"
  ON public.meetings FOR SELECT
  TO authenticated
  USING (
    host_id = auth.uid()
    OR public.is_meeting_member(id, auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.meeting_invitations mi
      JOIN public.profiles p ON LOWER(p.email) = LOWER(mi.invited_email)
      WHERE mi.meeting_id = meetings.id AND p.id = auth.uid()
    )
  );

CREATE POLICY "meetings_insert_host"
  ON public.meetings FOR INSERT
  TO authenticated
  WITH CHECK (host_id = auth.uid());

CREATE POLICY "meetings_update_host"
  ON public.meetings FOR UPDATE
  TO authenticated
  USING (host_id = auth.uid())
  WITH CHECK (host_id = auth.uid());

CREATE POLICY "meetings_delete_host"
  ON public.meetings FOR DELETE
  TO authenticated
  USING (host_id = auth.uid());

-- Meeting Participants
CREATE POLICY "participants_select_member"
  ON public.meeting_participants FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_meeting_member(meeting_id, auth.uid())
  );

CREATE POLICY "participants_update_host_or_self"
  ON public.meeting_participants FOR UPDATE
  TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.meetings m
      WHERE m.id = meeting_id AND m.host_id = auth.uid()
    )
  );

-- Invitations
CREATE POLICY "invitations_select_host_or_invitee"
  ON public.meeting_invitations FOR SELECT
  TO authenticated
  USING (
    invited_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND LOWER(p.email) = LOWER(invited_email)
    )
  );

CREATE POLICY "invitations_manage_host"
  ON public.meeting_invitations FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.meetings m
      WHERE m.id = meeting_id AND m.host_id = auth.uid()
    )
  );

-- Meeting-scoped collaborative tables
CREATE POLICY "chat_select_member"
  ON public.chat_messages FOR SELECT TO authenticated
  USING (public.is_meeting_member(meeting_id, auth.uid()));

CREATE POLICY "chat_insert_member"
  ON public.chat_messages FOR INSERT TO authenticated
  WITH CHECK (sender_id = auth.uid() AND public.is_meeting_member(meeting_id, auth.uid()));

CREATE POLICY "files_select_member"
  ON public.shared_files FOR SELECT TO authenticated
  USING (public.is_meeting_member(meeting_id, auth.uid()));

CREATE POLICY "files_insert_member"
  ON public.shared_files FOR INSERT TO authenticated
  WITH CHECK (uploader_id = auth.uid() AND public.is_meeting_member(meeting_id, auth.uid()));

CREATE POLICY "whiteboard_select_member"
  ON public.whiteboard_sessions FOR SELECT TO authenticated
  USING (public.is_meeting_member(meeting_id, auth.uid()));

CREATE POLICY "whiteboard_upsert_member"
  ON public.whiteboard_sessions FOR ALL TO authenticated
  USING (public.is_meeting_member(meeting_id, auth.uid()));

CREATE POLICY "transcript_select_member"
  ON public.transcript_segments FOR SELECT TO authenticated
  USING (public.is_meeting_member(meeting_id, auth.uid()));

CREATE POLICY "notes_all_member"
  ON public.meeting_notes FOR ALL TO authenticated
  USING (public.is_meeting_member(meeting_id, auth.uid()));

CREATE POLICY "summaries_select_member"
  ON public.meeting_summaries FOR SELECT TO authenticated
  USING (public.is_meeting_member(meeting_id, auth.uid()));

CREATE POLICY "decisions_all_member"
  ON public.meeting_decisions FOR ALL TO authenticated
  USING (public.is_meeting_member(meeting_id, auth.uid()));

CREATE POLICY "action_items_all_member"
  ON public.action_items FOR ALL TO authenticated
  USING (public.is_meeting_member(meeting_id, auth.uid()));

-- TeamFlow connections: strictly private to owner; encrypted_access_token never exposed to client
CREATE POLICY "teamflow_connections_own"
  ON public.teamflow_connections FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "external_tasks_select_member"
  ON public.external_task_references FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_meeting_member(meeting_id, auth.uid()));

-- ----------------------------------------------------------------------------
-- 13. Private Storage Bucket for Meeting Files & Whiteboard Snapshots
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('vyra-meeting-assets', 'vyra-meeting-assets', FALSE, 26214400)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "storage_vyra_select_member"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'vyra-meeting-assets'
    AND (storage.foldername(name))[1] IS NOT NULL
    AND public.is_meeting_member(((storage.foldername(name))[1])::uuid, auth.uid())
  );

CREATE POLICY "storage_vyra_insert_member"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'vyra-meeting-assets'
    AND (storage.foldername(name))[1] IS NOT NULL
    AND public.is_meeting_member(((storage.foldername(name))[1])::uuid, auth.uid())
  );

-- ----------------------------------------------------------------------------
-- 14. Schema & Table Grants (RLS still restricts authenticated users)
-- ----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_meeting_member(UUID, UUID) TO authenticated;

REVOKE SELECT (encrypted_access_token) ON public.teamflow_connections FROM authenticated, anon;
