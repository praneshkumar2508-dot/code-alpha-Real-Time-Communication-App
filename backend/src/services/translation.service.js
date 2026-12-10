import { env } from '../config/env.js';
import { HttpError } from '../middleware/auth.js';

export const SUPPORTED_LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English', speechLocale: 'en-US' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', speechLocale: 'ta-IN' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', speechLocale: 'hi-IN' }
];

const LANGUAGE_MAP = new Map(SUPPORTED_LANGUAGES.map((l) => [l.code, l]));

export function getLanguageInfo(code) {
  return LANGUAGE_MAP.get(String(code || '').trim().toLowerCase()) || null;
}

export function isSupportedLanguage(code) {
  return Boolean(getLanguageInfo(code));
}

export function resolveTranslationProvider() {
  if (env.googleTranslateApiKey) return 'google-translate';
  if (env.translationApiUrl) return 'custom-endpoint';
  if (env.aiProvider === 'openai' && env.openaiApiKey) return 'openai';
  if (env.geminiApiKey) return 'gemini';
  if (env.openaiApiKey) return 'openai';
  return null;
}

export function isTranslationConfigured() {
  return Boolean(resolveTranslationProvider());
}

async function fetchWithTimeout(url, options, timeoutMs = 9000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new HttpError(504, 'TRANSLATION_TIMEOUT', 'Translation request timed out.');
    }
    throw new HttpError(502, 'TRANSLATION_NETWORK_ERROR', `Translation service unreachable: ${err.message}`);
  } finally {
    clearTimeout(timer);
  }
}

async function translateViaGoogle({ text, sourceLang, targetLang }) {
  const url = `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(env.googleTranslateApiKey)}`;
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      q: text,
      source: sourceLang,
      target: targetLang,
      format: 'text'
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new HttpError(502, 'TRANSLATION_FAILED', `Google Translate failed (${res.status}): ${errText.slice(0, 160)}`);
  }

  const data = await res.json();
  const translated = data?.data?.translations?.[0]?.translatedText;
  if (!translated) {
    throw new HttpError(502, 'TRANSLATION_FAILED', 'Google Translate returned an empty translation.');
  }
  return String(translated).trim();
}

async function translateViaCustomEndpoint({ text, sourceLang, targetLang }) {
  const url = `${env.translationApiUrl}/translate`;
  const payload = {
    q: text,
    source: sourceLang,
    target: targetLang,
    format: 'text',
    ...(env.translationApiKey ? { api_key: env.translationApiKey } : {})
  };
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    throw new HttpError(502, 'TRANSLATION_FAILED', `Translation endpoint returned status ${res.status}.`);
  }

  const data = await res.json();
  const translated = data?.translatedText || data?.translation;
  if (!translated) {
    throw new HttpError(502, 'TRANSLATION_FAILED', 'Translation endpoint returned an empty result.');
  }
  return String(translated).trim();
}

async function translateViaGemini({ text, sourceInfo, targetInfo }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiModel)}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;
  const prompt = `Translate the following spoken meeting utterance from ${sourceInfo.name} (${sourceInfo.code}) to ${targetInfo.name} (${targetInfo.code}). Preserve meaning and tone accurately. Return ONLY the translated text without quotes, labels, or explanation.\n\nUtterance:\n${text}`;

  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.1 }
    })
  });

  if (!res.ok) {
    throw new HttpError(502, 'TRANSLATION_FAILED', `Gemini translation failed with status ${res.status}.`);
  }
  const data = await res.json();
  const translated = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!translated) {
    throw new HttpError(502, 'TRANSLATION_FAILED', 'Gemini returned an empty translation.');
  }
  return String(translated).trim();
}

async function translateViaOpenAI({ text, sourceInfo, targetInfo }) {
  const res = await fetchWithTimeout('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.openaiApiKey}`
    },
    body: JSON.stringify({
      model: env.openaiModel,
      temperature: 0.1,
      messages: [
        {
          role: 'system',
          content: `You are a real-time meeting translator. Translate accurately from ${sourceInfo.name} to ${targetInfo.name}. Output ONLY the translated text.`
        },
        { role: 'user', content: text }
      ]
    })
  });

  if (!res.ok) {
    throw new HttpError(502, 'TRANSLATION_FAILED', `OpenAI translation failed with status ${res.status}.`);
  }
  const data = await res.json();
  const translated = data?.choices?.[0]?.message?.content;
  if (!translated) {
    throw new HttpError(502, 'TRANSLATION_FAILED', 'OpenAI returned an empty translation.');
  }
  return String(translated).trim();
}

export async function translateText({ text, sourceLang, targetLang }) {
  const cleanText = String(text || '').trim();
  if (!cleanText) {
    throw new HttpError(400, 'EMPTY_TEXT', 'Text to translate cannot be empty.');
  }

  const sourceInfo = getLanguageInfo(sourceLang);
  const targetInfo = getLanguageInfo(targetLang);
  if (!sourceInfo || !targetInfo) {
    throw new HttpError(
      400,
      'UNSUPPORTED_LANGUAGE',
      `Supported languages are: ${SUPPORTED_LANGUAGES.map((l) => `${l.name} (${l.code})`).join(', ')}.`
    );
  }

  if (sourceInfo.code === targetInfo.code) {
    return {
      originalText: cleanText,
      translatedText: cleanText,
      sourceLang: sourceInfo.code,
      targetLang: targetInfo.code,
      provider: 'same-language'
    };
  }

  const provider = resolveTranslationProvider();
  if (!provider) {
    throw new HttpError(
      503,
      'TRANSLATION_NOT_CONFIGURED',
      'Live translation is not configured on the backend. Set GOOGLE_TRANSLATE_API_KEY, GEMINI_API_KEY, OPENAI_API_KEY, or TRANSLATION_API_URL in backend/.env.'
    );
  }

  let translatedText = '';
  if (provider === 'google-translate') {
    translatedText = await translateViaGoogle({ text: cleanText, sourceLang: sourceInfo.code, targetLang: targetInfo.code });
  } else if (provider === 'custom-endpoint') {
    translatedText = await translateViaCustomEndpoint({ text: cleanText, sourceLang: sourceInfo.code, targetLang: targetInfo.code });
  } else if (provider === 'gemini') {
    translatedText = await translateViaGemini({ text: cleanText, sourceInfo, targetInfo });
  } else {
    translatedText = await translateViaOpenAI({ text: cleanText, sourceInfo, targetInfo });
  }

  return {
    originalText: cleanText,
    translatedText,
    sourceLang: sourceInfo.code,
    targetLang: targetInfo.code,
    provider
  };
}
