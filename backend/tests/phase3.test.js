import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { ALLOWED_MIME_TYPES, MAX_FILE_SIZE_BYTES, sanitizeFilename } from '../src/routes/files.routes.js';

const app = createApp();

test('sanitizeFilename strips directory traversal and unsafe characters', () => {
  assert.equal(sanitizeFilename('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeFilename('Q4 report (final)!.pdf'), 'Q4_report__final__.pdf');
});

test('File upload policy enforces 20MB limit and safe MIME allowlist', () => {
  assert.equal(MAX_FILE_SIZE_BYTES, 20 * 1024 * 1024);
  assert.ok(ALLOWED_MIME_TYPES.has('application/pdf'));
  assert.ok(ALLOWED_MIME_TYPES.has('image/png'));
  assert.ok(!ALLOWED_MIME_TYPES.has('application/x-msdownload'));
  assert.ok(!ALLOWED_MIME_TYPES.has('text/html'));
});

test('Phase 3 chat, files, and whiteboard routes require authentication', async () => {
  const endpoints = [
    { method: 'get', path: '/api/meetings/00000000-0000-4000-8000-000000000001/chat' },
    { method: 'post', path: '/api/meetings/00000000-0000-4000-8000-000000000001/chat' },
    { method: 'get', path: '/api/meetings/00000000-0000-4000-8000-000000000001/files' },
    { method: 'get', path: '/api/meetings/00000000-0000-4000-8000-000000000001/whiteboard' },
    { method: 'put', path: '/api/meetings/00000000-0000-4000-8000-000000000001/whiteboard' }
  ];

  for (const ep of endpoints) {
    const res = await request(app)[ep.method](ep.path);
    assert.equal(res.status, 401);
  }
});
