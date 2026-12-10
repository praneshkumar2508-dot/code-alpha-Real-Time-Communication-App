import test from 'node:test';
import assert from 'node:assert/strict';
import {
  markOpeningExperienceShown,
  shouldShowOpeningExperience
} from '../src/components/OpeningExperience.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v))
  };
}

test('shouldShowOpeningExperience runs on first fresh session visit and skips repeat visits', () => {
  const storage = createMemoryStorage();

  assert.equal(
    shouldShowOpeningExperience({ pathname: '/dashboard', search: '', storage }),
    true
  );

  markOpeningExperienceShown(storage);

  assert.equal(
    shouldShowOpeningExperience({ pathname: '/dashboard', search: '', storage }),
    false
  );
  assert.equal(
    shouldShowOpeningExperience({ pathname: '/projects', search: '', storage }),
    false
  );
});

test('shouldShowOpeningExperience skips auth callbacks, password resets, and direct meeting links unless intro=1', () => {
  const storage = createMemoryStorage();

  assert.equal(
    shouldShowOpeningExperience({ pathname: '/auth/callback', search: '#code=abc', storage }),
    false
  );
  assert.equal(
    shouldShowOpeningExperience({ pathname: '/reset-password', search: '?token=123', storage }),
    false
  );
  assert.equal(
    shouldShowOpeningExperience({ pathname: '/room/1234', search: '', storage }),
    false
  );

  markOpeningExperienceShown(storage);
  assert.equal(
    shouldShowOpeningExperience({ pathname: '/dashboard', search: '?intro=1', storage }),
    true
  );
});
