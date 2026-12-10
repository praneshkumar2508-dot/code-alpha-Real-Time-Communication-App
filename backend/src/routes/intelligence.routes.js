import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError, requireAuth } from '../middleware/auth.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import { generateMeetingIntelligence } from '../services/ai.service.js';
import { assertMeetingMember } from '../services/meeting.service.js';
import {
  SUPPORTED_LANGUAGES,
  isTranslationConfigured,
  translateText
} from '../services/translation.service.js';

const router = Router();

const consentSchema = z.object({
  transcription_consent: z.boolean()
});

const toggleTranscriptionSchema = z.object({
  transcription_enabled: z.boolean()
});

const transcriptSegmentSchema = z.object({
  text: z.string().trim().min(1).max(2000),
  speaker_name: z.string().trim().min(1).max(80).optional(),
  is_bookmarked: z.boolean().optional().default(false),
  timestamp_ms: z.number().int().min(0).optional().default(0)
});

const noteSchema = z.object({
  content: z.string().trim().min(1).max(3000),
  is_bookmark: z.boolean().optional().default(false)
});

const updateActionItemSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  suggested_owner: z.string().trim().max(120).optional(),
  suggested_deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  status: z.enum(['suggested', 'approved', 'dismissed']).optional(),
  teamflow_assignee_id: z.string().max(100).nullable().optional()
});

const updateDecisionSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(1500).optional(),
  rationale: z.string().trim().max(1500).optional(),
  responsible_person: z.string().trim().max(120).optional(),
  decision_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.enum(['suggested', 'confirmed']).optional()
});

const createDecisionSchema = z.object({
  title: z.string().trim().min(2, 'Decision title must be at least 2 characters.').max(200),
  description: z.string().trim().max(1500).optional().default(''),
  rationale: z.string().trim().max(1500).optional().default(''),
  decided_by: z.string().trim().max(120).optional().default(''),
  responsible_person: z.string().trim().max(120).optional().default(''),
  decision_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.enum(['suggested', 'confirmed']).optional().default('confirmed')
});

const translateSchema = z.object({
  text: z.string().trim().min(1, 'Text is required.').max(2000),
  sourceLang: z.string().trim().min(2).max(10),
  targetLang: z.string().trim().min(2).max(10)
});

const subtitleUtteranceSchema = z.object({
  text: z.string().trim().min(1, 'Speech text is required.').max(2000),
  sourceLang: z.string().trim().min(2).max(10).default('en'),
  targetLang: z.string().trim().min(2).max(10).default('en'),
  persist: z.boolean().optional().default(false),
  timestamp_ms: z.number().int().min(0).optional().default(0)
});

router.get('/languages', requireAuth, (_req, res) => {
  res.json({
    languages: SUPPORTED_LANGUAGES,
    translationConfigured: isTranslationConfigured()
  });
});

router.patch('/:id/consent', requireAuth, validateBody(consentSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { meeting } = await assertMeetingMember(req.params.id, req.user.id);

    const { data, error } = await supabase
      .from('meeting_participants')
      .update({ transcription_consent: req.body.transcription_consent })
      .eq('meeting_id', meeting.id)
      .eq('user_id', req.user.id)
      .select('*')
      .single();

    if (error) throw new HttpError(400, 'CONSENT_UPDATE_FAILED', error.message);

    const io = req.app.get('io');
    io?.to(`meeting:${meeting.id}`).emit('intel:consent-updated', {
      userId: req.user.id,
      transcription_consent: data.transcription_consent
    });

    res.json({ participant: data });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/transcription', requireAuth, validateBody(toggleTranscriptionSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { meeting, isHost } = await assertMeetingMember(req.params.id, req.user.id);
    if (!isHost) {
      throw new HttpError(403, 'HOST_ONLY', 'Only the host can enable or disable meeting transcription.');
    }

    const { data, error } = await supabase
      .from('meetings')
      .update({ transcription_enabled: req.body.transcription_enabled })
      .eq('id', meeting.id)
      .select('*')
      .single();

    if (error) throw new HttpError(400, 'TRANSCRIPTION_TOGGLE_FAILED', error.message);

    const io = req.app.get('io');
    io?.to(`meeting:${meeting.id}`).emit('intel:transcription-toggled', {
      transcription_enabled: data.transcription_enabled
    });

    res.json({ meeting: data });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/intelligence', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { meeting, participant, isHost } = await assertMeetingMember(req.params.id, req.user.id);

    const [
      { data: transcripts },
      { data: notes },
      { data: summary },
      { data: decisions },
      { data: actionItems },
      { data: externalTasks },
      { data: participants }
    ] = await Promise.all([
      supabase.from('transcript_segments').select('*').eq('meeting_id', meeting.id).order('created_at', { ascending: true }),
      supabase.from('meeting_notes').select('*').eq('meeting_id', meeting.id).order('created_at', { ascending: true }),
      supabase.from('meeting_summaries').select('*').eq('meeting_id', meeting.id).maybeSingle(),
      supabase.from('meeting_decisions').select('*').eq('meeting_id', meeting.id).order('created_at', { ascending: true }),
      supabase.from('action_items').select('*').eq('meeting_id', meeting.id).order('created_at', { ascending: true }),
      supabase.from('external_task_references').select('*').eq('meeting_id', meeting.id).order('created_at', { ascending: true }),
      supabase.from('meeting_participants').select('user_id, display_name, role, transcription_consent').eq('meeting_id', meeting.id)
    ]);

    res.json({
      meeting,
      isHost,
      currentParticipant: participant,
      participants: participants || [],
      transcripts: transcripts || [],
      notes: notes || [],
      summary: summary || null,
      decisions: decisions || [],
      actionItems: actionItems || [],
      externalTasks: externalTasks || []
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/transcript', requireAuth, validateBody(transcriptSegmentSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { meeting, participant } = await assertMeetingMember(req.params.id, req.user.id);

    if (!meeting.transcription_enabled) {
      throw new HttpError(403, 'TRANSCRIPTION_DISABLED', 'Host has not enabled transcription for this meeting.');
    }
    if (meeting.recording_consent_required && !participant?.transcription_consent) {
      throw new HttpError(403, 'CONSENT_REQUIRED', 'Grant transcription consent before recording transcript lines.');
    }

    const speakerName =
      req.body.speaker_name || participant?.display_name || req.profile?.display_name || 'Speaker';

    const { data: segment, error } = await supabase
      .from('transcript_segments')
      .insert({
        meeting_id: meeting.id,
        speaker_id: req.user.id,
        speaker_name: speakerName,
        text: req.body.text,
        is_bookmarked: req.body.is_bookmarked,
        timestamp_ms: req.body.timestamp_ms
      })
      .select('*')
      .single();

    if (error) throw new HttpError(500, 'TRANSCRIPT_SAVE_FAILED', error.message);

    const io = req.app.get('io');
    io?.to(`meeting:${meeting.id}`).emit('intel:transcript', segment);

    res.status(201).json({ segment });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/notes', requireAuth, validateBody(noteSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { meeting, participant } = await assertMeetingMember(req.params.id, req.user.id);
    const authorName = participant?.display_name || req.profile?.display_name || 'Participant';

    const { data: note, error } = await supabase
      .from('meeting_notes')
      .insert({
        meeting_id: meeting.id,
        author_id: req.user.id,
        author_name: authorName,
        content: req.body.content,
        is_bookmark: req.body.is_bookmark
      })
      .select('*')
      .single();

    if (error) throw new HttpError(500, 'NOTE_SAVE_FAILED', error.message);

    const io = req.app.get('io');
    io?.to(`meeting:${meeting.id}`).emit('intel:note', note);

    res.status(201).json({ note });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/intelligence/generate', requireAuth, aiLimiter, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { meeting } = await assertMeetingMember(req.params.id, req.user.id);

    const [{ data: transcripts }, { data: notes }, { data: chatMessages }, { data: participants }] =
      await Promise.all([
        supabase.from('transcript_segments').select('*').eq('meeting_id', meeting.id).order('created_at', { ascending: true }),
        supabase.from('meeting_notes').select('*').eq('meeting_id', meeting.id).order('created_at', { ascending: true }),
        supabase.from('chat_messages').select('*').eq('meeting_id', meeting.id).order('created_at', { ascending: true }),
        supabase.from('meeting_participants').select('display_name').eq('meeting_id', meeting.id)
      ]);

    const result = await generateMeetingIntelligence({
      meeting,
      transcripts: transcripts || [],
      notes: notes || [],
      chatMessages: chatMessages || [],
      participants: participants || []
    });

    const { data: summary, error: sumErr } = await supabase
      .from('meeting_summaries')
      .upsert(
        {
          meeting_id: meeting.id,
          summary_text: result.summary_text,
          key_points: result.key_points,
          model_used: result.model_used,
          generated_by: req.user.id
        },
        { onConflict: 'meeting_id' }
      )
      .select('*')
      .single();

    if (sumErr) throw new HttpError(500, 'SUMMARY_SAVE_FAILED', sumErr.message);

    // Replace unconfirmed AI suggestions while preserving confirmed/approved/pushed items
    await supabase
      .from('meeting_decisions')
      .delete()
      .eq('meeting_id', meeting.id)
      .eq('source', 'ai_suggested')
      .eq('status', 'suggested');

    await supabase
      .from('action_items')
      .delete()
      .eq('meeting_id', meeting.id)
      .eq('status', 'suggested');

    if (result.decisions.length > 0) {
      await supabase.from('meeting_decisions').insert(
        result.decisions.map((d) => ({
          meeting_id: meeting.id,
          title: String(d.title || 'Decision').slice(0, 200),
          rationale: String(d.rationale || '').slice(0, 1500),
          decided_by: String(d.decided_by || '').slice(0, 120),
          source: 'ai_suggested',
          status: 'suggested',
          created_by: req.user.id
        }))
      );
    }

    if (result.action_items.length > 0) {
      const validPriorities = new Set(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
      await supabase.from('action_items').insert(
        result.action_items.map((a) => ({
          meeting_id: meeting.id,
          title: String(a.title || 'Action item').slice(0, 200),
          description: String(a.description || '').slice(0, 2000),
          suggested_owner: String(a.suggested_owner || '').slice(0, 120),
          suggested_deadline:
            a.suggested_deadline && /^\d{4}-\d{2}-\d{2}$/.test(a.suggested_deadline)
              ? a.suggested_deadline
              : null,
          priority: validPriorities.has(String(a.priority).toUpperCase())
            ? String(a.priority).toUpperCase()
            : 'MEDIUM',
          status: 'suggested',
          created_by: req.user.id
        }))
      );
    }

    const [{ data: decisions }, { data: actionItems }] = await Promise.all([
      supabase.from('meeting_decisions').select('*').eq('meeting_id', meeting.id).order('created_at', { ascending: true }),
      supabase.from('action_items').select('*').eq('meeting_id', meeting.id).order('created_at', { ascending: true })
    ]);

    res.json({
      summary,
      decisions: decisions || [],
      actionItems: actionItems || []
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/decisions', requireAuth, validateBody(createDecisionSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { participant } = await assertMeetingMember(req.params.id, req.user.id);
    const defaultActor = participant?.display_name || req.profile?.display_name || req.user.email || 'Team';

    const { data, error } = await supabase
      .from('meeting_decisions')
      .insert({
        meeting_id: req.params.id,
        title: req.body.title,
        description: req.body.description,
        rationale: req.body.rationale,
        decided_by: req.body.decided_by || defaultActor,
        responsible_person: req.body.responsible_person || defaultActor,
        decision_date: req.body.decision_date || new Date().toISOString().slice(0, 10),
        source: 'manual',
        status: req.body.status,
        created_by: req.user.id
      })
      .select('*')
      .single();

    if (error) throw new HttpError(400, 'DECISION_CREATE_FAILED', error.message);
    res.status(201).json({ decision: data });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/translate', requireAuth, validateBody(translateSchema), async (req, res, next) => {
  try {
    await assertMeetingMember(req.params.id, req.user.id);
    const result = await translateText({
      text: req.body.text,
      sourceLang: req.body.sourceLang,
      targetLang: req.body.targetLang
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/subtitles', requireAuth, validateBody(subtitleUtteranceSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { meeting, participant } = await assertMeetingMember(req.params.id, req.user.id);
    const speakerName = participant?.display_name || req.profile?.display_name || req.user.email || 'Speaker';

    let translatedText = null;
    let translationProvider = null;
    let translationError = null;

    try {
      const translated = await translateText({
        text: req.body.text,
        sourceLang: req.body.sourceLang,
        targetLang: req.body.targetLang
      });
      translatedText = translated.translatedText;
      translationProvider = translated.provider;
    } catch (err) {
      // Preserve original transcription even when translation credentials are missing or upstream fails
      translationError = {
        code: err.code || 'TRANSLATION_FAILED',
        message: err.message
      };
    }

    const canPersistTranscript =
      req.body.persist === true &&
      meeting.transcription_enabled &&
      (!meeting.recording_consent_required || Boolean(participant?.transcription_consent));

    let savedSegment = null;
    if (canPersistTranscript) {
      const { data: seg } = await supabase
        .from('transcript_segments')
        .insert({
          meeting_id: meeting.id,
          speaker_id: req.user.id,
          speaker_name: speakerName,
          text: req.body.text,
          source_lang: req.body.sourceLang,
          target_lang: req.body.targetLang,
          translated_text: translatedText,
          is_bookmarked: false,
          timestamp_ms: req.body.timestamp_ms
        })
        .select('*')
        .single();
      if (seg) {
        savedSegment = seg;
        req.app.get('io')?.to(`meeting:${meeting.id}`).emit('intel:transcript', seg);
      }
    }

    const utterance = {
      id: savedSegment?.id || crypto.randomUUID(),
      meetingId: meeting.id,
      speakerId: req.user.id,
      speakerName,
      originalText: req.body.text,
      sourceLang: req.body.sourceLang,
      translations: translatedText ? { [req.body.targetLang]: translatedText } : {},
      provider: translationProvider,
      translationError,
      timestamp_ms: req.body.timestamp_ms,
      createdAt: savedSegment?.created_at || new Date().toISOString()
    };

    req.app.get('io')?.to(`meeting:${meeting.id}`).emit('subtitle:utterance', utterance);

    res.status(201).json({
      utterance,
      persistedToTranscript: Boolean(savedSegment)
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/decisions/:decisionId', requireAuth, validateBody(updateDecisionSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    await assertMeetingMember(req.params.id, req.user.id);

    const { data, error } = await supabase
      .from('meeting_decisions')
      .update(req.body)
      .eq('id', req.params.decisionId)
      .eq('meeting_id', req.params.id)
      .select('*')
      .single();

    if (error) throw new HttpError(404, 'DECISION_NOT_FOUND', 'Decision not found.');
    res.json({ decision: data });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/action-items/:itemId', requireAuth, validateBody(updateActionItemSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    await assertMeetingMember(req.params.id, req.user.id);

    const { data: existing } = await supabase
      .from('action_items')
      .select('status')
      .eq('id', req.params.itemId)
      .eq('meeting_id', req.params.id)
      .maybeSingle();

    if (!existing) {
      throw new HttpError(404, 'ACTION_ITEM_NOT_FOUND', 'Action item not found.');
    }
    if (existing.status === 'pushed') {
      throw new HttpError(409, 'ALREADY_PUSHED', 'This action item was already pushed to TeamFlow AI.');
    }

    const { data, error } = await supabase
      .from('action_items')
      .update(req.body)
      .eq('id', req.params.itemId)
      .eq('meeting_id', req.params.id)
      .select('*')
      .single();

    if (error) throw new HttpError(400, 'ACTION_ITEM_UPDATE_FAILED', error.message);
    res.json({ actionItem: data });
  } catch (err) {
    next(err);
  }
});

export default router;
