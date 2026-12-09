import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { env, getCapabilityStatus, resolveBackendUrl, resolveFrontendUrl } from '../src/config/env.js';
import {
  buildGoogleAuthUrl,
  consumeOAuthExchangeCode,
  createOAuthExchangeCode,
  createOAuthState,
  resolveGoogleRedirectUri,
  sanitizeRedirectPath,
  verifyOAuthState
} from '../src/services/oauth.service.js';

const app = createApp();

function withEnvSnapshot(overrides, fn) {
  const keys = Object.keys(overrides);
  const previous = {};
  for (const k of keys) {
    previous[k] = env[k];
    env[k] = overrides[k];
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const k of keys) {
        env[k] = previous[k];
      }
    });
}

test('GET /api/config exposes new capabilities without leaking OAuth or email secrets', async () => {
  await withEnvSnapshot(
    {
      googleClientId: 'test-client-id',
      googleClientSecret: 'super-secret-google-secret',
      resendApiKey: 're_super_secret_key',
      emailFrom: 'VYRA <noreply@vyra.example.com>',
      smtpPass: 'super-secret-smtp-pass'
    },
    async () => {
      const res = await request(app).get('/api/config');
      assert.equal(res.status, 200);
      assert.equal(res.body.capabilities.googleOAuthConfigured, true);
      assert.equal(res.body.capabilities.emailConfigured, true);
      const serialized = JSON.stringify(res.body);
      assert.ok(!serialized.includes('super-secret-google-secret'));
      assert.ok(!serialized.includes('re_super_secret_key'));
      assert.ok(!serialized.includes('super-secret-smtp-pass'));
    }
  );
});

test('Production URL resolution rejects localhost and enforces deployed domains', async () => {
  await withEnvSnapshot(
    {
      isProd: true,
      frontendUrl: 'http://localhost:5173',
      corsOrigins: ['http://localhost:5173'],
      backendUrl: 'http://localhost:4000',
      googleRedirectUri: 'http://localhost:4000/api/auth/google/callback'
    },
    () => {
      assert.throws(() => resolveFrontendUrl(), { code: 'FRONTEND_URL_NOT_CONFIGURED' });
      assert.throws(() => resolveBackendUrl(), { code: 'BACKEND_URL_NOT_CONFIGURED' });
      assert.throws(() => resolveGoogleRedirectUri(), { code: 'GOOGLE_REDIRECT_URI_INVALID' });
    }
  );

  await withEnvSnapshot(
    {
      isProd: true,
      frontendUrl: 'https://vyra-app.vercel.app',
      corsOrigins: ['https://vyra-app.vercel.app'],
      backendUrl: 'https://vyra-api.onrender.com',
      googleRedirectUri: ''
    },
    () => {
      assert.equal(resolveFrontendUrl(), 'https://vyra-app.vercel.app');
      assert.equal(resolveBackendUrl(), 'https://vyra-api.onrender.com');
      assert.equal(resolveGoogleRedirectUri(), 'https://vyra-api.onrender.com/api/auth/google/callback');
    }
  );
});

test('POST /api/auth/forgot-password validates email and requires configured email provider', async () => {
  const invalidRes = await request(app)
    .post('/api/auth/forgot-password')
    .send({ email: 'not-an-email' });
  assert.equal(invalidRes.status, 400);
  assert.equal(invalidRes.body.error.code, 'VALIDATION_ERROR');

  await withEnvSnapshot(
    {
      emailProvider: '',
      resendApiKey: '',
      smtpHost: '',
      smtpUser: '',
      smtpPass: ''
    },
    async () => {
      const noEmailRes = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'user@example.com' });
      assert.equal(noEmailRes.status, 503);
      assert.equal(noEmailRes.body.error.code, 'EMAIL_NOT_CONFIGURED');
    }
  );
});

test('Password reset validation and submission reject invalid tokens and mismatched passwords', async () => {
  const validateRes = await request(app).get('/api/auth/reset-password/validate?token=short-token');
  assert.equal(validateRes.status, 400);
  assert.equal(validateRes.body.error.code, 'INVALID_RESET_TOKEN');

  const mismatchRes = await request(app)
    .post('/api/auth/reset-password')
    .send({
      token: 'a'.repeat(64),
      password: 'NewPassword123!',
      confirmPassword: 'DifferentPassword123!'
    });
  assert.equal(mismatchRes.status, 400);
  assert.equal(mismatchRes.body.error.code, 'VALIDATION_ERROR');
});

test('OAuth state verification enforces HMAC signature, CSRF nonce, open-redirect safety, and single-use', () => {
  env.encryptionKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  assert.equal(sanitizeRedirectPath('https://evil.com'), '/dashboard');
  assert.equal(sanitizeRedirectPath('//evil.com/phish'), '/dashboard');
  assert.equal(sanitizeRedirectPath('/meetings?code=ABC-DEF-GHI'), '/meetings?code=ABC-DEF-GHI');

  const { state, nonce } = createOAuthState({ redirectPath: '/room/123' });
  assert.throws(() => verifyOAuthState(state, 'wrong-nonce'), { code: 'OAUTH_CSRF_MISMATCH' });

  const verified = verifyOAuthState(state, nonce);
  assert.equal(verified.redirectPath, '/room/123');

  // Replay must be rejected
  assert.throws(() => verifyOAuthState(state, nonce), { code: 'REPLAYED_OAUTH_STATE' });

  // Tampered state must be rejected
  const [payload] = state.split('.');
  assert.throws(() => verifyOAuthState(`${payload}.tampered`, nonce), { code: 'INVALID_OAUTH_STATE' });
});

test('OAuth exchange code is strictly single-use', async () => {
  const code = createOAuthExchangeCode({
    user: { id: 'u-1', email: 'alice@example.com' },
    session: { access_token: 'tok-1', refresh_token: 'ref-1' },
    profile: { id: 'u-1', display_name: 'Alice' }
  });

  const first = consumeOAuthExchangeCode(code);
  assert.equal(first.user.email, 'alice@example.com');
  assert.throws(() => consumeOAuthExchangeCode(code), { code: 'INVALID_EXCHANGE_CODE' });

  const apiRes = await request(app)
    .post('/api/auth/google/exchange')
    .send({ code });
  assert.equal(apiRes.status, 400);
  assert.equal(apiRes.body.error.code, 'INVALID_EXCHANGE_CODE');
});

test('GET /api/auth/google builds real Google OAuth URL and callback handles user cancellation safely', async () => {
  env.encryptionKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  await withEnvSnapshot(
    {
      isProd: false,
      frontendUrl: 'http://localhost:5173',
      backendUrl: 'http://localhost:4000',
      googleClientId: '',
      googleClientSecret: ''
    },
    async () => {
      const unconfigured = await request(app).get('/api/auth/google');
      assert.equal(unconfigured.status, 503);
      assert.equal(unconfigured.body.error.code, 'GOOGLE_OAUTH_NOT_CONFIGURED');
    }
  );

  await withEnvSnapshot(
    {
      isProd: false,
      frontendUrl: 'http://localhost:5173',
      backendUrl: 'http://localhost:4000',
      googleClientId: 'mock-client-id.apps.googleusercontent.com',
      googleClientSecret: 'mock-client-secret',
      googleRedirectUri: ''
    },
    async () => {
      const startRes = await request(app).get('/api/auth/google?redirect=/meetings');
      assert.equal(startRes.status, 302);
      const location = startRes.headers.location;
      assert.ok(location.startsWith('https://accounts.google.com/o/oauth2/v2/auth'));
      const parsed = new URL(location);
      assert.equal(parsed.searchParams.get('client_id'), 'mock-client-id.apps.googleusercontent.com');
      assert.equal(parsed.searchParams.get('redirect_uri'), 'http://localhost:4000/api/auth/google/callback');
      assert.equal(parsed.searchParams.get('scope'), 'openid email profile');
      assert.ok(startRes.headers['set-cookie']?.some((c) => c.includes('vyra_oauth_nonce=')));

      const cancelRes = await request(app).get('/api/auth/google/callback?error=access_denied');
      assert.equal(cancelRes.status, 302);
      assert.ok(cancelRes.headers.location.startsWith('http://localhost:5173/login'));
      assert.ok(cancelRes.headers.location.includes('oauth_error=cancelled'));
    }
  );
});

test('getCapabilityStatus accurately reflects email and OAuth configuration', async () => {
  await withEnvSnapshot(
    {
      googleClientId: 'cid',
      googleClientSecret: 'csec',
      emailProvider: 'smtp',
      smtpHost: 'smtp.gmail.com',
      smtpUser: 'user@gmail.com',
      smtpPass: 'app-pass',
      emailFrom: ''
    },
    () => {
      const caps = getCapabilityStatus();
      assert.equal(caps.googleOAuthConfigured, true);
      assert.equal(caps.emailConfigured, true);
    }
  );
});
