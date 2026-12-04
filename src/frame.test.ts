import { expect, test } from 'bun:test';

import {
  AMBIENT_GLOW_STYLES,
  BRUSHED_BRASS_STYLES,
  computeArtworkLayout,
  FRAME_MODES,
  isFullScreenArtwork,
  nextFrameMode,
  nextResizeMode,
  OAK_LINEN_STYLES,
  OBSIDIAN_MAT_STYLES,
  pickFrameStyle,
  previousFrameMode,
  RESIZE_MODES,
  resolveResizeBehavior,
  SALON_WALL_STYLES,
  WALNUT_FLOATER_STYLES,
} from './frame';

const screen = { width: 1920, height: 1080 };

test('isFullScreenArtwork returns true only for near-16:9 artworks large enough to fill the screen', () => {
  expect(isFullScreenArtwork({ width: 1920, height: 1080 }, screen)).toBe(true);
  expect(isFullScreenArtwork({ width: 1920, height: 1040 }, screen)).toBe(true);
  expect(isFullScreenArtwork({ width: 1100, height: 1700 }, screen)).toBe(false);
  expect(isFullScreenArtwork({ width: 1700, height: 1362 }, screen)).toBe(false);
  expect(isFullScreenArtwork({ width: 960, height: 540 }, screen)).toBe(false);
});

test('computeArtworkLayout selects distinct layout kinds for every frame family', () => {
  expect(
    computeArtworkLayout({ width: 1100, height: 1700 }, screen, { mode: 'full-bleed', random: () => 0.5 }).kind
  ).toBe('full-bleed');
  expect(
    computeArtworkLayout({ width: 1920, height: 1080 }, screen, { mode: 'obsidian-mat', random: () => 0.5 }).kind
  ).toBe('mat');
  expect(
    computeArtworkLayout({ width: 1920, height: 1080 }, screen, { mode: 'walnut-floater', random: () => 0.5 }).kind
  ).toBe('floater');
  expect(
    computeArtworkLayout({ width: 1920, height: 1080 }, screen, { mode: 'oak-linen', random: () => 0.5 }).kind
  ).toBe('framed-mat');
  expect(
    computeArtworkLayout({ width: 1920, height: 1080 }, screen, { mode: 'brushed-brass', random: () => 0.5 }).kind
  ).toBe('framed-mat');
  expect(
    computeArtworkLayout({ width: 1920, height: 1080 }, screen, { mode: 'salon-wall', random: () => 0.5 }).kind
  ).toBe('wall-canvas');
  expect(
    computeArtworkLayout({ width: 1920, height: 1080 }, screen, { mode: 'ambient-glow', random: () => 0.5 }).kind
  ).toBe('ambient-glow');
});

test('ambient-glow is default and obsidian-mat keeps artwork tightly centered', () => {
  const def = computeArtworkLayout({ width: 1100, height: 1700 }, screen, { random: () => 0.5 });
  expect(def.kind).toBe('ambient-glow');

  const a = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'obsidian-mat',
    random: () => 0,
  });
  const b = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'obsidian-mat',
    random: () => 0.999,
  });
  expect(a.kind).toBe('mat');
  expect(b.kind).toBe('mat');
  if (a.kind !== 'mat' || b.kind !== 'mat') return;
  expect(OBSIDIAN_MAT_STYLES.some((s) => s.id === a.style.id)).toBe(true);
  expect(a.placement.left).not.toBe(b.placement.left);
  // Subtle OLED pixel shift stays within ±12px of visual center on 1920px wide TV
  const centerA = a.placement.left + a.placement.width / 2;
  expect(Math.abs(centerA - screen.width / 2)).toBeLessThanOrEqual(12);
});

test('all curated museum frame modes select their dedicated textures, materials, and bounds', () => {
  const walnut = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'walnut-floater',
    random: () => 0.2,
  });
  expect(walnut.kind).toBe('floater');
  if (walnut.kind === 'floater') {
    expect(WALNUT_FLOATER_STYLES.some((s) => s.id === walnut.style.id)).toBe(true);
    expect(walnut.style.railMaterial).toBe('walnut');
    expect(walnut.gapWidth).toBeGreaterThanOrEqual(8);
    expect(walnut.outerRect.left + walnut.outerRect.width).toBeLessThanOrEqual(screen.width + 1e-6);
  }

  const oak = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'oak-linen',
    random: () => 0.2,
  });
  expect(oak.kind).toBe('framed-mat');
  if (oak.kind === 'framed-mat') {
    expect(OAK_LINEN_STYLES.some((s) => s.id === oak.style.id)).toBe(true);
    expect(oak.style.railMaterial).toBe('oak');
    expect(oak.style.surfaceKind).toBe('linen');
    expect(oak.style.bevelCoreLight).toBeTruthy();
  }

  const brass = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'brushed-brass',
    random: () => 0.2,
  });
  expect(brass.kind).toBe('framed-mat');
  if (brass.kind === 'framed-mat') {
    expect(BRUSHED_BRASS_STYLES.some((s) => s.id === brass.style.id)).toBe(true);
    expect(brass.style.railMaterial).toBe('brass');
  }

  const salon = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'salon-wall',
    random: () => 0.2,
  });
  expect(salon.kind).toBe('wall-canvas');
  if (salon.kind === 'wall-canvas') {
    expect(SALON_WALL_STYLES.some((s) => s.id === salon.style.id)).toBe(true);
    expect(salon.style.useSalonSpotlight).toBe(true);
  }

  const glow = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'ambient-glow',
    random: () => 0.2,
  });
  expect(glow.kind).toBe('ambient-glow');
  if (glow.kind === 'ambient-glow') {
    expect(AMBIENT_GLOW_STYLES.some((s) => s.id === glow.style.id)).toBe(true);
  }
});

test('resize modes control Full Screen edge-to-edge filling, smart portrait handling, and stretch', () => {
  const landscape = { width: 1600, height: 1200 };
  const portrait = { width: 1100, height: 1700 };

  expect(resolveResizeBehavior(landscape, 'contain')).toEqual({
    contentFit: 'contain',
    focalPoint: 'center',
    fillsAperture: false,
  });
  expect(resolveResizeBehavior(landscape, 'smart-cover')).toEqual({
    contentFit: 'cover',
    focalPoint: 'center',
    fillsAperture: true,
  });
  expect(resolveResizeBehavior(portrait, 'smart-cover')).toEqual({
    contentFit: 'contain',
    focalPoint: 'center',
    fillsAperture: false,
  });
  expect(resolveResizeBehavior(portrait, 'cover')).toEqual({
    contentFit: 'cover',
    focalPoint: 'upper',
    fillsAperture: true,
  });
  expect(resolveResizeBehavior(portrait, 'stretch')).toEqual({
    contentFit: 'fill',
    focalPoint: 'center',
    fillsAperture: true,
  });

  const fullCover = computeArtworkLayout(landscape, screen, {
    mode: 'full-bleed',
    resizeMode: 'cover',
    random: () => 0.5,
  });
  expect(fullCover.kind).toBe('full-bleed');
  if (fullCover.kind === 'full-bleed') {
    expect(fullCover.placement).toEqual({ left: 0, top: 0, width: 1920, height: 1080 });
    expect(fullCover.contentFit).toBe('cover');
  }

  let resize = RESIZE_MODES[0];
  for (let i = 0; i < RESIZE_MODES.length; i++) {
    expect(resize).toBe(RESIZE_MODES[i]);
    resize = nextResizeMode(resize);
  }
  expect(resize).toBe(RESIZE_MODES[0]);
});

test('pickFrameStyle avoids repeating the previous style and next/previousFrameMode cycle cleanly', () => {
  const first = OBSIDIAN_MAT_STYLES[0].id;
  for (const r of [0, 0.25, 0.5, 0.75, 0.999999]) {
    expect(pickFrameStyle('obsidian-mat', first, () => r).id).not.toBe(first);
  }

  let mode = FRAME_MODES[0];
  for (let i = 0; i < FRAME_MODES.length; i++) {
    expect(mode).toBe(FRAME_MODES[i]);
    mode = nextFrameMode(mode);
  }
  expect(mode).toBe(FRAME_MODES[0]);
  expect(previousFrameMode(FRAME_MODES[0])).toBe(FRAME_MODES[FRAME_MODES.length - 1]);
  expect(previousFrameMode(FRAME_MODES[2])).toBe(FRAME_MODES[1]);
});
