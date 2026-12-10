import { Router } from 'express';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError, requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');
    }

    const userId = req.user.id;
    const userEmail = (req.profile?.email || req.user.email || '').toLowerCase();

    const [{ data: hostedMeetings, error: hostedErr }, { data: participations, error: partErr }, { data: invitations, error: invErr }, { data: tfConn }] =
      await Promise.all([
        supabase
          .from('meetings')
          .select('*')
          .eq('host_id', userId)
          .order('created_at', { ascending: false })
          .limit(30),
        supabase
          .from('meeting_participants')
          .select('meeting_id, role, status, joined_at, meetings(*)')
          .eq('user_id', userId)
          .in('status', ['admitted', 'left'])
          .order('created_at', { ascending: false })
          .limit(30),
        supabase
          .from('meeting_invitations')
          .select('id, status, created_at, meeting_id, meetings(id, meeting_code, title, description, scheduled_for, status, host_id)')
          .ilike('invited_email', userEmail)
          .eq('status', 'pending')
          .order('created_at', { ascending: false }),
        supabase
          .from('teamflow_connections')
          .select('id, teamflow_base_url, teamflow_user_email, teamflow_user_name, status, updated_at')
          .eq('user_id', userId)
          .maybeSingle()
      ]);

    if (hostedErr) throw new HttpError(500, 'DASHBOARD_FETCH_FAILED', hostedErr.message);
    if (partErr) throw new HttpError(500, 'DASHBOARD_FETCH_FAILED', partErr.message);
    if (invErr) throw new HttpError(500, 'DASHBOARD_FETCH_FAILED', invErr.message);

    const meetingMap = new Map();
    for (const meeting of hostedMeetings || []) {
      meetingMap.set(meeting.id, { ...meeting, userRole: 'host' });
    }
    for (const row of participations || []) {
      if (row.meetings && !meetingMap.has(row.meetings.id)) {
        meetingMap.set(row.meetings.id, { ...row.meetings, userRole: row.role });
      }
    }

    const allMeetings = Array.from(meetingMap.values()).filter((m) => !m.is_walkthrough);
    const upcomingMeetings = allMeetings
      .filter((m) => m.status === 'active' || m.status === 'scheduled')
      .sort((a, b) => {
        if (a.status === 'active' && b.status !== 'active') return -1;
        if (b.status === 'active' && a.status !== 'active') return 1;
        const aTime = new Date(a.scheduled_for || a.created_at).getTime();
        const bTime = new Date(b.scheduled_for || b.created_at).getTime();
        return aTime - bTime;
      });

    const recentMeetings = allMeetings
      .filter((m) => m.status === 'ended')
      .sort((a, b) => new Date(b.ended_at || b.updated_at).getTime() - new Date(a.ended_at || a.updated_at).getTime());

    const meetingIds = allMeetings.map((m) => m.id);
    let actionItemsCount = 0;
    if (meetingIds.length > 0) {
      const { count } = await supabase
        .from('action_items')
        .select('id', { count: 'exact', head: true })
        .in('meeting_id', meetingIds)
        .neq('status', 'dismissed');
      actionItemsCount = count || 0;
    }

    res.json({
      upcomingMeetings: upcomingMeetings.slice(0, 10),
      recentMeetings: recentMeetings.slice(0, 10),
      pendingInvitations: invitations || [],
      teamflowConnection: tfConn || null,
      stats: {
        totalMeetings: allMeetings.length,
        activeOrUpcoming: upcomingMeetings.length,
        completedMeetings: recentMeetings.length,
        actionItemsTracked: actionItemsCount
      }
    });
  } catch (err) {
    next(err);
  }
});

export default router;
