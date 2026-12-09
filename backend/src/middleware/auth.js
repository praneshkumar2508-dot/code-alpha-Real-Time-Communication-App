import { getSupabaseAdmin } from '../config/supabase.js';

export class HttpError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function verifySupabaseToken(token) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    throw new HttpError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'Supabase authentication is not configured on the backend. Configure SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY.'
    );
  }

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) {
    throw new HttpError(401, 'INVALID_TOKEN', 'Authentication token is invalid or expired.');
  }

  const user = data.user;
  const { data: profile, error: profileErr } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (profileErr) {
    throw new HttpError(
      500,
      'PROFILE_QUERY_FAILED',
      `Unable to read user profile (${profileErr.message}). Ensure supabase/migrations/002_grants.sql has been executed.`
    );
  }

  if (!profile) {
    const fallbackName =
      user.user_metadata?.display_name ||
      user.user_metadata?.full_name ||
      user.user_metadata?.name ||
      (user.email ? user.email.split('@')[0] : 'VYRA Member');
    const avatarUrl = user.user_metadata?.avatar_url || user.user_metadata?.picture || null;

    const { data: createdProfile, error: upsertError } = await supabase
      .from('profiles')
      .upsert(
        {
          id: user.id,
          email: user.email || '',
          display_name: fallbackName,
          ...(avatarUrl ? { avatar_url: avatarUrl } : {})
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single();

    if (upsertError) {
      throw new HttpError(
        500,
        'PROFILE_BOOTSTRAP_FAILED',
        `Unable to initialize user profile (${upsertError.message}).`
      );
    }
    return { user, profile: createdProfile, token };
  }

  return { user, profile, token };
}

export async function requireAuth(req, _res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      throw new HttpError(401, 'UNAUTHORIZED', 'Missing Bearer authorization token.');
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new HttpError(401, 'UNAUTHORIZED', 'Empty authorization token.');
    }

    const authContext = await verifySupabaseToken(token);
    req.user = authContext.user;
    req.profile = authContext.profile;
    req.accessToken = authContext.token;
    next();
  } catch (err) {
    next(err);
  }
}
