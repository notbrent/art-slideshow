import { expect, test } from 'bun:test';

import {
  AMBIENT_GLOW_STYLES,
  BRUSHED_BRASS_STYLES,
  computeArtworkLayout,
  FRAME_MODES,
  isFullScreenArtwork,
  nextFrameMode,
  OAK_LINEN_STYLES,
  OBSIDIAN_MAT_STYLES,
  pickFrameStyle,
  previousFrameMode,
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
  expect(
    computeArtworkLayout({ width: 1920, height: 1080 }, screen, { mode: 'fill-screen', random: () => 0.5 }).kind
  ).toBe('fill-screen');
  expect(
    computeArtworkLayout({ width: 1400, height: 2000 }, screen, { mode: 'fill-pan', random: () => 0.5 }).kind
  ).toBe('fill-pan');
  expect(
    computeArtworkLayout({ width: 1920, height: 1080 }, screen, { mode: 'detail-pan', random: () => 0.5 }).kind
  ).toBe('detail-pan');
});

test('fill-screen is default and obsidian-mat keeps artwork tightly centered', () => {
  const def = computeArtworkLayout({ width: 1100, height: 1700 }, screen, { random: () => 0.5 });
  expect(def.kind).toBe('fill-screen');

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
  // Anti-stacking OLED horizontal variation stays within ±2.5% (±48pt) of visual center on 1920px TV
  const centerA = a.placement.left + a.placement.width / 2;
  expect(Math.abs(centerA - screen.width / 2)).toBeLessThanOrEqual(52);
});

test('fill-pan computes exact 16:9 cover overflow along cropped axis with safe overscan margins', () => {
  const portrait = computeArtworkLayout({ width: 1200, height: 1600 }, screen, { mode: 'fill-pan' });
  expect(portrait.kind).toBe('fill-pan');
  if (portrait.kind === 'fill-pan') {
    expect(portrait.maxPanX).toBe(0);
    expect(portrait.maxPanY).toBeGreaterThan(500);
    // At top extreme (+maxPanY), top edge stays >= 40pt above screen top for orbit safety
    expect(portrait.canvasRect.top + portrait.maxPanY).toBeLessThanOrEqual(-39);
    // At bottom extreme (-maxPanY), bottom edge stays >= 40pt below screen bottom
    expect(portrait.canvasRect.top - portrait.maxPanY + portrait.canvasRect.height).toBeGreaterThanOrEqual(
      screen.height + 39
    );
  }

  const panorama = computeArtworkLayout({ width: 3000, height: 1000 }, screen, { mode: 'fill-pan' });
  expect(panorama.kind).toBe('fill-pan');
  if (panorama.kind === 'fill-pan') {
    expect(panorama.maxPanY).toBe(0);
    expect(panorama.maxPanX).toBeGreaterThan(500);
    expect(panorama.canvasRect.left + panorama.maxPanX).toBeLessThanOrEqual(-39);
    expect(panorama.canvasRect.left - panorama.maxPanX + panorama.canvasRect.width).toBeGreaterThanOrEqual(
      screen.width + 39
    );
  }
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
