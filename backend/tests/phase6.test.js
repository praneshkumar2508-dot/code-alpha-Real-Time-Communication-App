import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp();

test('GET /api/history requires authentication', async () => {
  const res = await request(app).get('/api/history?q=sprint');
  assert.equal(res.status, 401);
  assert.equal(res.body.error.code, 'UNAUTHORIZED');
});

test('Unknown API route returns safe structured 404 JSON', async () => {
  const res = await request(app).get('/api/nonexistent-endpoint');
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, 'NOT_FOUND');
});

test('Rate limit and Helmet security headers are applied on /api responses', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.ok(res.headers['ratelimit-limit'] || res.headers['ratelimit']);
});
