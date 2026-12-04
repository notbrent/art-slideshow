import { expect, test } from 'bun:test';

import {
  computeArtworkOledDimmer,
  evaluateGalleryHours,
  formatArtist,
  getTimeOfDayProfile,
} from './ambiance';
import type { CatalogueEntry } from './catalogue';
import {
  bumpPenaltyMap,
  recordRecentId,
  recordSeenId,
  sanitizePreferences,
  toggleIdInList,
} from './preferences';

test('getTimeOfDayProfile applies smooth twilight ramp and evening scrim at night', () => {
  expect(getTimeOfDayProfile(22).isEvening).toBe(true);
  expect(getTimeOfDayProfile(22).eveningScrimOpacity).toBe(0.14);
  expect(getTimeOfDayProfile(22).oledDimmerOpacity).toBe(0.26);
  expect(getTimeOfDayProfile(3).isEvening).toBe(true);
  expect(getTimeOfDayProfile(14).isEvening).toBe(false);
  expect(getTimeOfDayProfile(14).eveningScrimOpacity).toBe(0);
  expect(getTimeOfDayProfile(14).oledDimmerOpacity).toBe(0.14);

  // Smooth dusk ramp at 19:00 sits cleanly halfway between day and night
  const dusk = getTimeOfDayProfile(19, 0);
  expect(dusk.oledDimmerOpacity).toBe(0.2);
  expect(dusk.eveningScrimOpacity).toBe(0.07);
});

test('computeArtworkOledDimmer adapts to measured pixel luminance and display state', () => {
  const day = getTimeOfDayProfile(14);
  const darkWork: CatalogueEntry = {
    id: 'dark',
    source: 'nga',
    url: 'https://example.com/dark.jpg',
    width: 2000,
    height: 1500,
    title: 'Nocturne',
    artist: 'Whistler',
    date: '1875',
    rights: 'CC0',
    type: 'Painting',
    luma: 22,
    lumaP95: 48,
  };
  const brightWork: CatalogueEntry = {
    ...darkWork,
    id: 'bright',
    luma: 84,
    lumaP95: 98,
  };

  expect(computeArtworkOledDimmer(darkWork, day, 'sdr')).toBe(0.14);
  expect(computeArtworkOledDimmer(brightWork, day, 'sdr')).toBeCloseTo(0.285, 2);
  expect(computeArtworkOledDimmer(darkWork, day, 'hdr')).toBeCloseTo(0.28, 2);
  expect(computeArtworkOledDimmer(darkWork, day, 'unknown')).toBeCloseTo(0.19, 2);
  expect(computeArtworkOledDimmer(darkWork, day, 'hdr', true)).toBe(0.68);
});

test('evaluateGalleryHours enforces open/close windows and Smart Night nocturnes', () => {
  expect(evaluateGalleryHours('off', 2)).toEqual({ isOpen: true, preferNocturnes: false });
  expect(evaluateGalleryHours('smart-night', 14)).toEqual({ isOpen: true, preferNocturnes: false });
  expect(evaluateGalleryHours('smart-night', 21)).toEqual({ isOpen: true, preferNocturnes: true });
  expect(evaluateGalleryHours('smart-night', 2)).toEqual({ isOpen: false, preferNocturnes: true });
  expect(evaluateGalleryHours('evening', 12).isOpen).toBe(false);
  expect(evaluateGalleryHours('evening', 19).isOpen).toBe(true);
});

test('formatArtist splits biography from artist name cleanly', () => {
  expect(formatArtist('Claude Monet (French, 1840–1926)')).toEqual({
    name: 'Claude Monet',
    detail: 'French, 1840–1926',
  });
  expect(formatArtist('Unknown')).toEqual({ name: 'Unknown', detail: '' });
  expect(formatArtist('')).toEqual({ name: '', detail: '' });
});

test('sanitizePreferences migrates legacy frame modes & uncapped paces (15m/30m/stay -> 5m)', () => {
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
    sessionDuration: '2h',
    galleryHours: 'off',
    favoriteIds: ['a', 'b'],
    hiddenIds: ['x'],
    seenIds: ['s1', 's2'],
    recentIds: [],
    artistPenalties: {},
    stylePenalties: {},
  });

  const migrated = sanitizePreferences({
    frameMode: 'dark-gallery',
    panelLayout: 'sidebar',
    autoCaption: false,
    suppressHdrWarning: true,
    sessionDuration: '1h',
    galleryHours: 'smart-night',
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
    recentIds: ['r1', 'r2', 'r1'],
    artistPenalties: { 'Claude Monet': 2 },
  });
  expect(migrated.frameMode).toBe('obsidian-mat');
  expect(migrated.panelLayout).toBe('sidebar');
  expect(migrated.autoCaption).toBe(false);
  expect(migrated.suppressHdrWarning).toBe(true);
  expect(migrated.sessionDuration).toBe('1h');
  expect(migrated.galleryHours).toBe('smart-night');
  expect(migrated.collectionFilter).toBe('oil-paintings');
  expect(migrated.recentIds).toEqual(['r1', 'r2']);
  expect(migrated.artistPenalties).toEqual({ 'Claude Monet': 2 });
  // Legacy 'stay' pace migrates strictly to the 5-minute OLED ceiling.
  expect(migrated.galleryFilters).toEqual({
    exhibition: 'evening-nocturnes',
    museum: 'nga',
    subject: 'landscape',
    orientation: 'landscape',
    mood: 'dark',
    pace: '5m',
  });
});

test('recordSeenId, recordRecentId, bumpPenaltyMap, and toggleIdInList maintain clean state', () => {
  expect(recordSeenId(['a', 'b', 'c'], 'a')).toEqual(['b', 'c', 'a']);
  expect(recordRecentId(['a', 'b'], 'a')).toEqual(['b', 'a']);
  expect(bumpPenaltyMap({}, 'Monet', 2)).toEqual({ Monet: 2 });
  expect(toggleIdInList(['a'], 'b')).toEqual({ list: ['a', 'b'], included: true });
  expect(toggleIdInList(['a', 'b'], 'a')).toEqual({ list: ['b'], included: false });
});
