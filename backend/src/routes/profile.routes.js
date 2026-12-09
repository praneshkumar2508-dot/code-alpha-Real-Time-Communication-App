import { Router } from 'express';
import { z } from 'zod';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError, requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();

const updateProfileSchema = z.object({
  display_name: z.string().trim().min(2, 'Display name must be at least 2 characters.').max(80).optional(),
  job_title: z.string().trim().max(100).optional(),
  organization: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(500).optional(),
  avatar_url: z.string().trim().url('Avatar URL must be valid.').max(500).or(z.literal('')).optional(),
  default_mic_on: z.boolean().optional(),
  default_cam_on: z.boolean().optional(),
  transcription_consent_default: z.boolean().optional()
});

router.get('/', requireAuth, (req, res) => {
  res.json({ profile: req.profile });
});

router.patch('/', requireAuth, validateBody(updateProfileSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');
    }

    const updates = { ...req.body };
    if (Object.keys(updates).length === 0) {
      return res.json({ profile: req.profile });
    }

    const { data, error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', req.user.id)
      .select('*')
      .single();

    if (error) {
      throw new HttpError(400, 'PROFILE_UPDATE_FAILED', error.message);
    }

    return res.json({ profile: data });
  } catch (err) {
    return next(err);
  }
});

export default router;
