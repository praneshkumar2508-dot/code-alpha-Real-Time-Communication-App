import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import {
  SUPPORTED_LANGUAGES,
  getLanguageInfo,
  isSupportedLanguage,
  resolveTranslationProvider,
  translateText
} from '../src/services/translation.service.js';
import { DEFAULT_CAMPUS_CONNECT_PROJECT } from '../src/routes/walkthrough.routes.js';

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

test('GET /api/config exposes supportedLanguages & translationConfigured without leaking keys', async () => {
  await withEnvSnapshot(
    {
      googleTranslateApiKey: 'secret-google-translate-key',
      translationApiKey: 'secret-custom-translation-key'
    },
    async () => {
      const res = await request(app).get('/api/config');
      assert.equal(res.status, 200);
      assert.equal(res.body.capabilities.translationConfigured, true);
      assert.ok(Array.isArray(res.body.supportedLanguages));
      const codes = res.body.supportedLanguages.map((l) => l.code);
      assert.deepEqual(codes, ['en', 'ta', 'hi']);
      const serialized = JSON.stringify(res.body);
      assert.ok(!serialized.includes('secret-google-translate-key'));
      assert.ok(!serialized.includes('secret-custom-translation-key'));
    }
  );
});

test('Language metadata supports English, Tamil, and Hindi and rejects unsupported codes', () => {
  assert.equal(SUPPORTED_LANGUAGES.length, 3);
  assert.equal(isSupportedLanguage('en'), true);
  assert.equal(isSupportedLanguage('ta'), true);
  assert.equal(isSupportedLanguage('hi'), true);
  assert.equal(isSupportedLanguage('zz'), false);
  assert.equal(getLanguageInfo('ta')?.speechLocale, 'ta-IN');
});

test('translateText validates input, handles same-language, and fails loudly when unconfigured', async () => {
  await assert.rejects(() => translateText({ text: '   ', sourceLang: 'en', targetLang: 'ta' }), {
    code: 'EMPTY_TEXT',
    status: 400
  });

  await assert.rejects(() => translateText({ text: 'Hello', sourceLang: 'en', targetLang: 'xx' }), {
    code: 'UNSUPPORTED_LANGUAGE',
    status: 400
  });

  const sameLang = await translateText({ text: 'Vanakkam team', sourceLang: 'ta', targetLang: 'ta' });
  assert.equal(sameLang.translatedText, 'Vanakkam team');
  assert.equal(sameLang.provider, 'same-language');

  await withEnvSnapshot(
    {
      googleTranslateApiKey: '',
      translationApiUrl: '',
      geminiApiKey: '',
      openaiApiKey: ''
    },
    async () => {
      assert.equal(resolveTranslationProvider(), null);
      await assert.rejects(() => translateText({ text: 'Good morning', sourceLang: 'en', targetLang: 'ta' }), {
        code: 'TRANSLATION_NOT_CONFIGURED',
        status: 503
      });
    }
  );
});

test('translateText uses Google Translate provider cleanly and surfaces upstream HTTP errors', async () => {
  const originalFetch = globalThis.fetch;
  try {
    await withEnvSnapshot(
      {
        googleTranslateApiKey: 'test-gt-key',
        translationApiUrl: ''
      },
      async () => {
        globalThis.fetch = async (url, init) => {
          assert.ok(String(url).includes('translation.googleapis.com/language/translate/v2'));
          const body = JSON.parse(init.body);
          assert.equal(body.source, 'ta');
          assert.equal(body.target, 'en');
          return {
            ok: true,
            json: async () => ({
              data: { translations: [{ translatedText: 'Let us begin student registration.' }] }
            })
          };
        };

        const out = await translateText({
          text: 'மாணவர் பதிவைத் தொடங்குவோம்.',
          sourceLang: 'ta',
          targetLang: 'en'
        });
        assert.equal(out.provider, 'google-translate');
        assert.equal(out.translatedText, 'Let us begin student registration.');

        globalThis.fetch = async () => ({
          ok: false,
          status: 403,
          text: async () => 'API key invalid'
        });

        await assert.rejects(
          () => translateText({ text: 'Hello team', sourceLang: 'en', targetLang: 'hi' }),
          {
            code: 'TRANSLATION_FAILED',
            status: 502
          }
        );
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Campus Connect AI default template keeps sample members isolated and defines all 4 topics', () => {
  assert.equal(DEFAULT_CAMPUS_CONNECT_PROJECT.name, 'Campus Connect AI');
  assert.equal(DEFAULT_CAMPUS_CONNECT_PROJECT.topics.length, 4);
  const topicTitles = DEFAULT_CAMPUS_CONNECT_PROJECT.topics.map((t) => t.title);
  assert.deepEqual(topicTitles, [
    '1. Student Registration',
    '2. Campus Event Management',
    '3. Student Communication',
    '4. AI-Based Recommendations'
  ]);
  for (const m of DEFAULT_CAMPUS_CONNECT_PROJECT.sampleMembers) {
    assert.ok(m.member_name.includes('(Sample)'));
    assert.ok(m.member_email.endsWith('.example'));
  }
});

test('Language Bridge, Projects, and Walkthrough endpoints require valid authentication', async () => {
  const meetingId = '00000000-0000-4000-8000-000000000001';
  const projectId = '00000000-0000-4000-8000-000000000002';

  const checks = [
    request(app).get('/api/meetings/languages'),
    request(app).post(`/api/meetings/${meetingId}/translate`).send({ text: 'Hello', sourceLang: 'en', targetLang: 'ta' }),
    request(app).post(`/api/meetings/${meetingId}/subtitles`).send({ text: 'Hello', sourceLang: 'en', targetLang: 'ta' }),
    request(app).post(`/api/meetings/${meetingId}/decisions`).send({ title: 'Decision' }),
    request(app).get('/api/projects'),
    request(app).post('/api/projects').send({ name: 'Test Project' }),
    request(app).post(`/api/projects/${projectId}/tasks`).send({ title: 'Task 1' }),
    request(app).get('/api/walkthrough/state'),
    request(app).post('/api/walkthrough/start').send({ restart: false }),
    request(app).post('/api/walkthrough/setup-project').send({ name: 'Campus Connect AI', description: 'Demo' }),
    request(app).post('/api/walkthrough/planning-meeting').send({}),
    request(app).post('/api/walkthrough/planning-summary').send({}),
    request(app).post('/api/walkthrough/followup-meeting').send({})
  ];

  const responses = await Promise.all(checks);
  for (const res of responses) {
    assert.equal(res.status, 401);
  }
});
