import crypto from 'node:crypto';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { env } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError, requireAuth } from '../middleware/auth.js';
import { uploadLimiter } from '../middleware/rateLimit.js';
import { assertMeetingMember } from '../services/meeting.service.js';

const router = Router();

export const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

export const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip'
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1
  },
  fileFilter(_req, file, cb) {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(
        new HttpError(
          400,
          'UNSUPPORTED_FILE_TYPE',
          `File type ${file.mimetype} is not allowed. Supported types: images, PDF, text, CSV, JSON, Office docs, ZIP.`
        )
      );
    }
    return cb(null, true);
  }
});

export function sanitizeFilename(original) {
  const base = path.basename(String(original || 'file')).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 120) || 'shared-file';
}

router.get('/:id/files', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    await assertMeetingMember(req.params.id, req.user.id);

    const { data, error } = await supabase
      .from('shared_files')
      .select('*')
      .eq('meeting_id', req.params.id)
      .order('created_at', { ascending: false });

    if (error) throw new HttpError(500, 'FILES_LIST_FAILED', error.message);
    res.json({ files: data || [] });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/files', requireAuth, uploadLimiter, upload.single('file'), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { meeting, participant } = await assertMeetingMember(req.params.id, req.user.id);
    if (meeting.status === 'ended') {
      throw new HttpError(409, 'MEETING_ENDED', 'Cannot upload files to an ended meeting.');
    }

    if (!req.file) {
      throw new HttpError(400, 'FILE_REQUIRED', 'Please select a file to upload.');
    }

    const safeName = sanitizeFilename(req.file.originalname);
    const storagePath = `${meeting.id}/${crypto.randomUUID()}-${safeName}`;

    const { error: uploadErr } = await supabase.storage
      .from(env.storageBucket)
      .upload(storagePath, req.file.buffer, {
        contentType: req.file.mimetype,
        upsert: false
      });

    if (uploadErr) {
      throw new HttpError(500, 'STORAGE_UPLOAD_FAILED', uploadErr.message);
    }

    const uploaderName = participant?.display_name || req.profile?.display_name || req.user.email || 'Participant';

    const { data: fileRecord, error: dbErr } = await supabase
      .from('shared_files')
      .insert({
        meeting_id: meeting.id,
        uploader_id: req.user.id,
        uploader_name: uploaderName,
        file_name: safeName,
        mime_type: req.file.mimetype,
        file_size: req.file.size,
        storage_path: storagePath
      })
      .select('*')
      .single();

    if (dbErr) {
      await supabase.storage.from(env.storageBucket).remove([storagePath]).catch(() => {});
      throw new HttpError(500, 'FILE_RECORD_FAILED', dbErr.message);
    }

    const io = req.app.get('io');
    io?.to(`meeting:${meeting.id}`).emit('files:added', fileRecord);

    res.status(201).json({ file: fileRecord });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/files/:fileId/download', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    await assertMeetingMember(req.params.id, req.user.id);

    const { data: fileRecord, error } = await supabase
      .from('shared_files')
      .select('*')
      .eq('id', req.params.fileId)
      .eq('meeting_id', req.params.id)
      .maybeSingle();

    if (error) throw new HttpError(500, 'FILE_LOOKUP_FAILED', error.message);
    if (!fileRecord) throw new HttpError(404, 'FILE_NOT_FOUND', 'File not found in this meeting.');

    const { data: signed, error: signErr } = await supabase.storage
      .from(env.storageBucket)
      .createSignedUrl(fileRecord.storage_path, 120, {
        download: fileRecord.file_name
      });

    if (signErr || !signed?.signedUrl) {
      throw new HttpError(500, 'SIGNED_URL_FAILED', signErr?.message || 'Unable to generate download URL.');
    }

    res.json({
      downloadUrl: signed.signedUrl,
      fileName: fileRecord.file_name,
      expiresInSeconds: 120
    });
  } catch (err) {
    next(err);
  }
});

export default router;
