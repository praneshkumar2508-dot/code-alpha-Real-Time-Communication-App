import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError, requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { assertMeetingMember } from '../services/meeting.service.js';

const router = Router();

const strokeSchema = z.object({
  id: z.string().max(80).optional(),
  tool: z.enum(['pen', 'eraser', 'rect', 'circle', 'line', 'text']),
  color: z.string().max(32),
  size: z.number().min(1).max(40),
  points: z.array(z.object({ x: z.number(), y: z.number() })).max(5000).optional(),
  start: z.object({ x: z.number(), y: z.number() }).optional(),
  end: z.object({ x: z.number(), y: z.number() }).optional(),
  text: z.string().max(500).optional()
});

const saveWhiteboardSchema = z.object({
  strokes: z.array(strokeSchema).max(3000),
  snapshotDataUrl: z.string().max(3_000_000).optional()
});

router.get('/:id/whiteboard', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    await assertMeetingMember(req.params.id, req.user.id);

    const { data, error } = await supabase
      .from('whiteboard_sessions')
      .select('*')
      .eq('meeting_id', req.params.id)
      .maybeSingle();

    if (error) throw new HttpError(500, 'WHITEBOARD_FETCH_FAILED', error.message);

    let snapshotUrl = null;
    if (data?.snapshot_storage_path) {
      const { data: signed } = await supabase.storage
        .from(env.storageBucket)
        .createSignedUrl(data.snapshot_storage_path, 300);
      snapshotUrl = signed?.signedUrl || null;
    }

    res.json({
      whiteboard: data || { meeting_id: req.params.id, strokes_json: [] },
      snapshotUrl
    });
  } catch (err) {
    next(err);
  }
});

router.put('/:id/whiteboard', requireAuth, validateBody(saveWhiteboardSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    await assertMeetingMember(req.params.id, req.user.id);

    let snapshotPath = undefined;
    if (req.body.snapshotDataUrl && req.body.snapshotDataUrl.startsWith('data:image/png;base64,')) {
      const base64Data = req.body.snapshotDataUrl.replace(/^data:image\/png;base64,/, '');
      const buffer = Buffer.from(base64Data, 'base64');
      const targetPath = `${req.params.id}/whiteboard-snapshot.png`;
      const { error: uploadErr } = await supabase.storage
        .from(env.storageBucket)
        .upload(targetPath, buffer, {
          contentType: 'image/png',
          upsert: true
        });
      if (!uploadErr) {
        snapshotPath = targetPath;
      }
    }

    const payload = {
      meeting_id: req.params.id,
      strokes_json: req.body.strokes,
      updated_by: req.user.id,
      ...(snapshotPath ? { snapshot_storage_path: snapshotPath } : {})
    };

    const { data, error } = await supabase
      .from('whiteboard_sessions')
      .upsert(payload, { onConflict: 'meeting_id' })
      .select('*')
      .single();

    if (error) throw new HttpError(500, 'WHITEBOARD_SAVE_FAILED', error.message);

    let snapshotUrl = null;
    if (data?.snapshot_storage_path) {
      const { data: signed } = await supabase.storage
        .from(env.storageBucket)
        .createSignedUrl(data.snapshot_storage_path, 300);
      snapshotUrl = signed?.signedUrl || null;
    }

    res.json({ whiteboard: data, snapshotUrl });
  } catch (err) {
    next(err);
  }
});

export default router;
