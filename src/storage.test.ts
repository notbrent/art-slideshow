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
    panelLayout: 'invalid-layout',
    autoCaption: 'nope',
    collectionFilter: 'invalid-filter',
    favoriteIds: ['a', 'a', 123, 'b'],
    hiddenIds: ['x'],
    seenIds: ['s1', 's2', 's1'],
  });
  expect(clean).toEqual({
    frameMode: null,
    collectionFilter: null,
    galleryFilters: {
      exhibition: 'all',
      museum: 'all',
      subject: 'all',
      orientation: 'all',
      mood: 'all',
      pace: '5m',
    },
    panelLayout: 'deck',
    autoCaption: true,
    suppressHdrWarning: false,
    favoriteIds: ['a', 'b'],
    hiddenIds: ['x'],
    seenIds: ['s1', 's2'],
  });

  const migrated = sanitizePreferences({
    frameMode: 'dark-gallery',
    panelLayout: 'sidebar',
    autoCaption: false,
    suppressHdrWarning: true,
    collectionFilter: 'oil-paintings',
    galleryFilters: {
      exhibition: 'evening-nocturnes',
      museum: 'nga',
      subject: 'landscape',
      orientation: 'landscape',
      mood: 'dark',
      pace: 'stay',
    },
    favoriteIds: [],
    hiddenIds: [],
    seenIds: [],
  });
  expect(migrated.frameMode).toBe('obsidian-mat');
  expect(migrated.panelLayout).toBe('sidebar');
  expect(migrated.autoCaption).toBe(false);
  expect(migrated.suppressHdrWarning).toBe(true);
  expect(migrated.collectionFilter).toBe('oil-paintings');
  expect(migrated.galleryFilters).toEqual({
    exhibition: 'evening-nocturnes',
    museum: 'nga',
    subject: 'landscape',
    orientation: 'landscape',
    mood: 'dark',
    pace: 'stay',
  });
});

test('recordSeenId and toggleIdInList maintain clean uniqueness', () => {
  expect(recordSeenId(['a', 'b', 'c'], 'a')).toEqual(['b', 'c', 'a']);
  expect(toggleIdInList(['a'], 'b')).toEqual({ list: ['a', 'b'], included: true });
  expect(toggleIdInList(['a', 'b'], 'a')).toEqual({ list: ['b'], included: false });
});
