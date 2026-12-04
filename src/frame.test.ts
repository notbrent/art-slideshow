import { expect, test } from 'bun:test';

import {
  computeArtworkLayout,
  DOUBLE_MAT_STYLES,
  FLOATING_CANVAS_STYLES,
  FRAME_MODES,
  GALLERY_WALL_STYLES,
  isFullScreenArtwork,
  nextFrameMode,
  OBSIDIAN_MAT_STYLES,
  pickFrameStyle,
  previousFrameMode,
  SHADOW_BOX_STYLES,
  SLIM_GALLERY_STYLES,
  WARM_MUSEUM_MAT_STYLES,
} from './frame';

const screen = { width: 1920, height: 1080 };

test('isFullScreenArtwork returns true only for near-16:9 artworks large enough to fill the screen', () => {
  expect(isFullScreenArtwork({ width: 1920, height: 1080 }, screen)).toBe(true);
  expect(isFullScreenArtwork({ width: 1920, height: 1040 }, screen)).toBe(true);
  expect(isFullScreenArtwork({ width: 1100, height: 1700 }, screen)).toBe(false);
  expect(isFullScreenArtwork({ width: 1700, height: 1362 }, screen)).toBe(false);
  expect(isFullScreenArtwork({ width: 960, height: 540 }, screen)).toBe(false);
});

test('computeArtworkLayout uses full-bleed only in full-bleed mode and renders mats/walls for all other modes', () => {
  expect(
    computeArtworkLayout({ width: 1100, height: 1700 }, screen, { mode: 'full-bleed', random: () => 0.5 }).kind
  ).toBe('full-bleed');
  expect(
    computeArtworkLayout({ width: 1920, height: 1080 }, screen, { mode: 'warm-museum-mat', random: () => 0.5 }).kind
  ).toBe('mat');
  expect(
    computeArtworkLayout({ width: 1920, height: 1080 }, screen, { mode: 'gallery-wall', random: () => 0.5 }).kind
  ).toBe('wall-canvas');
  expect(
    computeArtworkLayout({ width: 1920, height: 1080 }, screen, { mode: 'slim-gallery', random: () => 0.5 }).kind
  ).toBe('slim-frame');
});

test('obsidian-mat mode uses dark archival palettes by default and shifts aperture smoothly', () => {
  const a = computeArtworkLayout({ width: 1100, height: 1700 }, screen, { random: () => 0 });
  const b = computeArtworkLayout({ width: 1100, height: 1700 }, screen, { random: () => 0.999 });
  expect(a.kind).toBe('mat');
  expect(b.kind).toBe('mat');
  if (a.kind !== 'mat' || b.kind !== 'mat') return;
  expect(OBSIDIAN_MAT_STYLES.some((s) => s.id === a.style.id)).toBe(true);
  expect(a.placement.left).not.toBe(b.placement.left);
});

test('all architectural museum frame modes select their dedicated palettes and geometry', () => {
  const warmMat = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'warm-museum-mat',
    random: () => 0.2,
  });
  expect(warmMat.kind).toBe('mat');
  if (warmMat.kind === 'mat') {
    expect(WARM_MUSEUM_MAT_STYLES.some((s) => s.id === warmMat.style.id)).toBe(true);
    expect(warmMat.style.grainOpacity).toBeGreaterThan(0);
  }

  const shadowBox = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'shadow-box',
    random: () => 0.2,
  });
  expect(shadowBox.kind).toBe('mat');
  if (shadowBox.kind === 'mat') {
    expect(SHADOW_BOX_STYLES.some((s) => s.id === shadowBox.style.id)).toBe(true);
    expect(shadowBox.style.recessDepth).toBe('deep');
  }

  const doubleMat = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'double-mat',
    random: () => 0.2,
  });
  expect(doubleMat.kind).toBe('mat');
  if (doubleMat.kind === 'mat') {
    expect(DOUBLE_MAT_STYLES.some((s) => s.id === doubleMat.style.id)).toBe(true);
    expect(doubleMat.innerMatWidth).toBeGreaterThan(0);
    expect(doubleMat.style.innerMatColor).toBeTruthy();
  }

  const galleryWall = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'gallery-wall',
    random: () => 0.2,
  });
  expect(galleryWall.kind).toBe('wall-canvas');
  if (galleryWall.kind === 'wall-canvas') {
    expect(GALLERY_WALL_STYLES.some((s) => s.id === galleryWall.style.id)).toBe(true);
    expect(galleryWall.style.wallColor).toBeTruthy();
  }

  const slimGallery = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'slim-gallery',
    random: () => 0.2,
  });
  expect(slimGallery.kind).toBe('slim-frame');
  if (slimGallery.kind === 'slim-frame') {
    expect(SLIM_GALLERY_STYLES.some((s) => s.id === slimGallery.style.id)).toBe(true);
    expect(slimGallery.railWidth).toBeGreaterThanOrEqual(6);
    expect(slimGallery.outerRect.left).toBeGreaterThanOrEqual(0);
    expect(slimGallery.outerRect.top).toBeGreaterThanOrEqual(0);
    expect(slimGallery.outerRect.left + slimGallery.outerRect.width).toBeLessThanOrEqual(screen.width + 1e-6);
    expect(slimGallery.outerRect.top + slimGallery.outerRect.height).toBeLessThanOrEqual(screen.height + 1e-6);
  }

  const floatingCanvas = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'floating-canvas',
    random: () => 0.2,
  });
  expect(floatingCanvas.kind).toBe('wall-canvas');
  if (floatingCanvas.kind === 'wall-canvas') {
    expect(FLOATING_CANVAS_STYLES.some((s) => s.id === floatingCanvas.style.id)).toBe(true);
    expect(floatingCanvas.style.wallColor).toBe('#000000');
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
