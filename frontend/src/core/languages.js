import { getState } from './store.js';

export const FALLBACK_LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English', speechLocale: 'en-US' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', speechLocale: 'ta-IN' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', speechLocale: 'hi-IN' }
];

export function getSupportedLanguages() {
  const configured = getState().config?.supportedLanguages;
  return Array.isArray(configured) && configured.length > 0 ? configured : FALLBACK_LANGUAGES;
}

export function getLanguageMeta(code) {
  const langs = getSupportedLanguages();
  return langs.find((l) => l.code === code) || { code, name: code.toUpperCase(), nativeName: code, speechLocale: 'en-US' };
}
