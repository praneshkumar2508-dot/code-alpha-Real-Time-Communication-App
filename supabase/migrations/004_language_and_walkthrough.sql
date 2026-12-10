-- ============================================================================
-- VYRA Phase 4 Migration: Language Bridge & Campus Connect AI Walkthrough
-- Run this in Supabase SQL Editor after 001, 002, and 003 migrations.
-- ============================================================================

-- 1. VYRA Projects (supports real user projects & isolated walkthrough project)
CREATE TABLE IF NOT EXISTS public.vyra_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'completed', 'archived')),
  is_walkthrough BOOLEAN NOT NULL DEFAULT FALSE,
  walkthrough_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vyra_projects_owner ON public.vyra_projects(owner_id);
DROP INDEX IF EXISTS public.idx_vyra_projects_walkthrough_unique;
CREATE UNIQUE INDEX IF NOT EXISTS idx_vyra_projects_walkthrough_unique
  ON public.vyra_projects(owner_id, walkthrough_key);

CREATE OR REPLACE TRIGGER trg_vyra_projects_updated_at
  BEFORE UPDATE ON public.vyra_projects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Project Team Members (supports real users and clearly marked sample members)
CREATE TABLE IF NOT EXISTS public.vyra_project_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.vyra_projects(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  member_name TEXT NOT NULL,
  member_email TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'Member',
  is_sample BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vyra_project_members_project ON public.vyra_project_members(project_id);
CREATE INDEX IF NOT EXISTS idx_vyra_project_members_user ON public.vyra_project_members(user_id);

-- 3. Project Tasks (real task tracking with member assignment and status workflow)
CREATE TABLE IF NOT EXISTS public.vyra_project_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.vyra_projects(id) ON DELETE CASCADE,
  meeting_id UUID REFERENCES public.meetings(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  assigned_member_id UUID REFERENCES public.vyra_project_members(id) ON DELETE SET NULL,
  assigned_member_name TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'MEDIUM'
    CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  status TEXT NOT NULL DEFAULT 'TODO'
    CHECK (status IN ('TODO', 'IN_PROGRESS', 'COMPLETED')),
  due_date DATE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vyra_project_tasks_project ON public.vyra_project_tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_vyra_project_tasks_meeting ON public.vyra_project_tasks(meeting_id);

CREATE OR REPLACE TRIGGER trg_vyra_project_tasks_updated_at
  BEFORE UPDATE ON public.vyra_project_tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. First-Time Walkthrough Progress per User
CREATE TABLE IF NOT EXISTS public.walkthrough_progress (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'not_started'
    CHECK (status IN ('not_started', 'in_progress', 'completed', 'dismissed')),
  current_step INTEGER NOT NULL DEFAULT 1,
  project_id UUID REFERENCES public.vyra_projects(id) ON DELETE SET NULL,
  planning_meeting_id UUID REFERENCES public.meetings(id) ON DELETE SET NULL,
  followup_meeting_id UUID REFERENCES public.meetings(id) ON DELETE SET NULL,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE TRIGGER trg_walkthrough_progress_updated_at
  BEFORE UPDATE ON public.walkthrough_progress
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Extend Existing Tables Safely
ALTER TABLE public.meetings
  ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES public.vyra_projects(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_walkthrough BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.meeting_decisions
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS responsible_person TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS decision_date DATE DEFAULT CURRENT_DATE;

ALTER TABLE public.transcript_segments
  ADD COLUMN IF NOT EXISTS source_lang TEXT NOT NULL DEFAULT 'en',
  ADD COLUMN IF NOT EXISTS target_lang TEXT,
  ADD COLUMN IF NOT EXISTS translated_text TEXT;

-- 6. Helper & Row Level Security for Projects, Members, Tasks & Walkthrough
CREATE OR REPLACE FUNCTION public.is_vyra_project_member(p_project_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.vyra_projects p
    WHERE p.id = p_project_id AND p.owner_id = p_user_id
  )
  OR EXISTS (
    SELECT 1 FROM public.vyra_project_members pm
    WHERE pm.project_id = p_project_id AND pm.user_id = p_user_id
  );
$$;

ALTER TABLE public.vyra_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vyra_project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vyra_project_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.walkthrough_progress ENABLE ROW LEVEL SECURITY;

CREATE POLICY "vyra_projects_select_member"
  ON public.vyra_projects FOR SELECT TO authenticated
  USING (public.is_vyra_project_member(id, auth.uid()));

CREATE POLICY "vyra_projects_manage_owner"
  ON public.vyra_projects FOR ALL TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "vyra_project_members_select"
  ON public.vyra_project_members FOR SELECT TO authenticated
  USING (public.is_vyra_project_member(project_id, auth.uid()));

CREATE POLICY "vyra_project_members_manage_owner"
  ON public.vyra_project_members FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.vyra_projects p WHERE p.id = project_id AND p.owner_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.vyra_projects p WHERE p.id = project_id AND p.owner_id = auth.uid())
  );

CREATE POLICY "vyra_project_tasks_member_all"
  ON public.vyra_project_tasks FOR ALL TO authenticated
  USING (public.is_vyra_project_member(project_id, auth.uid()))
  WITH CHECK (public.is_vyra_project_member(project_id, auth.uid()));

CREATE POLICY "walkthrough_progress_own"
  ON public.walkthrough_progress FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vyra_projects TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vyra_project_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vyra_project_tasks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.walkthrough_progress TO authenticated;
GRANT ALL PRIVILEGES ON public.vyra_projects, public.vyra_project_members, public.vyra_project_tasks, public.walkthrough_progress TO service_role;
GRANT EXECUTE ON FUNCTION public.is_vyra_project_member(UUID, UUID) TO authenticated, service_role;
