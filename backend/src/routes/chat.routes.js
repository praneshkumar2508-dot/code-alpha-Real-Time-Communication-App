import { Router } from 'express';
import { z } from 'zod';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError, requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { assertMeetingMember } from '../services/meeting.service.js';

const router = Router();

const sendMessageSchema = z.object({
  content: z.string().trim().min(1, 'Message cannot be empty.').max(2000),
  message_type: z.enum(['text', 'bookmark']).optional().default('text')
});

router.get('/:id/chat', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    await assertMeetingMember(req.params.id, req.user.id);

    const { data, error } = await supabase
      .from('chat_messages')
      .select('*')
      .eq('meeting_id', req.params.id)
      .order('created_at', { ascending: true })
      .limit(300);

    if (error) throw new HttpError(500, 'CHAT_FETCH_FAILED', error.message);
    res.json({ messages: data || [] });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/chat', requireAuth, validateBody(sendMessageSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { meeting, participant } = await assertMeetingMember(req.params.id, req.user.id);
    if (meeting.status === 'ended') {
      throw new HttpError(409, 'MEETING_ENDED', 'Cannot post chat messages to an ended meeting.');
    }

    const senderName = participant?.display_name || req.profile?.display_name || req.user.email || 'Participant';

    const { data: msg, error } = await supabase
      .from('chat_messages')
      .insert({
        meeting_id: meeting.id,
        sender_id: req.user.id,
        sender_name: senderName,
        content: req.body.content,
        message_type: req.body.message_type
      })
      .select('*')
      .single();

    if (error) throw new HttpError(500, 'CHAT_SEND_FAILED', error.message);

    const io = req.app.get('io');
    io?.to(`meeting:${meeting.id}`).emit('chat:message', msg);

    res.status(201).json({ message: msg });
  } catch (err) {
    next(err);
  }
});

export default router;
