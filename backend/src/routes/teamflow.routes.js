import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError, requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { assertMeetingMember } from '../services/meeting.service.js';
import { callTeamFlowAuthed, connectTeamFlowAccount } from '../services/teamflow.service.js';

const router = Router();

const connectSchema = z.object({
  baseUrl: z.string().trim().max(300).optional(),
  email: z.string().trim().email('Valid TeamFlow AI email is required.'),
  password: z.string().min(1, 'TeamFlow AI password is required.').max(200)
});

const pushTasksSchema = z.object({
  projectId: z.coerce.number().int().positive(),
  projectName: z.string().trim().min(1).max(200),
  confirm: z.literal(true, {
    errorMap: () => ({ message: 'Explicit user confirmation is required before creating tasks.' })
  }),
  items: z
    .array(
      z.object({
        actionItemId: z.string().uuid(),
        title: z.string().trim().min(2).max(200),
        description: z.string().trim().max(2000).optional().default(''),
        priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
        assigneeId: z.coerce.number().int().positive().nullable().optional(),
        dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()
      })
    )
    .min(1)
    .max(25)
});

router.get('/status', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('teamflow_connections')
      .select('id, teamflow_base_url, teamflow_user_id, teamflow_user_email, teamflow_user_name, token_expires_at, status, updated_at')
      .eq('user_id', req.user.id)
      .maybeSingle();

    if (error) throw new HttpError(500, 'TEAMFLOW_STATUS_FAILED', error.message);
    res.json({
      connection: data || null,
      defaultBaseUrl: env.teamflowDefaultBaseUrl
    });
  } catch (err) {
    next(err);
  }
});

router.post('/connect', requireAuth, validateBody(connectSchema), async (req, res, next) => {
  try {
    const connection = await connectTeamFlowAccount({
      userId: req.user.id,
      baseUrl: req.body.baseUrl || env.teamflowDefaultBaseUrl,
      email: req.body.email,
      password: req.body.password
    });
    res.json({ connection });
  } catch (err) {
    next(err);
  }
});

router.delete('/disconnect', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    await supabase.from('teamflow_connections').delete().eq('user_id', req.user.id);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

router.get('/projects', requireAuth, async (req, res, next) => {
  try {
    const { conn, data } = await callTeamFlowAuthed(req.user.id, '/api/v1/projects');
    const projects = Array.isArray(data) ? data.filter((p) => !p.is_sandbox) : [];
    res.json({
      baseUrl: conn.teamflow_base_url,
      projects
    });
  } catch (err) {
    next(err);
  }
});

router.get('/projects/:projectId/members', requireAuth, async (req, res, next) => {
  try {
    const projectId = Number(req.params.projectId);
    if (!Number.isInteger(projectId) || projectId <= 0) {
      throw new HttpError(400, 'INVALID_PROJECT_ID', 'Invalid TeamFlow project ID.');
    }
    const { data } = await callTeamFlowAuthed(req.user.id, `/api/v1/projects/${projectId}/members`);
    res.json({ members: Array.isArray(data) ? data : [] });
  } catch (err) {
    next(err);
  }
});

router.post('/meetings/:meetingId/push-tasks', requireAuth, validateBody(pushTasksSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { meeting } = await assertMeetingMember(req.params.meetingId, req.user.id);
    const { projectId, projectName, items } = req.body;

    const actionItemIds = items.map((i) => i.actionItemId);
    const [{ data: dbItems }, { data: existingRefs }] = await Promise.all([
      supabase
        .from('action_items')
        .select('*')
        .eq('meeting_id', meeting.id)
        .in('id', actionItemIds),
      supabase
        .from('external_task_references')
        .select('action_item_id')
        .in('action_item_id', actionItemIds)
    ]);

    const dbItemMap = new Map((dbItems || []).map((r) => [r.id, r]));
    const alreadySyncedSet = new Set((existingRefs || []).map((r) => r.action_item_id));

    const createdReferences = [];
    const skipped = [];

    for (const item of items) {
      const dbItem = dbItemMap.get(item.actionItemId);
      if (!dbItem) {
        skipped.push({ actionItemId: item.actionItemId, reason: 'Action item not found in meeting.' });
        continue;
      }
      if (dbItem.status === 'pushed' || alreadySyncedSet.has(item.actionItemId)) {
        skipped.push({ actionItemId: item.actionItemId, reason: 'Already synced (duplicate prevented).' });
        continue;
      }

      const dueDateIso = item.dueDate ? `${item.dueDate}T17:00:00Z` : null;
      const reportUrl = `${env.frontendUrl.replace(/\/+$/, '')}/reports/${meeting.id}`;

      const { conn, data: createdTask } = await callTeamFlowAuthed(req.user.id, '/api/v1/tasks', {
        method: 'POST',
        body: JSON.stringify({
          project_id: projectId,
          title: item.title,
          description: item.description || `Action item from VYRA meeting "${meeting.title}"`,
          status: 'TODO',
          priority: item.priority,
          assignee_id: item.assigneeId || null,
          due_date: dueDateIso,
          evidence_notes: `Created from VYRA meeting "${meeting.title}" (${meeting.meeting_code})`,
          evidence_link: reportUrl
        })
      });

      const taskUrl = `${conn.teamflow_base_url.replace(':8000', ':5173')}/projects/${projectId}?taskId=${createdTask.id}`;

      const { data: extRef, error: refErr } = await supabase
        .from('external_task_references')
        .insert({
          meeting_id: meeting.id,
          action_item_id: item.actionItemId,
          user_id: req.user.id,
          teamflow_project_id: String(projectId),
          teamflow_project_name: projectName,
          teamflow_task_id: String(createdTask.id),
          teamflow_task_title: createdTask.title,
          teamflow_task_status: createdTask.status || 'TODO',
          teamflow_task_url: taskUrl
        })
        .select('*')
        .single();

      if (!refErr && extRef) {
        createdReferences.push(extRef);
      }

      await supabase
        .from('action_items')
        .update({
          title: item.title,
          description: item.description,
          priority: item.priority,
          suggested_deadline: item.dueDate || null,
          teamflow_assignee_id: item.assigneeId ? String(item.assigneeId) : null,
          status: 'pushed'
        })
        .eq('id', item.actionItemId);
    }

    if (createdReferences.length > 0) {
      await supabase
        .from('meetings')
        .update({
          teamflow_project_id: String(projectId),
          teamflow_project_name: projectName
        })
        .eq('id', meeting.id);
    }

    res.status(201).json({
      createdReferences,
      skipped
    });
  } catch (err) {
    next(err);
  }
});

router.get('/meetings/:meetingId/tasks/sync', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    await assertMeetingMember(req.params.meetingId, req.user.id);

    const { data: refs } = await supabase
      .from('external_task_references')
      .select('*')
      .eq('meeting_id', req.params.meetingId)
      .order('created_at', { ascending: true });

    if (!refs || refs.length === 0) {
      return res.json({ tasks: [] });
    }

    const updated = [];
    for (const ref of refs) {
      try {
        const { data: tfTask } = await callTeamFlowAuthed(
          req.user.id,
          `/api/v1/tasks/${encodeURIComponent(ref.teamflow_task_id)}`
        );
        const nextStatus = tfTask?.status || ref.teamflow_task_status;
        if (nextStatus !== ref.teamflow_task_status) {
          await supabase
            .from('external_task_references')
            .update({ teamflow_task_status: nextStatus })
            .eq('id', ref.id);
        }
        updated.push({ ...ref, teamflow_task_status: nextStatus });
      } catch {
        updated.push(ref);
      }
    }

    return res.json({ tasks: updated });
  } catch (err) {
    return next(err);
  }
});

export default router;
