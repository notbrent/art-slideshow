import { expect, test } from 'bun:test';

import { formatArtist, getTimeOfDayProfile } from './ambiance';
import { recordSeenId, sanitizePreferences, toggleIdInList } from './preferences';

test('getTimeOfDayProfile applies evening scrim at night and none in daytime', () => {
  expect(getTimeOfDayProfile(22).isEvening).toBe(true);
  expect(getTimeOfDayProfile(22).eveningScrimOpacity).toBeGreaterThan(0);
  expect(getTimeOfDayProfile(3).isEvening).toBe(true);
  expect(getTimeOfDayProfile(14).isEvening).toBe(false);
  expect(getTimeOfDayProfile(14).eveningScrimOpacity).toBe(0);
});

test('formatArtist splits biography from artist name cleanly', () => {
  expect(formatArtist('Claude Monet (French, 1840–1926)')).toEqual({
    name: 'Claude Monet',
    detail: 'French, 1840–1926',
  });
  expect(formatArtist('Unknown')).toEqual({ name: 'Unknown', detail: '' });
  expect(formatArtist('')).toEqual({ name: '', detail: '' });
});

test('sanitizePreferences migrates legacy frame modes, validates collection filters, and deduplicates ID lists', () => {
  const clean = sanitizePreferences({
    frameMode: 'not-a-mode',
    resizeMode: 'invalid-resize',
    collectionFilter: 'invalid-filter',
    favoriteIds: ['a', 'a', 123, 'b'],
    hiddenIds: ['x'],
    seenIds: ['s1', 's2', 's1'],
  });
  expect(clean).toEqual({
    frameMode: null,
    resizeMode: null,
    collectionFilter: null,
    favoriteIds: ['a', 'b'],
    hiddenIds: ['x'],
    seenIds: ['s1', 's2'],
  });

  const migrated = sanitizePreferences({
    frameMode: 'dark-gallery',
    resizeMode: 'smart-cover',
    collectionFilter: 'oil-paintings',
    favoriteIds: [],
    hiddenIds: [],
    seenIds: [],
  });
  expect(migrated.frameMode).toBe('obsidian-mat');
  expect(migrated.resizeMode).toBe('smart-cover');
  expect(migrated.collectionFilter).toBe('oil-paintings');
});

test('recordSeenId and toggleIdInList maintain clean uniqueness', () => {
  expect(recordSeenId(['a', 'b', 'c'], 'a')).toEqual(['b', 'c', 'a']);
  expect(toggleIdInList(['a'], 'b')).toEqual({ list: ['a', 'b'], included: true });
  expect(toggleIdInList(['a', 'b'], 'a')).toEqual({ list: ['b'], included: false });
});
