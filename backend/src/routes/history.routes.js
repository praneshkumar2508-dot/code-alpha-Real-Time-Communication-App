import { Router } from 'express';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError, requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');

    const q = String(req.query.q || '').trim().toLowerCase();
    const statusFilter = String(req.query.status || '').trim();
    const userId = req.user.id;

    const [{ data: hosted }, { data: participations }] = await Promise.all([
      supabase.from('meetings').select('*').eq('host_id', userId).order('created_at', { ascending: false }),
      supabase
        .from('meeting_participants')
        .select('meeting_id, meetings(*)')
        .eq('user_id', userId)
        .in('status', ['admitted', 'left'])
    ]);

    const map = new Map();
    for (const m of hosted || []) map.set(m.id, m);
    for (const row of participations || []) {
      if (row.meetings && !map.has(row.meetings.id)) {
        map.set(row.meetings.id, row.meetings);
      }
    }

    let meetings = Array.from(map.values()).sort(
      (a, b) => new Date(b.ended_at || b.started_at || b.created_at).getTime() - new Date(a.ended_at || a.started_at || a.created_at).getTime()
    );

    if (statusFilter && ['scheduled', 'active', 'ended'].includes(statusFilter)) {
      meetings = meetings.filter((m) => m.status === statusFilter);
    }

    const meetingIds = meetings.map((m) => m.id);
    if (meetingIds.length === 0) {
      return res.json({ meetings: [] });
    }

    const [
      { data: summaries },
      { data: decisions },
      { data: actionItems },
      { data: files },
      { data: participants },
      { data: whiteboards },
      { data: extTasks }
    ] = await Promise.all([
      supabase.from('meeting_summaries').select('meeting_id, summary_text').in('meeting_id', meetingIds),
      supabase.from('meeting_decisions').select('meeting_id, title').in('meeting_id', meetingIds),
      supabase.from('action_items').select('meeting_id, status').in('meeting_id', meetingIds),
      supabase.from('shared_files').select('meeting_id').in('meeting_id', meetingIds),
      supabase.from('meeting_participants').select('meeting_id, display_name').in('meeting_id', meetingIds),
      supabase.from('whiteboard_sessions').select('meeting_id, snapshot_storage_path').in('meeting_id', meetingIds),
      supabase.from('external_task_references').select('meeting_id, teamflow_task_id').in('meeting_id', meetingIds)
    ]);

    const summaryMap = new Map((summaries || []).map((s) => [s.meeting_id, s.summary_text]));
    const wbSet = new Set((whiteboards || []).filter((w) => w.snapshot_storage_path).map((w) => w.meeting_id));

    const enriched = meetings.map((m) => {
      const mDecisions = (decisions || []).filter((d) => d.meeting_id === m.id);
      const mActions = (actionItems || []).filter((a) => a.meeting_id === m.id && a.status !== 'dismissed');
      const mFiles = (files || []).filter((f) => f.meeting_id === m.id);
      const mParticipants = (participants || []).filter((p) => p.meeting_id === m.id);
      const mExtTasks = (extTasks || []).filter((t) => t.meeting_id === m.id);

      return {
        ...m,
        summary_text: summaryMap.get(m.id) || '',
        decision_titles: mDecisions.map((d) => d.title),
        decisions_count: mDecisions.length,
        action_items_count: mActions.length,
        files_count: mFiles.length,
        participant_names: mParticipants.map((p) => p.display_name),
        has_whiteboard_snapshot: wbSet.has(m.id),
        teamflow_tasks_count: mExtTasks.length
      };
    });

    const filtered = q
      ? enriched.filter((m) => {
          const haystack = [
            m.title,
            m.meeting_code,
            m.summary_text,
            m.teamflow_project_name,
            ...m.decision_titles,
            ...m.participant_names
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return haystack.includes(q);
        })
      : enriched;

    return res.json({ meetings: filtered });
  } catch (err) {
    return next(err);
  }
});

export default router;
