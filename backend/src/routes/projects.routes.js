import { Router } from 'express';
import { z } from 'zod';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError, requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();

const createProjectSchema = z.object({
  name: z.string().trim().min(2, 'Project name must be at least 2 characters.').max(140),
  description: z.string().trim().max(2000).optional().default('')
});

const addMemberSchema = z.object({
  member_name: z.string().trim().min(2, 'Member name is required.').max(100),
  member_email: z.string().trim().email('Valid email is required.').max(254).or(z.literal('')).optional().default(''),
  role: z.string().trim().min(2).max(80).optional().default('Member')
});

const createTaskSchema = z.object({
  title: z.string().trim().min(2, 'Task title must be at least 2 characters.').max(200),
  description: z.string().trim().max(2000).optional().default(''),
  assigned_member_id: z.string().uuid().nullable().optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  status: z.enum(['TODO', 'IN_PROGRESS', 'COMPLETED']).default('TODO'),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  meeting_id: z.string().uuid().nullable().optional()
});

const updateTaskSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  assigned_member_id: z.string().uuid().nullable().optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  status: z.enum(['TODO', 'IN_PROGRESS', 'COMPLETED']).optional(),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()
});

export function mapMigrationError(error, fallbackCode, fallbackMsg) {
  const msg = error?.message || fallbackMsg;
  if (/vyra_projects|vyra_project_members|vyra_project_tasks|walkthrough_progress/i.test(msg)) {
    return new HttpError(
      503,
      'MIGRATION_REQUIRED',
      'Database migration 004_language_and_walkthrough.sql has not been applied yet. Run it in the Supabase SQL Editor.'
    );
  }
  return new HttpError(500, fallbackCode, msg);
}

export async function assertProjectAccess(projectId, userId) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');
  }

  const { data: project, error } = await supabase
    .from('vyra_projects')
    .select('*')
    .eq('id', projectId)
    .maybeSingle();

  if (error) throw mapMigrationError(error, 'PROJECT_LOOKUP_FAILED', error.message);
  if (!project) throw new HttpError(404, 'PROJECT_NOT_FOUND', 'Project not found.');

  const isOwner = project.owner_id === userId;
  const { data: membership } = await supabase
    .from('vyra_project_members')
    .select('*')
    .eq('project_id', projectId)
    .eq('user_id', userId)
    .maybeSingle();

  if (!isOwner && !membership) {
    throw new HttpError(403, 'FORBIDDEN_PROJECT_ACCESS', 'You do not have access to this project.');
  }

  return { project, isOwner, membership };
}

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');

    const [{ data: owned, error: ownErr }, { data: memberRows, error: memErr }] = await Promise.all([
      supabase.from('vyra_projects').select('*').eq('owner_id', req.user.id).order('created_at', { ascending: false }),
      supabase
        .from('vyra_project_members')
        .select('project_id, vyra_projects(*)')
        .eq('user_id', req.user.id)
    ]);

    if (ownErr) throw mapMigrationError(ownErr, 'PROJECTS_LIST_FAILED', ownErr.message);
    if (memErr) throw mapMigrationError(memErr, 'PROJECTS_LIST_FAILED', memErr.message);

    const map = new Map();
    for (const p of owned || []) map.set(p.id, p);
    for (const row of memberRows || []) {
      if (row.vyra_projects && !map.has(row.vyra_projects.id)) {
        map.set(row.vyra_projects.id, row.vyra_projects);
      }
    }

    let projects = Array.from(map.values()).sort(
      (a, b) => new Date(b.updated_at || b.created_at).getTime() - new Date(a.updated_at || a.created_at).getTime()
    );

    if (req.query.includeWalkthrough === 'false') {
      projects = projects.filter((p) => !p.is_walkthrough);
    }

    const projectIds = projects.map((p) => p.id);
    let tasks = [];
    let members = [];
    if (projectIds.length > 0) {
      const [{ data: taskRows }, { data: memList }] = await Promise.all([
        supabase.from('vyra_project_tasks').select('id, project_id, status').in('project_id', projectIds),
        supabase.from('vyra_project_members').select('id, project_id').in('project_id', projectIds)
      ]);
      tasks = taskRows || [];
      members = memList || [];
    }

    const enriched = projects.map((p) => {
      const pTasks = tasks.filter((t) => t.project_id === p.id);
      return {
        ...p,
        memberCount: members.filter((m) => m.project_id === p.id).length,
        taskStats: {
          total: pTasks.length,
          todo: pTasks.filter((t) => t.status === 'TODO').length,
          inProgress: pTasks.filter((t) => t.status === 'IN_PROGRESS').length,
          completed: pTasks.filter((t) => t.status === 'COMPLETED').length
        }
      };
    });

    res.json({ projects: enriched });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, validateBody(createProjectSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');

    const { data: project, error } = await supabase
      .from('vyra_projects')
      .insert({
        owner_id: req.user.id,
        name: req.body.name,
        description: req.body.description,
        is_walkthrough: false
      })
      .select('*')
      .single();

    if (error) throw mapMigrationError(error, 'PROJECT_CREATE_FAILED', error.message);

    const ownerName = req.profile?.display_name || req.user.email || 'Project Manager';
    await supabase.from('vyra_project_members').insert({
      project_id: project.id,
      user_id: req.user.id,
      member_name: ownerName,
      member_email: req.profile?.email || req.user.email || '',
      role: 'Project Manager',
      is_sample: false
    });

    res.status(201).json({ project });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { project, isOwner } = await assertProjectAccess(req.params.id, req.user.id);

    const [{ data: members }, { data: tasks }, { data: meetings }] = await Promise.all([
      supabase
        .from('vyra_project_members')
        .select('*')
        .eq('project_id', project.id)
        .order('created_at', { ascending: true }),
      supabase
        .from('vyra_project_tasks')
        .select('*')
        .eq('project_id', project.id)
        .order('created_at', { ascending: true }),
      supabase
        .from('meetings')
        .select('*')
        .eq('project_id', project.id)
        .order('created_at', { ascending: false })
    ]);

    const meetingIds = (meetings || []).map((m) => m.id);
    let decisions = [];
    let summaries = [];
    if (meetingIds.length > 0) {
      const [{ data: decRows }, { data: sumRows }] = await Promise.all([
        supabase
          .from('meeting_decisions')
          .select('*')
          .in('meeting_id', meetingIds)
          .order('created_at', { ascending: true }),
        supabase
          .from('meeting_summaries')
          .select('*')
          .in('meeting_id', meetingIds)
      ]);
      decisions = decRows || [];
      summaries = sumRows || [];
    }

    res.json({
      project,
      isOwner,
      members: members || [],
      tasks: tasks || [],
      meetings: meetings || [],
      decisions,
      summaries
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/members', requireAuth, validateBody(addMemberSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { project, isOwner } = await assertProjectAccess(req.params.id, req.user.id);
    if (!isOwner) {
      throw new HttpError(403, 'OWNER_ONLY', 'Only the project manager can add members.');
    }

    let linkedUserId = null;
    if (req.body.member_email) {
      const { data: matchedProfile } = await supabase
        .from('profiles')
        .select('id')
        .ilike('email', req.body.member_email)
        .maybeSingle();
      linkedUserId = matchedProfile?.id || null;
    }

    const { data: member, error } = await supabase
      .from('vyra_project_members')
      .insert({
        project_id: project.id,
        user_id: linkedUserId,
        member_name: req.body.member_name,
        member_email: req.body.member_email,
        role: req.body.role,
        is_sample: Boolean(project.is_walkthrough && !linkedUserId)
      })
      .select('*')
      .single();

    if (error) throw mapMigrationError(error, 'MEMBER_ADD_FAILED', error.message);
    res.status(201).json({ member });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/tasks', requireAuth, validateBody(createTaskSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { project } = await assertProjectAccess(req.params.id, req.user.id);

    let assignedMemberName = '';
    let assignedMemberId = req.body.assigned_member_id || null;
    if (assignedMemberId) {
      const { data: memberRow } = await supabase
        .from('vyra_project_members')
        .select('id, member_name')
        .eq('id', assignedMemberId)
        .eq('project_id', project.id)
        .maybeSingle();
      if (!memberRow) {
        throw new HttpError(400, 'INVALID_ASSIGNEE', 'Assigned member does not belong to this project.');
      }
      assignedMemberName = memberRow.member_name;
    }

    const { data: task, error } = await supabase
      .from('vyra_project_tasks')
      .insert({
        project_id: project.id,
        meeting_id: req.body.meeting_id || null,
        title: req.body.title,
        description: req.body.description,
        assigned_member_id: assignedMemberId,
        assigned_member_name: assignedMemberName,
        priority: req.body.priority,
        status: req.body.status,
        due_date: req.body.due_date || null,
        created_by: req.user.id
      })
      .select('*')
      .single();

    if (error) throw mapMigrationError(error, 'TASK_CREATE_FAILED', error.message);
    res.status(201).json({ task });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/tasks/:taskId', requireAuth, validateBody(updateTaskSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { project } = await assertProjectAccess(req.params.id, req.user.id);

    const updates = { ...req.body };
    if (Object.prototype.hasOwnProperty.call(updates, 'assigned_member_id')) {
      if (updates.assigned_member_id) {
        const { data: memberRow } = await supabase
          .from('vyra_project_members')
          .select('id, member_name')
          .eq('id', updates.assigned_member_id)
          .eq('project_id', project.id)
          .maybeSingle();
        if (!memberRow) {
          throw new HttpError(400, 'INVALID_ASSIGNEE', 'Assigned member does not belong to this project.');
        }
        updates.assigned_member_name = memberRow.member_name;
      } else {
        updates.assigned_member_name = '';
      }
    }

    const { data: task, error } = await supabase
      .from('vyra_project_tasks')
      .update(updates)
      .eq('id', req.params.taskId)
      .eq('project_id', project.id)
      .select('*')
      .single();

    if (error) throw new HttpError(404, 'TASK_NOT_FOUND', 'Project task not found.');
    res.json({ task });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id/tasks/:taskId', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { project } = await assertProjectAccess(req.params.id, req.user.id);

    await supabase
      .from('vyra_project_tasks')
      .delete()
      .eq('id', req.params.taskId)
      .eq('project_id', project.id);

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
