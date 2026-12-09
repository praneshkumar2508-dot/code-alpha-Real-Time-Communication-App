import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { buildExtractiveFallback } from '../src/services/ai.service.js';

const app = createApp();

test('buildExtractiveFallback extracts decisions and action items strictly from meeting evidence', () => {
  const result = buildExtractiveFallback({
    meeting: { title: 'API Sync', agenda: 'Finalize auth' },
    transcripts: [
      { speaker_name: 'Alice', text: 'We decided to use PostgreSQL RLS for tenant isolation.', is_bookmarked: true },
      { speaker_name: 'Bob', text: 'I will implement the rate limiter by Friday.', is_bookmarked: false }
    ],
    notes: [],
    chatMessages: []
  });

  assert.equal(result.model_used, 'extractive-fallback');
  assert.ok(result.summary_text.includes('API Sync'));
  assert.ok(result.decisions.length >= 1);
  assert.ok(result.action_items.length >= 1);
  assert.equal(result.action_items[0].suggested_owner, 'Bob');
});

test('Phase 4 intelligence endpoints require authentication', async () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const routes = [
    ['get', `/api/meetings/${id}/intelligence`],
    ['post', `/api/meetings/${id}/transcript`],
    ['post', `/api/meetings/${id}/notes`],
    ['post', `/api/meetings/${id}/intelligence/generate`],
    ['patch', `/api/meetings/${id}/consent`]
  ];
  for (const [method, path] of routes) {
    const res = await request(app)[method](path);
    assert.equal(res.status, 401);
  }
});
