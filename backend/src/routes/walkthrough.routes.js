import { Router } from 'express';
import { z } from 'zod';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError, requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { generateMeetingIntelligence } from '../services/ai.service.js';
import { createUniqueMeetingCode } from '../services/meeting.service.js';
import { mapMigrationError } from './projects.routes.js';

const router = Router();

const WALKTHROUGH_KEY = 'campus-connect-ai';

export const DEFAULT_CAMPUS_CONNECT_PROJECT = {
  name: 'Campus Connect AI',
  description:
    'An AI-powered campus platform that helps students access campus information, manage events, communicate, and discover relevant opportunities.',
  sampleMembers: [
    {
      member_name: 'Maya Lin (Sample)',
      member_email: 'maya.sample@campusconnect.example',
      role: 'Frontend Lead'
    },
    {
      member_name: 'Arjun Patel (Sample)',
      member_email: 'arjun.sample@campusconnect.example',
      role: 'Backend Engineer'
    },
    {
      member_name: 'Priya Nair (Sample)',
      member_email: 'priya.sample@campusconnect.example',
      role: 'Database Architect'
    }
  ],
  topics: [
    {
      key: 'student-registration',
      title: '1. Student Registration',
      prompt: 'Onboarding flow, university email verification, profile setup, and student ID mapping.'
    },
    {
      key: 'campus-events',
      title: '2. Campus Event Management',
      prompt: 'Event discovery, RSVP tracking, organizer approvals, and calendar reminders.'
    },
    {
      key: 'student-communication',
      title: '3. Student Communication',
      prompt: 'Club channels, announcement feeds, and peer study room messaging.'
    },
    {
      key: 'ai-recommendations',
      title: '4. AI-Based Recommendations',
      prompt: 'Personalized club, workshop, and internship matching grounded in student interests.'
    }
  ]
};

const startSchema = z.object({
  restart: z.boolean().optional().default(false)
});

const stepSchema = z.object({
  current_step: z.number().int().min(1).max(8),
  status: z.enum(['in_progress', 'completed']).optional()
});

const setupProjectSchema = z.object({
  name: z.string().trim().min(2).max(140).default(DEFAULT_CAMPUS_CONNECT_PROJECT.name),
  description: z.string().trim().max(2000).default(DEFAULT_CAMPUS_CONNECT_PROJECT.description),
  members: z
    .array(
      z.object({
        member_name: z.string().trim().min(2).max(100),
        member_email: z.string().trim().max(254).optional().default(''),
        role: z.string().trim().min(2).max(80)
      })
    )
    .min(1)
    .max(10)
    .optional()
});

async function loadWalkthroughBundle(userId) {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');

  const { data: progress, error: progErr } = await supabase
    .from('walkthrough_progress')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (progErr) throw mapMigrationError(progErr, 'WALKTHROUGH_STATE_FAILED', progErr.message);

  const effectiveProgress = progress || {
    user_id: userId,
    status: 'not_started',
    current_step: 1,
    project_id: null,
    planning_meeting_id: null,
    followup_meeting_id: null
  };

  let project = null;
  let members = [];
  let tasks = [];
  if (effectiveProgress.project_id) {
    const [{ data: proj }, { data: mems }, { data: tks }] = await Promise.all([
      supabase.from('vyra_projects').select('*').eq('id', effectiveProgress.project_id).maybeSingle(),
      supabase.from('vyra_project_members').select('*').eq('project_id', effectiveProgress.project_id).order('created_at', { ascending: true }),
      supabase.from('vyra_project_tasks').select('*').eq('project_id', effectiveProgress.project_id).order('created_at', { ascending: true })
    ]);
    project = proj || null;
    members = mems || [];
    tasks = tks || [];
  }

  let planningMeeting = null;
  let planningNotes = [];
  let planningDecisions = [];
  let planningSummary = null;
  if (effectiveProgress.planning_meeting_id) {
    const [{ data: m }, { data: notes }, { data: decs }, { data: sum }] = await Promise.all([
      supabase.from('meetings').select('*').eq('id', effectiveProgress.planning_meeting_id).maybeSingle(),
      supabase.from('meeting_notes').select('*').eq('meeting_id', effectiveProgress.planning_meeting_id).order('created_at', { ascending: true }),
      supabase.from('meeting_decisions').select('*').eq('meeting_id', effectiveProgress.planning_meeting_id).order('created_at', { ascending: true }),
      supabase.from('meeting_summaries').select('*').eq('meeting_id', effectiveProgress.planning_meeting_id).maybeSingle()
    ]);
    planningMeeting = m || null;
    planningNotes = notes || [];
    planningDecisions = decs || [];
    planningSummary = sum || null;
  }

  let followupMeeting = null;
  let followupNotes = [];
  let followupDecisions = [];
  if (effectiveProgress.followup_meeting_id) {
    const [{ data: fm }, { data: fnotes }, { data: fdecs }] = await Promise.all([
      supabase.from('meetings').select('*').eq('id', effectiveProgress.followup_meeting_id).maybeSingle(),
      supabase.from('meeting_notes').select('*').eq('meeting_id', effectiveProgress.followup_meeting_id).order('created_at', { ascending: true }),
      supabase.from('meeting_decisions').select('*').eq('meeting_id', effectiveProgress.followup_meeting_id).order('created_at', { ascending: true })
    ]);
    followupMeeting = fm || null;
    followupNotes = fnotes || [];
    followupDecisions = fdecs || [];
  }

  return {
    progress: effectiveProgress,
    defaults: DEFAULT_CAMPUS_CONNECT_PROJECT,
    project,
    members,
    tasks,
    planningMeeting,
    planningNotes,
    planningDecisions,
    planningSummary,
    followupMeeting,
    followupNotes,
    followupDecisions
  };
}

router.get('/state', requireAuth, async (req, res, next) => {
  try {
    const bundle = await loadWalkthroughBundle(req.user.id);
    res.json(bundle);
  } catch (err) {
    next(err);
  }
});

router.post('/dismiss', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');

    const { data: existing } = await supabase
      .from('walkthrough_progress')
      .select('status')
      .eq('user_id', req.user.id)
      .maybeSingle();

    if (existing?.status === 'completed') {
      return res.json({ status: 'completed' });
    }

    const { error } = await supabase.from('walkthrough_progress').upsert(
      {
        user_id: req.user.id,
        status: 'dismissed',
        current_step: 1
      },
      { onConflict: 'user_id' }
    );

    if (error) throw mapMigrationError(error, 'WALKTHROUGH_DISMISS_FAILED', error.message);
    return res.json({ status: 'dismissed' });
  } catch (err) {
    return next(err);
  }
});

router.post('/start', requireAuth, validateBody(startSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');

    const { data: existingProj, error: findErr } = await supabase
      .from('vyra_projects')
      .select('*')
      .eq('owner_id', req.user.id)
      .eq('walkthrough_key', WALKTHROUGH_KEY)
      .maybeSingle();

    if (findErr) throw mapMigrationError(findErr, 'WALKTHROUGH_START_FAILED', findErr.message);

    if (req.body.restart && existingProj) {
      // Cleanly reset existing walkthrough artifacts without creating duplicate sample projects
      await supabase
        .from('meetings')
        .delete()
        .eq('host_id', req.user.id)
        .eq('project_id', existingProj.id)
        .eq('is_walkthrough', true);
      await supabase.from('vyra_project_tasks').delete().eq('project_id', existingProj.id);
      await supabase.from('vyra_project_members').delete().eq('project_id', existingProj.id);
      await supabase
        .from('vyra_projects')
        .update({
          name: DEFAULT_CAMPUS_CONNECT_PROJECT.name,
          description: DEFAULT_CAMPUS_CONNECT_PROJECT.description,
          status: 'active'
        })
        .eq('id', existingProj.id);

      await supabase.from('walkthrough_progress').upsert(
        {
          user_id: req.user.id,
          status: 'in_progress',
          current_step: 1,
          project_id: existingProj.id,
          planning_meeting_id: null,
          followup_meeting_id: null,
          completed_at: null
        },
        { onConflict: 'user_id' }
      );
    } else {
      const { data: currentProg } = await supabase
        .from('walkthrough_progress')
        .select('*')
        .eq('user_id', req.user.id)
        .maybeSingle();

      await supabase.from('walkthrough_progress').upsert(
        {
          user_id: req.user.id,
          status: currentProg?.status === 'completed' ? 'completed' : 'in_progress',
          current_step: currentProg?.current_step || 1,
          project_id: currentProg?.project_id || existingProj?.id || null,
          planning_meeting_id: currentProg?.planning_meeting_id || null,
          followup_meeting_id: currentProg?.followup_meeting_id || null
        },
        { onConflict: 'user_id' }
      );
    }

    const bundle = await loadWalkthroughBundle(req.user.id);
    res.json(bundle);
  } catch (err) {
    next(err);
  }
});

router.patch('/step', requireAuth, validateBody(stepSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');

    const patch = {
      user_id: req.user.id,
      current_step: req.body.current_step,
      ...(req.body.status ? { status: req.body.status } : {}),
      ...(req.body.status === 'completed' ? { completed_at: new Date().toISOString() } : {})
    };

    const { error } = await supabase.from('walkthrough_progress').upsert(patch, { onConflict: 'user_id' });
    if (error) throw mapMigrationError(error, 'WALKTHROUGH_STEP_FAILED', error.message);

    const bundle = await loadWalkthroughBundle(req.user.id);
    res.json(bundle);
  } catch (err) {
    next(err);
  }
});

router.post('/setup-project', requireAuth, validateBody(setupProjectSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');

    const { data: existingProj, error: lookupErr } = await supabase
      .from('vyra_projects')
      .select('*')
      .eq('owner_id', req.user.id)
      .eq('walkthrough_key', WALKTHROUGH_KEY)
      .maybeSingle();

    if (lookupErr) throw mapMigrationError(lookupErr, 'WALKTHROUGH_PROJECT_FAILED', lookupErr.message);

    let project = null;
    if (existingProj) {
      const { data: updatedProj, error: updateErr } = await supabase
        .from('vyra_projects')
        .update({
          name: req.body.name,
          description: req.body.description,
          is_walkthrough: true,
          status: 'active'
        })
        .eq('id', existingProj.id)
        .select('*')
        .single();
      if (updateErr) throw mapMigrationError(updateErr, 'WALKTHROUGH_PROJECT_FAILED', updateErr.message);
      project = updatedProj;
    } else {
      const { data: insertedProj, error: insertErr } = await supabase
        .from('vyra_projects')
        .insert({
          owner_id: req.user.id,
          name: req.body.name,
          description: req.body.description,
          is_walkthrough: true,
          walkthrough_key: WALKTHROUGH_KEY,
          status: 'active'
        })
        .select('*')
        .single();
      if (insertErr) throw mapMigrationError(insertErr, 'WALKTHROUGH_PROJECT_FAILED', insertErr.message);
      project = insertedProj;
    }

    const { data: existingMembers } = await supabase
      .from('vyra_project_members')
      .select('*')
      .eq('project_id', project.id);

    if (!existingMembers || existingMembers.length === 0) {
      const ownerName = req.profile?.display_name || req.user.email || 'You (Project Manager)';
      const ownerRow = {
        project_id: project.id,
        user_id: req.user.id,
        member_name: ownerName,
        member_email: req.profile?.email || req.user.email || '',
        role: 'Project Manager',
        is_sample: false
      };

      const sampleInput = req.body.members || DEFAULT_CAMPUS_CONNECT_PROJECT.sampleMembers;
      const sampleRows = sampleInput.map((m) => ({
        project_id: project.id,
        user_id: null,
        member_name: m.member_name,
        member_email: m.member_email || '',
        role: m.role,
        is_sample: true
      }));

      await supabase.from('vyra_project_members').insert([ownerRow, ...sampleRows]);
    }

    await supabase.from('walkthrough_progress').upsert(
      {
        user_id: req.user.id,
        status: 'in_progress',
        current_step: 2,
        project_id: project.id
      },
      { onConflict: 'user_id' }
    );

    const bundle = await loadWalkthroughBundle(req.user.id);
    res.status(201).json(bundle);
  } catch (err) {
    next(err);
  }
});

router.post('/planning-meeting', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');

    const bundle = await loadWalkthroughBundle(req.user.id);
    if (!bundle.project) {
      throw new HttpError(400, 'PROJECT_REQUIRED', 'Create the Campus Connect AI project first.');
    }

    if (bundle.planningMeeting) {
      return res.json(bundle);
    }

    const meetingCode = await createUniqueMeetingCode();
    const nowIso = new Date().toISOString();
    const agendaText = DEFAULT_CAMPUS_CONNECT_PROJECT.topics
      .map((t) => `${t.title}: ${t.prompt}`)
      .join('\n');

    const { data: meeting, error: meetErr } = await supabase
      .from('meetings')
      .insert({
        meeting_code: meetingCode,
        title: 'Campus Connect AI — Project Planning Meeting',
        description: 'End-to-end project planning, module prioritization, decisions, and sprint task assignment.',
        agenda: agendaText,
        host_id: req.user.id,
        access_type: 'link',
        status: 'active',
        scheduled_for: nowIso,
        started_at: nowIso,
        transcription_enabled: true,
        recording_consent_required: true,
        project_id: bundle.project.id,
        is_walkthrough: true
      })
      .select('*')
      .single();

    if (meetErr) throw new HttpError(500, 'WALKTHROUGH_MEETING_FAILED', meetErr.message);

    const hostDisplayName = req.profile?.display_name || req.user.email || 'Host';
    await supabase.from('meeting_participants').upsert(
      {
        meeting_id: meeting.id,
        user_id: req.user.id,
        display_name: hostDisplayName,
        role: 'host',
        status: 'admitted',
        transcription_consent: Boolean(req.profile?.transcription_consent_default),
        joined_at: nowIso
      },
      { onConflict: 'meeting_id,user_id' }
    );

    await supabase.from('walkthrough_progress').upsert(
      {
        user_id: req.user.id,
        planning_meeting_id: meeting.id
      },
      { onConflict: 'user_id' }
    );

    const updated = await loadWalkthroughBundle(req.user.id);
    return res.status(201).json(updated);
  } catch (err) {
    return next(err);
  }
});

router.post('/planning-summary', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');

    const bundle = await loadWalkthroughBundle(req.user.id);
    const meeting = bundle.planningMeeting;
    const project = bundle.project;
    if (!meeting || !project) {
      throw new HttpError(400, 'MEETING_REQUIRED', 'Start the planning meeting first.');
    }

    // End the planning meeting if still active
    if (meeting.status !== 'ended') {
      const now = new Date();
      const startMs = meeting.started_at ? new Date(meeting.started_at).getTime() : new Date(meeting.created_at).getTime();
      const durationSeconds = Math.max(1, Math.round((now.getTime() - startMs) / 1000));
      await supabase
        .from('meetings')
        .update({ status: 'ended', ended_at: now.toISOString(), duration_seconds: durationSeconds })
        .eq('id', meeting.id);
    }

    const [{ data: transcripts }, { data: notes }, { data: decisions }, { data: tasks }] = await Promise.all([
      supabase.from('transcript_segments').select('*').eq('meeting_id', meeting.id).order('created_at', { ascending: true }),
      supabase.from('meeting_notes').select('*').eq('meeting_id', meeting.id).order('created_at', { ascending: true }),
      supabase.from('meeting_decisions').select('*').eq('meeting_id', meeting.id).order('created_at', { ascending: true }),
      supabase.from('vyra_project_tasks').select('*').eq('project_id', project.id).order('created_at', { ascending: true })
    ]);

    const confirmedDecisions = decisions || [];
    const assignedTasks = tasks || [];
    const noteItems = notes || [];
    const transcriptItems = transcripts || [];

    // Grounded structured summary strictly built from persisted records (optional AI prose enrichment)
    let aiOverview = '';
    let modelUsed = 'grounded-project-records';
    try {
      const aiResult = await generateMeetingIntelligence({
        meeting,
        transcripts: transcriptItems,
        notes: noteItems,
        chatMessages: [],
        participants: bundle.members.map((m) => ({ display_name: `${m.member_name} (${m.role})` }))
      });
      if (aiResult?.summary_text && aiResult.model_used !== 'extractive-fallback') {
        aiOverview = aiResult.summary_text;
        modelUsed = aiResult.model_used;
      }
    } catch {
      // Keep deterministic grounded summary
    }

    const topicsList = DEFAULT_CAMPUS_CONNECT_PROJECT.topics.map((t) => t.title);
    const discussionPoints = [
      ...noteItems.map((n) => `Note (${n.author_name}): ${n.content}`),
      ...transcriptItems.map((t) => `Transcript (${t.speaker_name}): ${t.text}`)
    ];
    const decisionLines = confirmedDecisions.map(
      (d) =>
        `${d.title} [${d.status}] — Owner: ${d.responsible_person || d.decided_by || 'Team'}${d.decision_date ? ` (${d.decision_date})` : ''}${d.rationale ? ` — Reason: ${d.rationale}` : ''}`
    );
    const taskLines = assignedTasks.map(
      (t) =>
        `${t.title} — Assignee: ${t.assigned_member_name || 'Unassigned'} | Priority: ${t.priority} | Status: ${t.status}${t.due_date ? ` | Due: ${t.due_date}` : ''}`
    );

    const summaryText =
      aiOverview ||
      `${meeting.title} covered ${topicsList.length} core planning topics for ${project.name}, finalized ${confirmedDecisions.length} project decision(s), and assigned ${assignedTasks.length} actionable task(s) across the team.`;

    const keyPoints = [
      `Meeting Purpose: Plan architecture, module priorities, and sprint deliverables for ${project.name}.`,
      `Topics Discussed: ${topicsList.join(', ')}`,
      ...(discussionPoints.length > 0
        ? [`Discussion Highlights (${discussionPoints.length}): ${discussionPoints.slice(0, 4).join(' | ')}`]
        : ['Discussion Highlights: Covered Student Registration, Event Management, Student Communication, and AI Recommendations.']),
      ...(decisionLines.length > 0
        ? [`Finalized Decisions (${decisionLines.length}): ${decisionLines.join(' ; ')}`]
        : ['Finalized Decisions: No decisions recorded yet.']),
      ...(taskLines.length > 0
        ? [`Assigned Tasks (${taskLines.length}): ${taskLines.join(' ; ')}`]
        : ['Assigned Tasks: No tasks assigned yet.']),
      'Next Meeting Action Items: Review completed Student Registration UI, API endpoints, and PostgreSQL schema in the Progress Review Follow-Up.'
    ];

    const { error: sumErr } = await supabase.from('meeting_summaries').upsert(
      {
        meeting_id: meeting.id,
        summary_text: summaryText,
        key_points: keyPoints,
        model_used: modelUsed,
        generated_by: req.user.id
      },
      { onConflict: 'meeting_id' }
    );

    if (sumErr) throw new HttpError(500, 'SUMMARY_SAVE_FAILED', sumErr.message);

    await supabase.from('walkthrough_progress').upsert(
      {
        user_id: req.user.id,
        current_step: 6
      },
      { onConflict: 'user_id' }
    );

    const updated = await loadWalkthroughBundle(req.user.id);
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.post('/followup-meeting', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');

    const bundle = await loadWalkthroughBundle(req.user.id);
    if (!bundle.project) {
      throw new HttpError(400, 'PROJECT_REQUIRED', 'Create the Campus Connect AI project first.');
    }

    if (bundle.followupMeeting) {
      return res.json(bundle);
    }

    const meetingCode = await createUniqueMeetingCode();
    const nowIso = new Date().toISOString();
    const { data: meeting, error: meetErr } = await supabase
      .from('meetings')
      .insert({
        meeting_code: meetingCode,
        title: 'Campus Connect AI — Progress Review Follow-Up',
        description: 'Review Student Registration task progress, unblock dependencies, and capture follow-up decisions.',
        agenda: '1. Review Completed & In-Progress Tasks\n2. Verify Registration API & Schema Integration\n3. Record Next Milestone Decisions',
        host_id: req.user.id,
        access_type: 'link',
        status: 'active',
        scheduled_for: nowIso,
        started_at: nowIso,
        transcription_enabled: true,
        recording_consent_required: true,
        project_id: bundle.project.id,
        is_walkthrough: true
      })
      .select('*')
      .single();

    if (meetErr) throw new HttpError(500, 'WALKTHROUGH_FOLLOWUP_FAILED', meetErr.message);

    const hostDisplayName = req.profile?.display_name || req.user.email || 'Host';
    await supabase.from('meeting_participants').upsert(
      {
        meeting_id: meeting.id,
        user_id: req.user.id,
        display_name: hostDisplayName,
        role: 'host',
        status: 'admitted',
        transcription_consent: Boolean(req.profile?.transcription_consent_default),
        joined_at: nowIso
      },
      { onConflict: 'meeting_id,user_id' }
    );

    await supabase.from('walkthrough_progress').upsert(
      {
        user_id: req.user.id,
        followup_meeting_id: meeting.id,
        current_step: 7
      },
      { onConflict: 'user_id' }
    );

    const updated = await loadWalkthroughBundle(req.user.id);
    return res.status(201).json(updated);
  } catch (err) {
    return next(err);
  }
});

export default router;
