import { expect, test } from 'bun:test';

import { filterCatalogue, type CatalogueEntry } from './catalogue';
import { MAX_CENTER_JITTER, MIN_PLACEMENT_SCALE, parseIntervalMs, placement, shuffledOrder } from './session';

const screen = { width: 3840, height: 2160 };

test('shuffledOrder contains each index once', () => {
  expect(shuffledOrder(100).sort((a, b) => a - b)).toEqual(Array.from({ length: 100 }, (_, i) => i));
});

test('placement keeps the whole image on screen at every random value', () => {
  const images = [
    { width: 3400, height: 2725 },
    { width: 2200, height: 3400 },
    { width: 3840, height: 2160 },
  ];
  for (const image of images) {
    for (const r of [0, 0.5, 0.999999]) {
      const p = placement(image, screen, () => r);
      expect(p.left).toBeGreaterThanOrEqual(0);
      expect(p.top).toBeGreaterThanOrEqual(0);
      expect(p.left + p.width).toBeLessThanOrEqual(screen.width + 1e-6);
      expect(p.top + p.height).toBeLessThanOrEqual(screen.height + 1e-6);
      expect(p.width / p.height).toBeCloseTo(image.width / image.height);
    }
  }
});

test('placement keeps portrait images centered within the jitter band', () => {
  const portrait = { width: 2200, height: 3400 };
  for (const r of [0, 0.25, 0.5, 0.75, 0.999999]) {
    const p = placement(portrait, screen, () => r);
    const center = p.left + p.width / 2;
    expect(Math.abs(center - screen.width / 2)).toBeLessThanOrEqual(screen.width * MAX_CENTER_JITTER + 1e-6);
  }
});

test('placement never enlarges an image', () => {
  const small = { width: 900, height: 721 };
  const p = placement(small, screen, () => 0.999999);
  expect(p.width).toBeLessThanOrEqual(small.width);
});

test('placement size is between the minimum scale and the fitted size', () => {
  const image = { width: 3400, height: 2725 };
  const fittedHeight = 2160;
  expect(placement(image, screen, () => 0).height).toBeCloseTo(fittedHeight * MIN_PLACEMENT_SCALE);
  expect(placement(image, screen, () => 0.999999).height).toBeCloseTo(fittedHeight, 0);
});

test('parseIntervalMs falls back for missing, empty, or invalid values', () => {
  expect(parseIntervalMs(undefined, 300)).toBe(300_000);
  expect(parseIntervalMs('', 300)).toBe(300_000);
  expect(parseIntervalMs('   ', 300)).toBe(300_000);
  expect(parseIntervalMs('abc', 300)).toBe(300_000);
  expect(parseIntervalMs('0', 300)).toBe(300_000);
  expect(parseIntervalMs('-10', 300)).toBe(300_000);
  expect(parseIntervalMs('60', 300)).toBe(60_000);
});

test('filterCatalogue drops invalid sizes and extreme aspect ratios', () => {
  const base: Omit<CatalogueEntry, 'id' | 'width' | 'height'> = {
    source: 'cleveland',
    url: 'https://example.com/a.jpg',
    title: 'Work',
    artist: 'Artist',
    date: '1900',
    rights: 'CC0',
  };
  const entries: CatalogueEntry[] = [
    { ...base, id: 'ok', width: 3400, height: 2250 },
    { ...base, id: 'scroll', width: 689, height: 3400 },
    { ...base, id: 'zero', width: 0, height: 3400 },
  ];
  expect(filterCatalogue(entries).map((e) => e.id)).toEqual(['ok']);
});
