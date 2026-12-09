import { Router } from 'express';
import { z } from 'zod';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError, requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { createMediaConnectionConfig } from '../services/livekit.service.js';
import {
  assertMeetingMember,
  createUniqueMeetingCode,
  findMeetingByIdentifier
} from '../services/meeting.service.js';

const router = Router();

const createMeetingSchema = z.object({
  title: z.string().trim().min(2, 'Meeting title must be at least 2 characters.').max(140),
  description: z.string().trim().max(1500).optional().default(''),
  agenda: z.string().trim().max(3000).optional().default(''),
  mode: z.enum(['instant', 'scheduled']).default('instant'),
  scheduled_for: z.string().datetime({ offset: true }).nullable().optional(),
  access_type: z.enum(['link', 'invite_only', 'approval_required']).default('approval_required'),
  invited_emails: z.array(z.string().trim().email()).max(50).optional().default([]),
  transcription_enabled: z.boolean().optional().default(false),
  recording_consent_required: z.boolean().optional().default(true)
});

const joinMeetingSchema = z.object({
  display_name: z.string().trim().min(1).max(80).optional(),
  transcription_consent: z.boolean().optional().default(false)
});

const decisionSchema = z.object({
  decision: z.enum(['admit', 'deny'])
});

const hostActionSchema = z.object({
  action: z.enum(['mute', 'remove', 'promote']),
  target_user_id: z.string().uuid()
});

const inviteSchema = z.object({
  emails: z.array(z.string().trim().email()).min(1).max(50)
});

router.post('/', requireAuth, validateBody(createMeetingSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');

    const {
      title,
      description,
      agenda,
      mode,
      scheduled_for,
      access_type,
      invited_emails,
      transcription_enabled,
      recording_consent_required
    } = req.body;

    if (mode === 'scheduled' && !scheduled_for) {
      throw new HttpError(400, 'SCHEDULE_TIME_REQUIRED', 'Please choose a date and time for a scheduled meeting.');
    }

    const meetingCode = await createUniqueMeetingCode();
    const isInstant = mode === 'instant';
    const nowIso = new Date().toISOString();

    const { data: meeting, error: createErr } = await supabase
      .from('meetings')
      .insert({
        meeting_code: meetingCode,
        title,
        description,
        agenda,
        host_id: req.user.id,
        access_type,
        status: isInstant ? 'active' : 'scheduled',
        scheduled_for: isInstant ? nowIso : scheduled_for,
        started_at: isInstant ? nowIso : null,
        transcription_enabled,
        recording_consent_required
      })
      .select('*')
      .single();

    if (createErr) {
      throw new HttpError(400, 'MEETING_CREATE_FAILED', createErr.message);
    }

    const hostDisplayName = req.profile?.display_name || req.user.email || 'Host';
    await supabase.from('meeting_participants').upsert(
      {
        meeting_id: meeting.id,
        user_id: req.user.id,
        display_name: hostDisplayName,
        role: 'host',
        status: 'admitted',
        transcription_consent: Boolean(req.profile?.transcription_consent_default),
        joined_at: isInstant ? nowIso : null
      },
      { onConflict: 'meeting_id,user_id' }
    );

    const uniqueEmails = Array.from(
      new Set(
        invited_emails
          .map((e) => e.toLowerCase())
          .filter((e) => e !== (req.profile?.email || req.user.email || '').toLowerCase())
      )
    );

    let invitations = [];
    if (uniqueEmails.length > 0) {
      const { data: invRows } = await supabase
        .from('meeting_invitations')
        .upsert(
          uniqueEmails.map((email) => ({
            meeting_id: meeting.id,
            invited_email: email,
            invited_by: req.user.id,
            status: 'pending'
          })),
          { onConflict: 'meeting_id,invited_email' }
        )
        .select('*');
      invitations = invRows || [];
    }

    res.status(201).json({
      meeting,
      invitations,
      sharePath: `/meetings?code=${meeting.meeting_code}`
    });
  } catch (err) {
    next(err);
  }
});

router.get('/lookup/:identifier', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const meeting = await findMeetingByIdentifier(req.params.identifier);
    const userEmail = (req.profile?.email || req.user.email || '').toLowerCase();

    const [{ data: hostProfile }, { data: participant }, { data: invitation }] = await Promise.all([
      supabase.from('profiles').select('id, display_name, email').eq('id', meeting.host_id).maybeSingle(),
      supabase
        .from('meeting_participants')
        .select('*')
        .eq('meeting_id', meeting.id)
        .eq('user_id', req.user.id)
        .maybeSingle(),
      supabase
        .from('meeting_invitations')
        .select('*')
        .eq('meeting_id', meeting.id)
        .ilike('invited_email', userEmail)
        .maybeSingle()
    ]);

    const isHost = meeting.host_id === req.user.id;
    const isInvited = Boolean(invitation);
    const canRequestJoin =
      meeting.status !== 'ended' &&
      (isHost || meeting.access_type !== 'invite_only' || isInvited || participant?.status === 'admitted');

    res.json({
      meeting: {
        id: meeting.id,
        meeting_code: meeting.meeting_code,
        title: meeting.title,
        description: meeting.description,
        agenda: meeting.agenda,
        status: meeting.status,
        access_type: meeting.access_type,
        scheduled_for: meeting.scheduled_for,
        transcription_enabled: meeting.transcription_enabled,
        recording_consent_required: meeting.recording_consent_required,
        host_id: meeting.host_id,
        host_name: hostProfile?.display_name || 'Meeting Host'
      },
      membership: {
        isHost,
        isInvited,
        canRequestJoin,
        participantStatus: participant?.status || null
      }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:identifier/join', requireAuth, validateBody(joinMeetingSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const meeting = await findMeetingByIdentifier(req.params.identifier);

    if (meeting.status === 'ended') {
      throw new HttpError(409, 'MEETING_ENDED', 'This meeting has already ended. Open its report from Meeting History.');
    }

    const userId = req.user.id;
    const userEmail = (req.profile?.email || req.user.email || '').toLowerCase();
    const isHost = meeting.host_id === userId;
    const displayName = req.body.display_name || req.profile?.display_name || userEmail || 'Participant';

    const [{ data: existing }, { data: invitation }] = await Promise.all([
      supabase
        .from('meeting_participants')
        .select('*')
        .eq('meeting_id', meeting.id)
        .eq('user_id', userId)
        .maybeSingle(),
      supabase
        .from('meeting_invitations')
        .select('*')
        .eq('meeting_id', meeting.id)
        .ilike('invited_email', userEmail)
        .maybeSingle()
    ]);

    if (existing?.status === 'denied') {
      throw new HttpError(403, 'JOIN_DENIED', 'The host denied entry to this meeting.');
    }

    if (!isHost && meeting.access_type === 'invite_only' && !invitation && existing?.status !== 'admitted') {
      throw new HttpError(403, 'INVITATION_REQUIRED', 'This is a private invite-only meeting.');
    }

    let nextStatus = 'admitted';
    if (!isHost) {
      if (existing?.status === 'admitted') {
        nextStatus = 'admitted';
      } else if (meeting.access_type === 'approval_required' && !invitation) {
        nextStatus = 'waiting';
      }
    }

    const nowIso = new Date().toISOString();
    const { data: participant, error: upsertErr } = await supabase
      .from('meeting_participants')
      .upsert(
        {
          meeting_id: meeting.id,
          user_id: userId,
          display_name: displayName,
          role: isHost ? 'host' : existing?.role || 'participant',
          status: nextStatus,
          transcription_consent: Boolean(req.body.transcription_consent),
          joined_at: nextStatus === 'admitted' ? nowIso : existing?.joined_at || null,
          left_at: null
        },
        { onConflict: 'meeting_id,user_id' }
      )
      .select('*')
      .single();

    if (upsertErr) {
      throw new HttpError(500, 'JOIN_FAILED', upsertErr.message);
    }

    if (invitation && invitation.status === 'pending') {
      await supabase
        .from('meeting_invitations')
        .update({ status: 'accepted' })
        .eq('id', invitation.id);
    }

    let updatedMeeting = meeting;
    if (isHost && meeting.status === 'scheduled') {
      const { data: activated } = await supabase
        .from('meetings')
        .update({ status: 'active', started_at: meeting.started_at || nowIso })
        .eq('id', meeting.id)
        .select('*')
        .single();
      if (activated) updatedMeeting = activated;
    }

    const io = req.app.get('io');
    if (io && nextStatus === 'waiting') {
      io.to(`meeting:${meeting.id}:hosts`).emit('waiting-room:updated', {
        meetingId: meeting.id,
        participant
      });
    }

    res.json({
      meeting: updatedMeeting,
      participant,
      waitingApproval: nextStatus === 'waiting'
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { meeting, participant, isHost } = await assertMeetingMember(req.params.id, req.user.id);

    const [{ data: participants }, { data: invitations }] = await Promise.all([
      supabase
        .from('meeting_participants')
        .select('*')
        .eq('meeting_id', meeting.id)
        .order('created_at', { ascending: true }),
      isHost
        ? supabase.from('meeting_invitations').select('*').eq('meeting_id', meeting.id)
        : Promise.resolve({ data: [] })
    ]);

    res.json({
      meeting,
      currentParticipant: participant,
      isHost,
      participants: participants || [],
      invitations: invitations || []
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/media-token', requireAuth, async (req, res, next) => {
  try {
    const { meeting, participant, isHost } = await assertMeetingMember(req.params.id, req.user.id);
    if (meeting.status === 'ended') {
      throw new HttpError(409, 'MEETING_ENDED', 'Cannot connect media to an ended meeting.');
    }

    const effectiveParticipant = participant || {
      display_name: req.profile?.display_name || req.user.email || 'Host',
      role: isHost ? 'host' : 'participant'
    };

    const media = await createMediaConnectionConfig({
      meeting,
      participant: effectiveParticipant,
      user: req.user
    });

    res.json({ media });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/invitations', requireAuth, validateBody(inviteSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { meeting, isHost } = await assertMeetingMember(req.params.id, req.user.id);
    if (!isHost) {
      throw new HttpError(403, 'HOST_ONLY', 'Only the meeting host can send invitations.');
    }

    const emails = Array.from(new Set(req.body.emails.map((e) => e.toLowerCase())));
    const { data, error } = await supabase
      .from('meeting_invitations')
      .upsert(
        emails.map((email) => ({
          meeting_id: meeting.id,
          invited_email: email,
          invited_by: req.user.id,
          status: 'pending'
        })),
        { onConflict: 'meeting_id,invited_email' }
      )
      .select('*');

    if (error) throw new HttpError(400, 'INVITE_FAILED', error.message);
    res.status(201).json({ invitations: data || [] });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/participants/:userId/decision', requireAuth, validateBody(decisionSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { meeting, isHost } = await assertMeetingMember(req.params.id, req.user.id);
    if (!isHost) {
      throw new HttpError(403, 'HOST_ONLY', 'Only the host can admit or deny waiting participants.');
    }

    const nextStatus = req.body.decision === 'admit' ? 'admitted' : 'denied';
    const { data: updated, error } = await supabase
      .from('meeting_participants')
      .update({
        status: nextStatus,
        ...(nextStatus === 'admitted' ? { joined_at: new Date().toISOString() } : {})
      })
      .eq('meeting_id', meeting.id)
      .eq('user_id', req.params.userId)
      .select('*')
      .single();

    if (error) throw new HttpError(404, 'PARTICIPANT_NOT_FOUND', 'Waiting participant not found.');

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${req.params.userId}`).emit('waiting-room:decision', {
        meetingId: meeting.id,
        decision: req.body.decision,
        status: nextStatus
      });
      io.to(`meeting:${meeting.id}`).emit('meeting:participants-changed', { meetingId: meeting.id });
    }

    res.json({ participant: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/host-action', requireAuth, validateBody(hostActionSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { meeting, isHost } = await assertMeetingMember(req.params.id, req.user.id);
    if (!isHost) {
      throw new HttpError(403, 'HOST_ONLY', 'Only the meeting host can perform host controls.');
    }

    const { action, target_user_id } = req.body;
    if (target_user_id === req.user.id && action === 'remove') {
      throw new HttpError(400, 'INVALID_ACTION', 'Host cannot remove themselves; use End Meeting instead.');
    }

    const io = req.app.get('io');

    if (action === 'remove') {
      await supabase
        .from('meeting_participants')
        .update({ status: 'denied', left_at: new Date().toISOString() })
        .eq('meeting_id', meeting.id)
        .eq('user_id', target_user_id);

      io?.to(`user:${target_user_id}`).emit('meeting:removed', {
        meetingId: meeting.id,
        reason: 'Removed by meeting host'
      });
      io?.to(`meeting:${meeting.id}`).emit('meeting:participants-changed', { meetingId: meeting.id });
    } else if (action === 'mute') {
      io?.to(`user:${target_user_id}`).emit('meeting:force-mute', {
        meetingId: meeting.id,
        by: req.user.id
      });
    } else if (action === 'promote') {
      await supabase
        .from('meeting_participants')
        .update({ role: 'co_host' })
        .eq('meeting_id', meeting.id)
        .eq('user_id', target_user_id);
      io?.to(`meeting:${meeting.id}`).emit('meeting:participants-changed', { meetingId: meeting.id });
    }

    res.json({ success: true, action, target_user_id });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/leave', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { meeting } = await assertMeetingMember(req.params.id, req.user.id);
    const nowIso = new Date().toISOString();

    await supabase
      .from('meeting_participants')
      .update({ status: 'left', left_at: nowIso })
      .eq('meeting_id', meeting.id)
      .eq('user_id', req.user.id);

    const io = req.app.get('io');
    io?.to(`meeting:${meeting.id}`).emit('meeting:participants-changed', { meetingId: meeting.id });

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/end', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { meeting, isHost } = await assertMeetingMember(req.params.id, req.user.id);
    if (!isHost) {
      throw new HttpError(403, 'HOST_ONLY', 'Only the host can end this meeting for all participants.');
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const startMs = meeting.started_at ? new Date(meeting.started_at).getTime() : new Date(meeting.created_at).getTime();
    const durationSeconds = Math.max(1, Math.round((now.getTime() - startMs) / 1000));

    const { data: endedMeeting, error } = await supabase
      .from('meetings')
      .update({
        status: 'ended',
        ended_at: nowIso,
        duration_seconds: durationSeconds
      })
      .eq('id', meeting.id)
      .select('*')
      .single();

    if (error) throw new HttpError(500, 'MEETING_END_FAILED', error.message);

    await supabase
      .from('meeting_participants')
      .update({ status: 'left', left_at: nowIso })
      .eq('meeting_id', meeting.id)
      .eq('status', 'admitted');

    const io = req.app.get('io');
    io?.to(`meeting:${meeting.id}`).emit('meeting:ended', {
      meetingId: meeting.id,
      endedAt: nowIso,
      durationSeconds
    });

    res.json({ meeting: endedMeeting });
  } catch (err) {
    next(err);
  }
});

export default router;
