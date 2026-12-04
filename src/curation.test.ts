import { expect, test } from 'bun:test';

import type { CatalogueEntry } from './catalogue';
import {
  artistKey,
  artworkWeight,
  DEFAULT_GALLERY_FILTERS,
  GalleryCurator,
  matchesCollectionFilter,
  matchesGalleryFilters,
  nextCollectionFilter,
  parseYear,
  summarizeGalleryFilters,
} from './curation';

function makeWork(id: string, overrides: Partial<CatalogueEntry> = {}): CatalogueEntry {
  return {
    id,
    source: 'cleveland',
    url: `https://example.com/${id}.jpg`,
    width: 3400,
    height: 2500,
    title: `Work ${id}`,
    artist: 'Claude Monet (French, 1840–1926)',
    date: '1888',
    rights: 'CC0',
    type: 'Painting',
    ...overrides,
  };
}

test('parseYear and artistKey extract clean metadata', () => {
  expect(parseYear('c. 1885–90')).toBe(1885);
  expect(parseYear('1642')).toBe(1642);
  expect(parseYear('undated')).toBeNull();
  expect(artistKey('Claude Monet (French, 1840–1926)')).toBe('Claude Monet');
  expect(artistKey('')).toBe('');
});

test('artworkWeight prioritizes paintings and landscapes over unattributed book leaves', () => {
  const painting = makeWork('p1', { type: 'Painting', width: 3400, height: 2400 });
  const leaf = makeWork('l1', {
    type: 'Print',
    width: 2200,
    height: 3400,
    artist: '',
    title: 'Page from a Missal',
  });
  expect(artworkWeight(painting)).toBeGreaterThan(artworkWeight(leaf) * 10);
});

test('GalleryCurator opens with a starter highlight, excludes hidden works, and groups into rooms', () => {
  const starter = makeWork('starter-1', { title: 'Antibes', localSource: 1 });
  const archive = Array.from({ length: 12 }, (_, i) =>
    makeWork(`m-${i}`, { title: `Monet Scene ${i}`, date: '1885' })
  );
  const curator = new GalleryCurator(archive, {
    starterEntries: [starter],
    hiddenIds: new Set(['m-0']),
    random: () => 0.1,
  });

  const first = curator.takeNext();
  expect(first?.entry.id).toBe('starter-1');
  expect(first?.roomTitle).toBe('Curated Highlights');

  const ids: string[] = [];
  for (let i = 0; i < 10; i++) {
    const next = curator.takeNext();
    if (next) ids.push(next.entry.id);
  }
  expect(ids).not.toContain('m-0');
});

test('matchesCollectionFilter separates colorful paintings from monochrome prints and ink scrolls', () => {
  const oil = makeWork('oil', { type: 'Painting', technique: 'oil on canvas' });
  const tempera = makeWork('temp', { type: 'Painting', technique: 'gum tempera, ink, and gold on paper' });
  const monoScroll = makeWork('scroll', { type: 'Painting', technique: 'hanging scroll; ink on paper' });
  const colorWoodblock = makeWork('wood', { type: 'Print', technique: 'color woodblock print' });
  const bwEtching = makeWork('etch', { type: 'Print', technique: 'etching' });
  const graphite = makeWork('draw', { type: 'Drawing', technique: 'graphite' });

  expect(matchesCollectionFilter(oil, 'color-paintings')).toBe(true);
  expect(matchesCollectionFilter(tempera, 'color-paintings')).toBe(true);
  expect(matchesCollectionFilter(monoScroll, 'color-paintings')).toBe(false);
  expect(matchesCollectionFilter(colorWoodblock, 'color-paintings')).toBe(false);
  expect(matchesCollectionFilter(bwEtching, 'color-paintings')).toBe(false);

  expect(matchesCollectionFilter(oil, 'oil-paintings')).toBe(true);
  expect(matchesCollectionFilter(tempera, 'oil-paintings')).toBe(false);

  expect(matchesCollectionFilter(colorWoodblock, 'color-art')).toBe(true);
  expect(matchesCollectionFilter(bwEtching, 'color-art')).toBe(false);
  expect(matchesCollectionFilter(graphite, 'color-art')).toBe(false);

  expect(matchesCollectionFilter(bwEtching, 'prints-drawings')).toBe(true);
  expect(matchesCollectionFilter(graphite, 'prints-drawings')).toBe(true);
  expect(matchesCollectionFilter(oil, 'prints-drawings')).toBe(false);

  expect(nextCollectionFilter('color-paintings')).toBe('oil-paintings');
  expect(nextCollectionFilter('all')).toBe('color-paintings');
});

test('matchesGalleryFilters composes curated exhibitions with museum, subject, orientation, and mood filters', () => {
  const ngaNocturne = makeWork('nga:1', {
    source: 'nga',
    width: 3840,
    height: 2160,
    subjects: ['night', 'seascape'],
    mood: 'dark',
    date: '1882',
  });
  const smkPortrait = makeWork('smk:1', {
    source: 'smk',
    width: 2000,
    height: 2800,
    subjects: ['portrait'],
    mood: 'warm',
    style: 'Nordic & Danish',
    date: '1840',
  });
  const ukiyoe = makeWork('cma:1', {
    source: 'cleveland',
    type: 'Print',
    technique: 'color woodblock print',
    artist: 'Utagawa Hiroshige (Japanese, 1797–1858)',
    style: 'Japanese Ukiyo-e',
    subjects: ['landscape'],
    width: 3200,
    height: 2100,
    date: '1833',
  });

  // Evening Nocturnes exhibition
  const nocturneFilters = { ...DEFAULT_GALLERY_FILTERS, exhibition: 'evening-nocturnes' as const };
  expect(matchesGalleryFilters(ngaNocturne, nocturneFilters)).toBe(true);
  expect(matchesGalleryFilters(smkPortrait, nocturneFilters)).toBe(false);

  // Japanese Woodblocks exhibition
  const ukiyoeFilters = { ...DEFAULT_GALLERY_FILTERS, exhibition: 'japanese-woodblocks' as const };
  expect(matchesGalleryFilters(ukiyoe, ukiyoeFilters)).toBe(true);
  expect(matchesGalleryFilters(ngaNocturne, ukiyoeFilters)).toBe(false);

  // Nordic & Dutch Seas exhibition
  const nordicFilters = { ...DEFAULT_GALLERY_FILTERS, exhibition: 'nordic-dutch-seas' as const };
  expect(matchesGalleryFilters(smkPortrait, nordicFilters)).toBe(true);
  expect(matchesGalleryFilters(ngaNocturne, nordicFilters)).toBe(true); // seascape!

  // Composed museum + orientation + mood filter
  const custom = {
    ...DEFAULT_GALLERY_FILTERS,
    museum: 'nga' as const,
    orientation: 'landscape' as const,
    mood: 'dark' as const,
  };
  expect(matchesGalleryFilters(ngaNocturne, custom)).toBe(true);
  expect(matchesGalleryFilters(smkPortrait, custom)).toBe(false);

  // Favorites exhibition
  const favs = new Set(['smk:1']);
  const favFilters = { ...DEFAULT_GALLERY_FILTERS, exhibition: 'favorites' as const };
  expect(matchesGalleryFilters(smkPortrait, favFilters, favs)).toBe(true);
  expect(matchesGalleryFilters(ngaNocturne, favFilters, favs)).toBe(false);

  expect(summarizeGalleryFilters(DEFAULT_GALLERY_FILTERS)).toBe('Curated Galleries');
  expect(summarizeGalleryFilters(nocturneFilters)).toBe('Evening Nocturnes');
  expect(summarizeGalleryFilters(custom)).toBe('National Gallery · Dark OLED');
});
