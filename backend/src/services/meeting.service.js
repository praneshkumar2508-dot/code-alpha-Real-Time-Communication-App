import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError } from '../middleware/auth.js';
import { generateMeetingCode } from '../utils/crypto.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function normalizeMeetingCode(raw) {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (cleaned.length === 9) {
    return `${cleaned.slice(0, 3)}-${cleaned.slice(3, 6)}-${cleaned.slice(6, 9)}`;
  }
  return String(raw || '').trim().toUpperCase();
}

export async function findMeetingByIdentifier(identifier) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');
  }

  const trimmed = String(identifier || '').trim();
  if (!trimmed) {
    throw new HttpError(400, 'INVALID_MEETING_IDENTIFIER', 'Meeting ID or code is required.');
  }

  let query = supabase.from('meetings').select('*');
  if (UUID_REGEX.test(trimmed)) {
    query = query.eq('id', trimmed);
  } else {
    query = query.eq('meeting_code', normalizeMeetingCode(trimmed));
  }

  const { data: meeting, error } = await query.maybeSingle();
  if (error) {
    throw new HttpError(500, 'MEETING_LOOKUP_FAILED', error.message);
  }
  if (!meeting) {
    throw new HttpError(404, 'MEETING_NOT_FOUND', 'No meeting matched that ID or meeting code.');
  }

  return meeting;
}

export async function assertMeetingMember(meetingId, userId, { allowHost = true } = {}) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');
  }

  const { data: meeting, error: meetingErr } = await supabase
    .from('meetings')
    .select('*')
    .eq('id', meetingId)
    .maybeSingle();

  if (meetingErr) throw new HttpError(500, 'MEETING_LOOKUP_FAILED', meetingErr.message);
  if (!meeting) throw new HttpError(404, 'MEETING_NOT_FOUND', 'Meeting not found.');

  const { data: participant } = await supabase
    .from('meeting_participants')
    .select('*')
    .eq('meeting_id', meetingId)
    .eq('user_id', userId)
    .maybeSingle();

  const isHost = meeting.host_id === userId;
  if (allowHost && isHost) {
    return { meeting, participant, isHost: true };
  }

  if (!participant || !['admitted', 'left'].includes(participant.status)) {
    throw new HttpError(403, 'FORBIDDEN_MEETING_ACCESS', 'You are not an admitted member of this meeting.');
  }

  return { meeting, participant, isHost };
}

export async function createUniqueMeetingCode() {
  const supabase = getSupabaseAdmin();
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = generateMeetingCode();
    const { data } = await supabase
      .from('meetings')
      .select('id')
      .eq('meeting_code', code)
      .maybeSingle();
    if (!data) return code;
  }
  throw new HttpError(500, 'CODE_GENERATION_FAILED', 'Unable to allocate unique meeting code.');
}
