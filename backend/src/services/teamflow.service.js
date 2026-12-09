import { env } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError } from '../middleware/auth.js';
import { decryptSecret, encryptSecret } from '../utils/crypto.js';

export function normalizeBaseUrl(rawUrl) {
  const input = String(rawUrl || env.teamflowDefaultBaseUrl || '').trim().replace(/\/+$/, '');
  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    throw new HttpError(400, 'INVALID_TEAMFLOW_URL', 'TeamFlow AI URL must be a valid http or https URL.');
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new HttpError(400, 'INVALID_TEAMFLOW_URL', 'TeamFlow AI URL must use http or https.');
  }

  // Block cloud metadata SSRF targets
  const host = parsed.hostname.toLowerCase();
  if (host === '169.254.169.254' || host === 'metadata.google.internal') {
    throw new HttpError(400, 'BLOCKED_TEAMFLOW_HOST', 'That host is not permitted.');
  }

  return parsed.origin;
}

async function fetchTeamFlow(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, data: json, raw: text };
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new HttpError(504, 'TEAMFLOW_TIMEOUT', 'TeamFlow AI server timed out.');
    }
    throw new HttpError(
      502,
      'TEAMFLOW_UNREACHABLE',
      `Unable to reach TeamFlow AI at ${url}. Ensure TeamFlow AI backend is running.`
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function connectTeamFlowAccount({ userId, baseUrl, email, password }) {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');

  const origin = normalizeBaseUrl(baseUrl);
  const loginRes = await fetchTeamFlow(`${origin}/api/v1/auth/login/json`, {
    method: 'POST',
    body: JSON.stringify({ email, password })
  });

  if (!loginRes.ok || !loginRes.data?.access_token) {
    const detail = loginRes.data?.detail || 'TeamFlow AI rejected those credentials.';
    throw new HttpError(401, 'TEAMFLOW_AUTH_FAILED', detail);
  }

  const tfToken = loginRes.data.access_token;
  const tfUser = loginRes.data.user || {};
  const encryptedToken = encryptSecret(tfToken);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  const { data: conn, error } = await supabase
    .from('teamflow_connections')
    .upsert(
      {
        user_id: userId,
        teamflow_base_url: origin,
        teamflow_user_id: tfUser.id ? String(tfUser.id) : null,
        teamflow_user_email: tfUser.email || email,
        teamflow_user_name: tfUser.full_name || tfUser.username || email,
        encrypted_access_token: encryptedToken,
        token_expires_at: expiresAt,
        status: 'connected'
      },
      { onConflict: 'user_id' }
    )
    .select('id, user_id, teamflow_base_url, teamflow_user_id, teamflow_user_email, teamflow_user_name, token_expires_at, status, updated_at')
    .single();

  if (error) throw new HttpError(500, 'TEAMFLOW_SAVE_FAILED', error.message);
  return conn;
}

export async function getActiveTeamFlowAuth(userId) {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new HttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');

  const { data: conn, error } = await supabase
    .from('teamflow_connections')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw new HttpError(500, 'TEAMFLOW_LOOKUP_FAILED', error.message);
  if (!conn || conn.status !== 'connected') {
    throw new HttpError(400, 'TEAMFLOW_NOT_CONNECTED', 'Connect your TeamFlow AI account first.');
  }

  let token;
  try {
    token = decryptSecret(conn.encrypted_access_token);
  } catch {
    await supabase.from('teamflow_connections').update({ status: 'expired' }).eq('id', conn.id);
    throw new HttpError(401, 'TEAMFLOW_TOKEN_INVALID', 'Stored TeamFlow authorization is invalid. Please reconnect.');
  }

  return { conn, token };
}

export async function callTeamFlowAuthed(userId, apiPath, options = {}) {
  const supabase = getSupabaseAdmin();
  const { conn, token } = await getActiveTeamFlowAuth(userId);
  const url = `${conn.teamflow_base_url}${apiPath}`;
  const res = await fetchTeamFlow(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.headers || {})
    }
  });

  if (res.status === 401) {
    await supabase.from('teamflow_connections').update({ status: 'expired' }).eq('id', conn.id);
    throw new HttpError(401, 'TEAMFLOW_TOKEN_EXPIRED', 'TeamFlow AI session expired. Please reconnect.');
  }

  if (!res.ok) {
    throw new HttpError(
      res.status >= 400 && res.status < 500 ? res.status : 502,
      'TEAMFLOW_API_ERROR',
      res.data?.detail || `TeamFlow AI returned status ${res.status}`
    );
  }

  return { conn, data: res.data };
}
