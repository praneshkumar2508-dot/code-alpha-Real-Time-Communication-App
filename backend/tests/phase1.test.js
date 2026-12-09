import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { decryptSecret, encryptSecret, generateMeetingCode } from '../src/utils/crypto.js';
import { env } from '../src/config/env.js';

const app = createApp();

test('GET /api/health returns service ok and capabilities', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
  assert.equal(res.body.service, 'vyra-backend');
  assert.ok(res.body.capabilities);
});

test('GET /api/config returns public config without leaking secrets', async () => {
  const res = await request(app).get('/api/config');
  assert.equal(res.status, 200);
  assert.equal(res.body.appName, 'VYRA');
  const serialized = JSON.stringify(res.body);
  if (env.supabaseServiceRoleKey) {
    assert.ok(!serialized.includes(env.supabaseServiceRoleKey));
  }
  if (env.encryptionKey) {
    assert.ok(!serialized.includes(env.encryptionKey));
  }
  assert.equal(res.body.supabaseServiceRoleKey, undefined);
});

test('Protected Phase 1 routes reject missing Bearer tokens with 401', async () => {
  const endpoints = [
    { method: 'get', path: '/api/auth/me' },
    { method: 'get', path: '/api/profile' },
    { method: 'patch', path: '/api/profile' },
    { method: 'get', path: '/api/dashboard' }
  ];

  for (const ep of endpoints) {
    const res = await request(app)[ep.method](ep.path);
    assert.equal(res.status, 401, `Expected 401 on ${ep.method.toUpperCase()} ${ep.path}`);
    assert.equal(res.body.error.code, 'UNAUTHORIZED');
  }
});

test('POST /api/auth/register validates email, password, and displayName', async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email: 'not-an-email', password: 'short', displayName: 'A' });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  assert.ok(Array.isArray(res.body.error.details));
  assert.ok(res.body.error.details.length >= 3);
});

test('POST /api/auth/resend-confirmation validates email', async () => {
  const res = await request(app)
    .post('/api/auth/resend-confirmation')
    .send({ email: 'bad-email' });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'VALIDATION_ERROR');
});

test('Crypto helpers encrypt/decrypt secrets and generate valid meeting codes', () => {
  process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  env.encryptionKey = process.env.ENCRYPTION_KEY;

  const secret = 'tf_jwt_sample_token_12345';
  const encrypted = encryptSecret(secret);
  assert.notEqual(encrypted, secret);
  assert.equal(decryptSecret(encrypted), secret);

  const code = generateMeetingCode();
  assert.match(code, /^[A-Z2-9]{3}-[A-Z2-9]{3}-[A-Z2-9]{3}$/);
});
