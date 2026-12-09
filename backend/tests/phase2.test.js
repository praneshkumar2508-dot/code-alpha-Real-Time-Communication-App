import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { normalizeMeetingCode } from '../src/services/meeting.service.js';
import { buildIceServers, createMediaConnectionConfig } from '../src/services/livekit.service.js';

const app = createApp();

test('normalizeMeetingCode formats 9-char alphanumeric codes into XXX-XXX-XXX', () => {
  assert.equal(normalizeMeetingCode('abc def ghi'), 'ABC-DEF-GHI');
  assert.equal(normalizeMeetingCode('xyz234567'), 'XYZ-234-567');
});

test('Protected meeting routes reject unauthenticated access with 401', async () => {
  const res1 = await request(app).post('/api/meetings').send({ title: 'Test' });
  assert.equal(res1.status, 401);

  const res2 = await request(app).get('/api/meetings/lookup/ABC-DEF-GHI');
  assert.equal(res2.status, 401);

  const res3 = await request(app).post('/api/meetings/123/media-token');
  assert.equal(res3.status, 401);
});

test('createMediaConnectionConfig provides ICE servers and fallback or LiveKit mode', async () => {
  const servers = buildIceServers();
  assert.ok(servers.length >= 2);
  const config = await createMediaConnectionConfig({
    meeting: { id: '00000000-0000-4000-8000-000000000001' },
    participant: { display_name: 'Tester', role: 'host' },
    user: { id: '00000000-0000-4000-8000-000000000002' }
  });
  assert.ok(['livekit-sfu', 'webrtc-signaling-fallback'].includes(config.mode));
  assert.equal(config.roomName, 'vyra-00000000-0000-4000-8000-000000000001');
});
