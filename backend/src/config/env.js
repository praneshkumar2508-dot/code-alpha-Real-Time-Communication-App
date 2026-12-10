import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export function normalizeUrl(raw) {
  return String(raw || '').trim().replace(/\/+$/, '');
}

export function isLocalhostUrl(raw) {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]' || host === '0.0.0.0';
  } catch {
    return /localhost|127\.0\.0\.1/i.test(String(raw));
  }
}

function parseOrigins(...rawLists) {
  const seen = new Set();
  for (const raw of rawLists) {
    if (!raw) continue;
    for (const part of String(raw).split(',')) {
      const normalized = normalizeUrl(part);
      if (normalized) seen.add(normalized);
    }
  }
  if (seen.size === 0) {
    seen.add('http://localhost:5173');
  }
  return Array.from(seen);
}

const frontendUrl = normalizeUrl(process.env.FRONTEND_URL || 'http://localhost:5173');
const backendUrl = normalizeUrl(process.env.BACKEND_URL || process.env.RENDER_EXTERNAL_URL || '');

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT || 4000),
  corsOrigins: parseOrigins(process.env.CORS_ORIGIN, process.env.FRONTEND_URL),
  frontendUrl,
  backendUrl,

  supabaseUrl: (process.env.SUPABASE_URL || '').trim(),
  supabaseAnonKey: (process.env.SUPABASE_ANON_KEY || '').trim(),
  supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  storageBucket: (process.env.SUPABASE_STORAGE_BUCKET || 'vyra-meeting-assets').trim(),

  encryptionKey: (process.env.ENCRYPTION_KEY || '').trim(),

  // Google OAuth 2.0
  googleClientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  googleClientSecret: (process.env.GOOGLE_CLIENT_SECRET || '').trim(),
  googleRedirectUri: normalizeUrl(process.env.GOOGLE_REDIRECT_URI || ''),

  // Email Delivery (Resend API or SMTP)
  emailProvider: (process.env.EMAIL_PROVIDER || '').trim().toLowerCase(),
  emailFrom: (process.env.EMAIL_FROM || '').trim(),
  resendApiKey: (process.env.RESEND_API_KEY || '').trim(),
  smtpHost: (process.env.SMTP_HOST || '').trim(),
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpSecure: String(process.env.SMTP_SECURE || '').trim().toLowerCase() === 'true',
  smtpUser: (process.env.SMTP_USER || '').trim(),
  smtpPass: (process.env.SMTP_PASS || '').trim(),
  passwordResetTokenTtlMinutes: Math.max(5, Math.min(120, Number(process.env.PASSWORD_RESET_TOKEN_TTL_MINUTES || 30))),

  livekitUrl: (process.env.LIVEKIT_URL || '').trim(),
  livekitApiKey: (process.env.LIVEKIT_API_KEY || '').trim(),
  livekitApiSecret: (process.env.LIVEKIT_API_SECRET || '').trim(),

  turnUrls: (process.env.TURN_URLS || '').trim(),
  turnUsername: (process.env.TURN_USERNAME || '').trim(),
  turnCredential: (process.env.TURN_CREDENTIAL || '').trim(),

  aiProvider: (process.env.AI_PROVIDER || 'gemini').trim().toLowerCase(),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
  openaiApiKey: (process.env.OPENAI_API_KEY || '').trim(),
  openaiModel: (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim(),

  // Live Translation (Google Cloud Translate v2, LibreTranslate/custom endpoint, or Gemini/OpenAI fallback)
  googleTranslateApiKey: (process.env.GOOGLE_TRANSLATE_API_KEY || '').trim(),
  translationApiUrl: normalizeUrl(process.env.TRANSLATION_API_URL || ''),
  translationApiKey: (process.env.TRANSLATION_API_KEY || '').trim(),

  teamflowDefaultBaseUrl: (
    process.env.TEAMFLOW_DEFAULT_BASE_URL ||
    (process.env.NODE_ENV === 'production' ? '' : 'http://127.0.0.1:8000')
  ).trim()
};

export function isCorsOriginAllowed(origin) {
  if (!origin) return true;
  const normalized = normalizeUrl(origin);
  return env.corsOrigins.includes(normalized) || env.corsOrigins.includes('*');
}

export function resolveFrontendUrl(req = null) {
  const requestOrigin = normalizeUrl(req?.headers?.origin || '');

  if (env.isProd) {
    if (env.frontendUrl && !isLocalhostUrl(env.frontendUrl)) {
      return env.frontendUrl;
    }
    const prodCorsOrigin = env.corsOrigins.find(
      (origin) => origin !== '*' && /^https?:\/\//i.test(origin) && !isLocalhostUrl(origin)
    );
    if (prodCorsOrigin) {
      return prodCorsOrigin;
    }
    if (requestOrigin && env.corsOrigins.includes(requestOrigin) && !isLocalhostUrl(requestOrigin)) {
      return requestOrigin;
    }
    const err = new Error(
      'Production FRONTEND_URL is missing or points to localhost. Set FRONTEND_URL to your deployed frontend origin.'
    );
    err.status = 500;
    err.code = 'FRONTEND_URL_NOT_CONFIGURED';
    throw err;
  }

  if (requestOrigin && env.corsOrigins.includes(requestOrigin)) {
    return requestOrigin;
  }
  return env.frontendUrl || 'http://localhost:5173';
}

export function resolveBackendUrl(req = null) {
  if (env.backendUrl) {
    if (env.isProd && isLocalhostUrl(env.backendUrl)) {
      const err = new Error(
        'Production BACKEND_URL cannot point to localhost. Set BACKEND_URL to your deployed backend URL.'
      );
      err.status = 500;
      err.code = 'BACKEND_URL_NOT_CONFIGURED';
      throw err;
    }
    return env.backendUrl;
  }

  const host = req?.get?.('host');
  if (host) {
    const proto = req.protocol || (env.isProd ? 'https' : 'http');
    const inferred = normalizeUrl(`${proto}://${host}`);
    if (env.isProd && isLocalhostUrl(inferred)) {
      const err = new Error('Production BACKEND_URL is required and cannot use localhost.');
      err.status = 500;
      err.code = 'BACKEND_URL_NOT_CONFIGURED';
      throw err;
    }
    return inferred;
  }

  if (env.isProd) {
    const err = new Error('Production BACKEND_URL is not configured.');
    err.status = 500;
    err.code = 'BACKEND_URL_NOT_CONFIGURED';
    throw err;
  }

  return `http://localhost:${env.port}`;
}

export function getCapabilityStatus() {
  const supabaseConfigured = Boolean(
    env.supabaseUrl &&
      env.supabaseAnonKey &&
      env.supabaseServiceRoleKey &&
      !env.supabaseUrl.includes('your-project-ref')
  );
  const googleOAuthConfigured = Boolean(env.googleClientId && env.googleClientSecret);
  const resendConfigured = Boolean(env.resendApiKey && env.emailFrom);
  const smtpConfigured = Boolean(env.smtpHost && env.smtpUser && env.smtpPass && (env.emailFrom || env.smtpUser));
  const emailConfigured =
    env.emailProvider === 'resend'
      ? resendConfigured
      : env.emailProvider === 'smtp'
        ? smtpConfigured
        : resendConfigured || smtpConfigured;

  const livekitConfigured = Boolean(
    env.livekitUrl && env.livekitApiKey && env.livekitApiSecret
  );
  const aiConfigured = Boolean(
    (env.aiProvider === 'gemini' && env.geminiApiKey) ||
      (env.aiProvider === 'openai' && env.openaiApiKey) ||
      env.geminiApiKey ||
      env.openaiApiKey
  );
  const translationConfigured = Boolean(
    env.googleTranslateApiKey || env.translationApiUrl || env.geminiApiKey || env.openaiApiKey
  );

  return {
    supabaseConfigured,
    googleOAuthConfigured,
    emailConfigured,
    livekitConfigured,
    aiConfigured,
    translationConfigured,
    mediaMode: livekitConfigured ? 'livekit-sfu' : 'webrtc-signaling-fallback'
  };
}
