import { Router } from 'express';
import { z } from 'zod';
import { env, resolveFrontendUrl } from '../config/env.js';
import { getSupabaseAdmin, getSupabasePublic } from '../config/supabase.js';
import { HttpError, requireAuth } from '../middleware/auth.js';
import { authLimiter, forgotPasswordLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import { isEmailServiceConfigured, sendPasswordResetEmail } from '../services/email.service.js';
import {
  buildGoogleAuthUrl,
  consumeOAuthExchangeCode,
  createOAuthExchangeCode,
  createOAuthState,
  exchangeGoogleAuthorizationCode,
  findAuthUserByEmail,
  findOrLinkGoogleUser,
  isGoogleOAuthConfigured,
  resolveGoogleRedirectUri,
  sanitizeRedirectPath,
  verifyOAuthState
} from '../services/oauth.service.js';
import { generateSecureToken, sha256Hex } from '../utils/crypto.js';

const router = Router();

const registerSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.').max(254),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long.')
    .max(128, 'Password is too long.'),
  displayName: z
    .string()
    .trim()
    .min(2, 'Display name must be at least 2 characters.')
    .max(80, 'Display name is too long.')
});

const loginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.').max(254),
  password: z.string().min(1, 'Password is required.').max(128)
});

const refreshSchema = z.object({
  refreshToken: z.string().min(10, 'Refresh token is required.')
});

const resendSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.').max(254)
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.').max(254)
});

const resetPasswordSchema = z
  .object({
    token: z.string().trim().regex(/^[0-9a-f]{64}$/i, 'Invalid password reset token format.'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters long.')
      .max(128, 'Password is too long.'),
    confirmPassword: z.string().min(1, 'Please confirm your new password.').max(128)
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword']
  });

const googleExchangeSchema = z.object({
  code: z.string().trim().min(32, 'Invalid OAuth exchange code.').max(256)
});

function parseCookieValue(cookieHeader, name) {
  if (!cookieHeader) return null;
  const pairs = String(cookieHeader).split(';');
  for (const part of pairs) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function getOAuthCookieOptions(req) {
  const isHttps = env.isProd || req.secure || req.headers['x-forwarded-proto'] === 'https';
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    path: '/api/auth/google',
    maxAge: 10 * 60 * 1000
  };
}

router.post('/register', authLimiter, validateBody(registerSchema), async (req, res, next) => {
  try {
    const supabasePublic = getSupabasePublic();
    const supabaseAdmin = getSupabaseAdmin();
    if (!supabasePublic || !supabaseAdmin) {
      throw new HttpError(
        503,
        'SUPABASE_NOT_CONFIGURED',
        'Supabase is not configured on the backend.'
      );
    }

    const { email, password, displayName } = req.body;
    const { data, error } = await supabasePublic.auth.signUp({
      email,
      password,
      options: {
        data: {
          display_name: displayName
        }
      }
    });

    if (error) {
      const isEmailRateLimit = /email rate limit exceeded/i.test(error.message || '');
      if (isEmailRateLimit) {
        throw new HttpError(
          429,
          'EMAIL_RATE_LIMIT',
          'Supabase built-in email limit (2/hour) was reached. In Supabase Dashboard → Authentication → Sign In / Providers → Email, turn OFF "Confirm email" (or add Custom SMTP) and try again.'
        );
      }
      const status = error.status && error.status >= 400 && error.status < 500 ? error.status : 400;
      throw new HttpError(status, 'REGISTRATION_FAILED', error.message);
    }

    let profile = null;
    if (data.user) {
      const { data: profileRow } = await supabaseAdmin
        .from('profiles')
        .upsert(
          {
            id: data.user.id,
            email: data.user.email || email,
            display_name: displayName
          },
          { onConflict: 'id' }
        )
        .select('*')
        .single();
      profile = profileRow || null;
    }

    res.status(201).json({
      user: data.user,
      profile,
      session: data.session,
      requiresEmailConfirmation: !data.session
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', authLimiter, validateBody(loginSchema), async (req, res, next) => {
  try {
    const supabasePublic = getSupabasePublic();
    const supabaseAdmin = getSupabaseAdmin();
    if (!supabasePublic || !supabaseAdmin) {
      throw new HttpError(
        503,
        'SUPABASE_NOT_CONFIGURED',
        'Supabase is not configured on the backend.'
      );
    }

    const { email, password } = req.body;
    const { data, error } = await supabasePublic.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      const isUnconfirmed = /email not confirmed/i.test(error.message || '');
      throw new HttpError(
        isUnconfirmed ? 403 : 401,
        isUnconfirmed ? 'EMAIL_NOT_CONFIRMED' : 'LOGIN_FAILED',
        isUnconfirmed
          ? 'Email not confirmed. Check your inbox for the verification link, or resend it below.'
          : error.message || 'Invalid email or password.'
      );
    }

    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('id', data.user.id)
      .maybeSingle();

    res.json({
      user: data.user,
      profile,
      session: data.session
    });
  } catch (err) {
    next(err);
  }
});

router.post('/refresh', authLimiter, validateBody(refreshSchema), async (req, res, next) => {
  try {
    const supabasePublic = getSupabasePublic();
    if (!supabasePublic) {
      throw new HttpError(
        503,
        'SUPABASE_NOT_CONFIGURED',
        'Supabase is not configured on the backend.'
      );
    }

    const { data, error } = await supabasePublic.auth.refreshSession({
      refresh_token: req.body.refreshToken
    });

    if (error || !data?.session) {
      throw new HttpError(401, 'REFRESH_FAILED', 'Unable to refresh session.');
    }

    res.json({
      user: data.user,
      session: data.session
    });
  } catch (err) {
    next(err);
  }
});

router.post('/resend-confirmation', authLimiter, validateBody(resendSchema), async (req, res, next) => {
  try {
    const supabasePublic = getSupabasePublic();
    if (!supabasePublic) {
      throw new HttpError(
        503,
        'SUPABASE_NOT_CONFIGURED',
        'Supabase is not configured on the backend.'
      );
    }

    const { error } = await supabasePublic.auth.resend({
      type: 'signup',
      email: req.body.email
    });

    if (error) {
      const isEmailRateLimit = /email rate limit exceeded/i.test(error.message || '');
      if (isEmailRateLimit) {
        throw new HttpError(
          429,
          'EMAIL_RATE_LIMIT',
          'Supabase built-in email limit (2/hour) was reached. Turn OFF "Confirm email" in Supabase Dashboard → Authentication → Sign In / Providers → Email (or configure Custom SMTP).'
        );
      }
      throw new HttpError(400, 'RESEND_FAILED', error.message);
    }

    res.json({
      success: true,
      message: `Confirmation email sent to ${req.body.email}. Check your inbox and spam folder.`
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/forgot-password',
  forgotPasswordLimiter,
  authLimiter,
  validateBody(forgotPasswordSchema),
  async (req, res, next) => {
    try {
      const supabaseAdmin = getSupabaseAdmin();
      if (!supabaseAdmin) {
        throw new HttpError(
          503,
          'SUPABASE_NOT_CONFIGURED',
          'Supabase is not configured on the backend.'
        );
      }

      if (!isEmailServiceConfigured()) {
        throw new HttpError(
          503,
          'EMAIL_NOT_CONFIGURED',
          'Password reset email delivery is not configured on the server. Configure RESEND_API_KEY or SMTP credentials.'
        );
      }

      const frontendBase = resolveFrontendUrl(req);
      const email = req.body.email.trim().toLowerCase();
      const genericMessage =
        'If an account with that email exists, a password reset link has been sent. Please check your inbox and spam folder.';

      const user = await findAuthUserByEmail(email);
      if (!user) {
        return res.json({ success: true, message: genericMessage });
      }

      const nowIso = new Date().toISOString();
      const ttlMinutes = env.passwordResetTokenTtlMinutes;
      const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString();
      const rawToken = generateSecureToken(32);
      const tokenHash = sha256Hex(rawToken);

      // Invalidate any prior unused tokens for this user
      const { error: invalidateErr } = await supabaseAdmin
        .from('password_reset_tokens')
        .update({ used_at: nowIso })
        .eq('user_id', user.id)
        .is('used_at', null);

      if (invalidateErr && /password_reset_tokens/i.test(invalidateErr.message || '')) {
        throw new HttpError(
          503,
          'MIGRATION_REQUIRED',
          'Database migration 003_auth_security.sql has not been applied yet. Run it in the Supabase SQL Editor.'
        );
      }

      const { error: insertErr } = await supabaseAdmin.from('password_reset_tokens').insert({
        user_id: user.id,
        email: user.email || email,
        token_hash: tokenHash,
        expires_at: expiresAt,
        requested_ip: req.ip || null
      });

      if (insertErr) {
        if (/password_reset_tokens/i.test(insertErr.message || '')) {
          throw new HttpError(
            503,
            'MIGRATION_REQUIRED',
            'Database migration 003_auth_security.sql has not been applied yet. Run it in the Supabase SQL Editor.'
          );
        }
        throw new HttpError(500, 'RESET_TOKEN_STORE_FAILED', insertErr.message);
      }

      const displayName =
        user.user_metadata?.display_name ||
        user.user_metadata?.full_name ||
        (user.email ? user.email.split('@')[0] : 'VYRA Member');

      const resetUrl = `${frontendBase}/reset-password?token=${encodeURIComponent(rawToken)}`;
      await sendPasswordResetEmail({
        to: user.email || email,
        resetUrl,
        displayName,
        expiresMinutes: ttlMinutes
      });

      return res.json({ success: true, message: genericMessage });
    } catch (err) {
      return next(err);
    }
  }
);

router.get('/reset-password/validate', authLimiter, async (req, res, next) => {
  try {
    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) {
      throw new HttpError(
        503,
        'SUPABASE_NOT_CONFIGURED',
        'Supabase is not configured on the backend.'
      );
    }

    const token = String(req.query.token || '').trim();
    if (!/^[0-9a-f]{64}$/i.test(token)) {
      throw new HttpError(400, 'INVALID_RESET_TOKEN', 'This password reset link is invalid.');
    }

    const tokenHash = sha256Hex(token);
    const { data: row, error } = await supabaseAdmin
      .from('password_reset_tokens')
      .select('id, expires_at, used_at')
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (error) {
      if (/password_reset_tokens/i.test(error.message || '')) {
        throw new HttpError(
          503,
          'MIGRATION_REQUIRED',
          'Database migration 003_auth_security.sql has not been applied yet.'
        );
      }
      throw new HttpError(500, 'RESET_VALIDATE_FAILED', error.message);
    }

    if (!row) {
      throw new HttpError(400, 'INVALID_RESET_TOKEN', 'This password reset link is invalid.');
    }
    if (row.used_at) {
      throw new HttpError(
        400,
        'RESET_TOKEN_USED',
        'This password reset link has already been used. Request a new password reset.'
      );
    }
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      throw new HttpError(
        400,
        'RESET_TOKEN_EXPIRED',
        'This password reset link has expired. Request a new password reset.'
      );
    }

    return res.json({ valid: true, expiresAt: row.expires_at });
  } catch (err) {
    return next(err);
  }
});

router.post('/reset-password', authLimiter, validateBody(resetPasswordSchema), async (req, res, next) => {
  try {
    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) {
      throw new HttpError(
        503,
        'SUPABASE_NOT_CONFIGURED',
        'Supabase is not configured on the backend.'
      );
    }

    const { token, password } = req.body;
    const tokenHash = sha256Hex(token);
    const nowIso = new Date().toISOString();

    const { data: row, error: fetchErr } = await supabaseAdmin
      .from('password_reset_tokens')
      .select('*')
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (fetchErr) {
      throw new HttpError(500, 'RESET_LOOKUP_FAILED', fetchErr.message);
    }
    if (!row) {
      throw new HttpError(400, 'INVALID_RESET_TOKEN', 'This password reset link is invalid.');
    }
    if (row.used_at) {
      throw new HttpError(
        400,
        'RESET_TOKEN_USED',
        'This password reset link has already been used. Request a new one.'
      );
    }
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      throw new HttpError(
        400,
        'RESET_TOKEN_EXPIRED',
        'This password reset link has expired. Request a new one.'
      );
    }

    // Atomically mark token as used before updating password to guarantee single-use
    const { data: claimed, error: claimErr } = await supabaseAdmin
      .from('password_reset_tokens')
      .update({ used_at: nowIso })
      .eq('id', row.id)
      .is('used_at', null)
      .gt('expires_at', nowIso)
      .select('*')
      .maybeSingle();

    if (claimErr) {
      throw new HttpError(500, 'RESET_CLAIM_FAILED', claimErr.message);
    }
    if (!claimed) {
      throw new HttpError(
        400,
        'RESET_TOKEN_USED',
        'This password reset link has already been used or expired.'
      );
    }

    const { error: updateErr } = await supabaseAdmin.auth.admin.updateUserById(row.user_id, {
      password
    });

    if (updateErr) {
      throw new HttpError(400, 'PASSWORD_UPDATE_FAILED', updateErr.message);
    }

    // Invalidate any other pending tokens for this user
    await supabaseAdmin
      .from('password_reset_tokens')
      .update({ used_at: nowIso })
      .eq('user_id', row.user_id)
      .is('used_at', null);

    return res.json({
      success: true,
      message: 'Your password has been reset successfully. Sign in with your new password.'
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/google', authLimiter, (req, res, next) => {
  try {
    const redirectPath = sanitizeRedirectPath(req.query.redirect);
    if (!isGoogleOAuthConfigured()) {
      const wantsHtml = (req.headers.accept || '').includes('text/html');
      if (wantsHtml) {
        const frontendBase = resolveFrontendUrl(req);
        return res.redirect(
          `${frontendBase}/login?oauth_error=not_configured&oauth_message=${encodeURIComponent(
            'Google sign-in is not configured on the server yet.'
          )}`
        );
      }
      throw new HttpError(
        503,
        'GOOGLE_OAUTH_NOT_CONFIGURED',
        'Google OAuth is not configured on the backend. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.'
      );
    }

    const { state, nonce } = createOAuthState({ redirectPath });
    const authUrl = buildGoogleAuthUrl({ req, state });
    res.cookie('vyra_oauth_nonce', nonce, getOAuthCookieOptions(req));
    return res.redirect(authUrl);
  } catch (err) {
    return next(err);
  }
});

router.get('/google/callback', authLimiter, async (req, res) => {
  const clearCookie = () => {
    const opts = getOAuthCookieOptions(req);
    delete opts.maxAge;
    res.clearCookie('vyra_oauth_nonce', opts);
  };

  const redirectToLoginError = (code, message) => {
    clearCookie();
    try {
      const frontendBase = resolveFrontendUrl(req);
      const target = new URL(`${frontendBase}/login`);
      target.searchParams.set('oauth_error', code);
      if (message) target.searchParams.set('oauth_message', message);
      return res.redirect(target.toString());
    } catch {
      return res.status(500).json({ error: { code, message } });
    }
  };

  try {
    if (!isGoogleOAuthConfigured()) {
      return redirectToLoginError('not_configured', 'Google OAuth is not configured on the server.');
    }

    if (req.query.error) {
      const oauthErr = String(req.query.error);
      if (oauthErr === 'access_denied') {
        return redirectToLoginError('cancelled', 'Google sign-in was cancelled.');
      }
      return redirectToLoginError(
        'provider_error',
        String(req.query.error_description || 'Google sign-in could not be completed.')
      );
    }

    const cookieNonce = parseCookieValue(req.headers.cookie, 'vyra_oauth_nonce');
    const { redirectPath } = verifyOAuthState(req.query.state, cookieNonce);

    const code = String(req.query.code || '').trim();
    if (!code) {
      return redirectToLoginError('missing_code', 'Google callback did not include an authorization code.');
    }

    const redirectUri = resolveGoogleRedirectUri(req);
    const googleUser = await exchangeGoogleAuthorizationCode({ code, redirectUri });
    const authBundle = await findOrLinkGoogleUser(googleUser);
    const exchangeCode = createOAuthExchangeCode(authBundle);

    clearCookie();
    const frontendBase = resolveFrontendUrl(req);
    const callbackUrl = `${frontendBase}/auth/callback#code=${encodeURIComponent(
      exchangeCode
    )}&redirect=${encodeURIComponent(redirectPath)}`;

    return res.redirect(callbackUrl);
  } catch (err) {
    return redirectToLoginError(err.code || 'oauth_failed', err.message || 'Google sign-in failed.');
  }
});

router.post('/google/exchange', authLimiter, validateBody(googleExchangeSchema), (req, res, next) => {
  try {
    const authBundle = consumeOAuthExchangeCode(req.body.code);
    return res.json(authBundle);
  } catch (err) {
    return next(err);
  }
});

router.get('/me', requireAuth, (req, res) => {
  res.json({
    user: {
      id: req.user.id,
      email: req.user.email
    },
    profile: req.profile
  });
});

router.post('/logout', requireAuth, async (req, res, next) => {
  try {
    const supabaseAdmin = getSupabaseAdmin();
    if (supabaseAdmin) {
      await supabaseAdmin.auth.admin.signOut(req.accessToken, 'local').catch(() => {});
    }
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
