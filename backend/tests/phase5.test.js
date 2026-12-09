import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { normalizeBaseUrl } from '../src/services/teamflow.service.js';

const app = createApp();

test('normalizeBaseUrl accepts valid http/https and blocks cloud metadata SSRF hosts', () => {
  assert.equal(normalizeBaseUrl('http://127.0.0.1:8000/'), 'http://127.0.0.1:8000');
  assert.throws(() => normalizeBaseUrl('http://169.254.169.254/latest'), /not permitted/i);
  assert.throws(() => normalizeBaseUrl('ftp://example.com'), /http or https/i);
});

test('Phase 5 TeamFlow routes require authentication', async () => {
  const routes = [
    ['get', '/api/teamflow/status'],
    ['post', '/api/teamflow/connect'],
    ['get', '/api/teamflow/projects'],
    ['post', '/api/teamflow/meetings/00000000-0000-4000-8000-000000000001/push-tasks']
  ];
  for (const [method, path] of routes) {
    const res = await request(app)[method](path);
    assert.equal(res.status, 401);
  }
});
