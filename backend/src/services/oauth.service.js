import { env, isLocalhostUrl, resolveBackendUrl } from '../config/env.js';
import { getSupabaseAdmin, getSupabasePublic } from '../config/supabase.js';
import { HttpError } from '../middleware/auth.js';
import { generateSecureToken, sha256Hex, signHmac, verifyHmac } from '../utils/crypto.js';

const STATE_TTL_MS = 10 * 60 * 1000;
const EXCHANGE_CODE_TTL_MS = 90 * 1000;

// Single-use trackers (with TTL pruning) to guarantee replay protection
const consumedStateNonces = new Map();
const pendingExchangeCodes = new Map();

function pruneExpiredMaps() {
  const now = Date.now();
  for (const [nonce, expiresAt] of consumedStateNonces.entries()) {
    if (expiresAt <= now) consumedStateNonces.delete(nonce);
  }
  for (const [hash, entry] of pendingExchangeCodes.entries()) {
    if (entry.expiresAt <= now) pendingExchangeCodes.delete(hash);
  }
}

export function sanitizeRedirectPath(raw) {
  const candidate = String(raw || '').trim();
  if (!candidate || !candidate.startsWith('/') || candidate.startsWith('//') || candidate.startsWith('/\\')) {
    return '/dashboard';
  }
  return candidate;
}

export function resolveGoogleRedirectUri(req = null) {
  if (env.googleRedirectUri) {
    if (env.isProd && isLocalhostUrl(env.googleRedirectUri)) {
      throw new HttpError(
        500,
        'GOOGLE_REDIRECT_URI_INVALID',
        'Production GOOGLE_REDIRECT_URI cannot point to localhost.'
      );
    }
    return env.googleRedirectUri;
  }

  const backendBase = resolveBackendUrl(req);
  return `${backendBase}/api/auth/google/callback`;
}

export function isGoogleOAuthConfigured() {
  return Boolean(env.googleClientId && env.googleClientSecret);
}

export function createOAuthState({ redirectPath = '/dashboard' } = {}) {
  pruneExpiredMaps();
  const nonce = generateSecureToken(16);
  const payloadObj = {
    n: nonce,
    r: sanitizeRedirectPath(redirectPath),
    exp: Date.now() + STATE_TTL_MS
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = signHmac(payloadB64);
  return {
    state: `${payloadB64}.${sig}`,
    nonce
  };
}

export function verifyOAuthState(stateToken, cookieNonce = null) {
  pruneExpiredMaps();
  if (!stateToken || typeof stateToken !== 'string' || !stateToken.includes('.')) {
    throw new HttpError(400, 'INVALID_OAUTH_STATE', 'Missing or malformed OAuth state.');
  }

  const [payloadB64, sig] = stateToken.split('.');
  if (!payloadB64 || !sig || !verifyHmac(payloadB64, sig)) {
    throw new HttpError(400, 'INVALID_OAUTH_STATE', 'OAuth state signature verification failed.');
  }

  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    throw new HttpError(400, 'INVALID_OAUTH_STATE', 'Unable to decode OAuth state.');
  }

  if (!parsed?.n || !parsed?.exp || parsed.exp <= Date.now()) {
    throw new HttpError(400, 'EXPIRED_OAUTH_STATE', 'OAuth sign-in session expired. Please try again.');
  }

  if (cookieNonce && parsed.n !== cookieNonce) {
    throw new HttpError(400, 'OAUTH_CSRF_MISMATCH', 'OAuth state validation failed.');
  }

  if (consumedStateNonces.has(parsed.n)) {
    throw new HttpError(400, 'REPLAYED_OAUTH_STATE', 'OAuth callback state has already been used.');
  }
  consumedStateNonces.set(parsed.n, parsed.exp);

  return {
    nonce: parsed.n,
    redirectPath: sanitizeRedirectPath(parsed.r)
  };
}

export function buildGoogleAuthUrl({ req, state }) {
  if (!isGoogleOAuthConfigured()) {
    throw new HttpError(
      503,
      'GOOGLE_OAUTH_NOT_CONFIGURED',
      'Google OAuth is not configured on the backend. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.'
    );
  }

  const redirectUri = resolveGoogleRedirectUri(req);
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', env.googleClientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'select_account');
  url.searchParams.set('state', state);
  return url.toString();
}

export async function exchangeGoogleAuthorizationCode({ code, redirectUri }) {
  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({
      code,
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code'
    })
  });

  const tokenPayload = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok || !tokenPayload.access_token) {
    const desc = tokenPayload.error_description || tokenPayload.error || 'Token exchange failed';
    throw new HttpError(401, 'GOOGLE_TOKEN_EXCHANGE_FAILED', `Google authentication failed: ${desc}`);
  }

  const userInfoResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: {
      Authorization: `Bearer ${tokenPayload.access_token}`
    }
  });

  const profile = await userInfoResponse.json().catch(() => ({}));
  if (!userInfoResponse.ok || !profile.email) {
    throw new HttpError(401, 'GOOGLE_USERINFO_FAILED', 'Unable to retrieve verified Google account details.');
  }

  if (profile.email_verified !== true) {
    throw new HttpError(
      403,
      'GOOGLE_EMAIL_NOT_VERIFIED',
      'Your Google account email is not verified. Verify your email with Google before signing in.'
    );
  }

  return {
    sub: String(profile.sub || ''),
    email: String(profile.email).trim().toLowerCase(),
    name: String(profile.name || profile.given_name || profile.email.split('@')[0]).trim(),
    picture: profile.picture ? String(profile.picture) : null
  };
}

export async function findAuthUserByEmail(email) {
  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured on the backend.');
  }

  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail) return null;

  // Fast path via indexed profiles table
  const { data: profileMatch } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .ilike('email', normalizedEmail)
    .maybeSingle();

  if (profileMatch?.id) {
    const { data, error } = await supabaseAdmin.auth.admin.getUserById(profileMatch.id);
    if (!error && data?.user) {
      return data.user;
    }
  }

  // Fallback scan via Supabase Auth Admin API in case profile row was missing
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data?.users?.length) break;
    const matched = data.users.find((u) => (u.email || '').toLowerCase() === normalizedEmail);
    if (matched) return matched;
    if (data.users.length < 200) break;
  }

  return null;
}

export async function findOrLinkGoogleUser(googleUser) {
  const supabaseAdmin = getSupabaseAdmin();
  const supabasePublic = getSupabasePublic();
  if (!supabaseAdmin || !supabasePublic) {
    throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured on the backend.');
  }

  let authUser = await findAuthUserByEmail(googleUser.email);

  if (!authUser) {
    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email: googleUser.email,
      email_confirm: true,
      user_metadata: {
        display_name: googleUser.name,
        full_name: googleUser.name,
        avatar_url: googleUser.picture,
        google_sub: googleUser.sub,
        auth_provider: 'google'
      }
    });

    if (createErr || !created?.user) {
      throw new HttpError(
        500,
        'GOOGLE_USER_CREATE_FAILED',
        createErr?.message || 'Unable to create user account from Google login.'
      );
    }
    authUser = created.user;
  } else {
    // Safe account linking: only after Google verified email ownership above
    const existingSub = authUser.user_metadata?.google_sub;
    if (existingSub && googleUser.sub && existingSub !== googleUser.sub) {
      throw new HttpError(
        409,
        'ACCOUNT_LINK_CONFLICT',
        'This email is already linked to a different Google account.'
      );
    }

    const mergedMeta = {
      ...(authUser.user_metadata || {}),
      google_sub: googleUser.sub || existingSub,
      avatar_url: authUser.user_metadata?.avatar_url || googleUser.picture || null,
      display_name: authUser.user_metadata?.display_name || googleUser.name
    };

    await supabaseAdmin.auth.admin.updateUserById(authUser.id, {
      email_confirm: true,
      user_metadata: mergedMeta
    });
  }

  // Ensure profile row exists and preserves existing user edits while linking avatar if empty
  const { data: existingProfile } = await supabaseAdmin
    .from('profiles')
    .select('*')
    .eq('id', authUser.id)
    .maybeSingle();

  let profile = existingProfile;
  if (!existingProfile) {
    const { data: inserted } = await supabaseAdmin
      .from('profiles')
      .upsert(
        {
          id: authUser.id,
          email: googleUser.email,
          display_name: googleUser.name,
          avatar_url: googleUser.picture
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single();
    profile = inserted || null;
  } else if (!existingProfile.avatar_url && googleUser.picture) {
    const { data: updated } = await supabaseAdmin
      .from('profiles')
      .update({ avatar_url: googleUser.picture })
      .eq('id', authUser.id)
      .select('*')
      .single();
    if (updated) profile = updated;
  }

  // Mint genuine Supabase Auth session via admin magiclink token + verifyOtp
  const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
    type: 'magiclink',
    email: googleUser.email
  });

  if (linkErr || !linkData?.properties?.hashed_token) {
    throw new HttpError(
      500,
      'SESSION_MINT_FAILED',
      linkErr?.message || 'Unable to establish authenticated session for Google user.'
    );
  }

  const { data: sessionData, error: verifyErr } = await supabasePublic.auth.verifyOtp({
    token_hash: linkData.properties.hashed_token,
    type: 'magiclink'
  });

  if (verifyErr || !sessionData?.session) {
    throw new HttpError(
      500,
      'SESSION_VERIFY_FAILED',
      verifyErr?.message || 'Unable to verify generated session for Google user.'
    );
  }

  return {
    user: sessionData.user,
    session: sessionData.session,
    profile
  };
}

export function createOAuthExchangeCode(authBundle) {
  pruneExpiredMaps();
  const rawCode = generateSecureToken(32);
  pendingExchangeCodes.set(sha256Hex(rawCode), {
    ...authBundle,
    expiresAt: Date.now() + EXCHANGE_CODE_TTL_MS
  });
  return rawCode;
}

export function consumeOAuthExchangeCode(rawCode) {
  pruneExpiredMaps();
  if (!rawCode || typeof rawCode !== 'string' || rawCode.length < 32) {
    throw new HttpError(400, 'INVALID_EXCHANGE_CODE', 'Missing or invalid OAuth exchange code.');
  }
  const key = sha256Hex(rawCode);
  const entry = pendingExchangeCodes.get(key);
  pendingExchangeCodes.delete(key);

  if (!entry) {
    throw new HttpError(400, 'INVALID_EXCHANGE_CODE', 'OAuth sign-in code is invalid or already used.');
  }
  if (entry.expiresAt <= Date.now()) {
    throw new HttpError(400, 'EXPIRED_EXCHANGE_CODE', 'OAuth sign-in code expired. Please sign in again.');
  }

  return {
    user: entry.user,
    session: entry.session,
    profile: entry.profile
  };
}
