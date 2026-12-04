import { expect, test } from 'bun:test';

import {
  computeArtworkLayout,
  DARK_FRAME_STYLES,
  DAYTIME_FRAME_STYLES,
  DOUBLE_MAT_FRAME_STYLES,
  FLOATING_WOOD_FRAME_STYLES,
  FRAME_MODES,
  GILDED_FRAME_STYLES,
  isFullScreenArtwork,
  MUSEUM_WALL_FRAME_STYLES,
  nextFrameMode,
  pickFrameStyle,
  previousFrameMode,
  WARM_WOOD_FRAME_STYLES,
} from './frame';

const screen = { width: 1920, height: 1080 };

test('isFullScreenArtwork returns true only for near-16:9 artworks large enough to fill the screen', () => {
  expect(isFullScreenArtwork({ width: 1920, height: 1080 }, screen)).toBe(true);
  expect(isFullScreenArtwork({ width: 1920, height: 1040 }, screen)).toBe(true);
  expect(isFullScreenArtwork({ width: 1100, height: 1700 }, screen)).toBe(false);
  expect(isFullScreenArtwork({ width: 1700, height: 1362 }, screen)).toBe(false);
  expect(isFullScreenArtwork({ width: 960, height: 540 }, screen)).toBe(false);
});

test('computeArtworkLayout uses minimal layout only for minimal mode and frames 16:9 works in framed modes', () => {
  expect(
    computeArtworkLayout({ width: 1100, height: 1700 }, screen, { mode: 'minimal', random: () => 0.5 }).kind
  ).toBe('minimal');
  expect(
    computeArtworkLayout({ width: 1920, height: 1080 }, screen, { mode: 'gilded-museum', random: () => 0.5 }).kind
  ).toBe('full-frame');
  expect(
    computeArtworkLayout({ width: 1920, height: 1080 }, screen, { mode: 'floating-wood', random: () => 0.5 }).kind
  ).toBe('floating');
});

test('dark-gallery mode uses dark palettes by default and varies frame width across random values', () => {
  const a = computeArtworkLayout({ width: 1100, height: 1700 }, screen, { random: () => 0 });
  const b = computeArtworkLayout({ width: 1100, height: 1700 }, screen, { random: () => 0.999 });
  expect(a.kind).toBe('full-frame');
  expect(b.kind).toBe('full-frame');
  if (a.kind !== 'full-frame' || b.kind !== 'full-frame') return;
  expect(DARK_FRAME_STYLES.some((s) => s.id === a.style.id)).toBe(true);
  expect(b.metrics.frameWidth).toBeGreaterThan(a.metrics.frameWidth);
});

test('all museum frame modes select their dedicated palettes and geometry', () => {
  const gilded = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'gilded-museum',
    random: () => 0.2,
  });
  expect(gilded.kind).toBe('full-frame');
  if (gilded.kind === 'full-frame') {
    expect(GILDED_FRAME_STYLES.some((s) => s.id === gilded.style.id)).toBe(true);
    expect(gilded.style.outerLip).toBeTruthy();
  }

  const wood = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'warm-wood',
    random: () => 0.2,
  });
  expect(wood.kind).toBe('full-frame');
  if (wood.kind === 'full-frame') {
    expect(WARM_WOOD_FRAME_STYLES.some((s) => s.id === wood.style.id)).toBe(true);
  }

  const doubleMat = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'double-mat',
    random: () => 0.2,
  });
  expect(doubleMat.kind).toBe('full-frame');
  if (doubleMat.kind === 'full-frame') {
    expect(DOUBLE_MAT_FRAME_STYLES.some((s) => s.id === doubleMat.style.id)).toBe(true);
    expect(doubleMat.metrics.innerMatWidth).toBeGreaterThan(0);
    expect(doubleMat.style.innerMat).toBeTruthy();
  }

  const museumWall = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'museum-wall',
    random: () => 0.2,
  });
  expect(museumWall.kind).toBe('floating');
  if (museumWall.kind === 'floating') {
    expect(MUSEUM_WALL_FRAME_STYLES.some((s) => s.id === museumWall.style.id)).toBe(true);
    expect(museumWall.style.wallColor).toBeTruthy();
  }

  const floatingWood = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'floating-wood',
    random: () => 0.2,
  });
  expect(floatingWood.kind).toBe('floating');
  if (floatingWood.kind === 'floating') {
    expect(FLOATING_WOOD_FRAME_STYLES.some((s) => s.id === floatingWood.style.id)).toBe(true);
    expect(floatingWood.style.wallColor).toBeUndefined();
  }

  const daytime = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'daytime-mat',
    random: () => 0.2,
  });
  expect(daytime.kind).toBe('full-frame');
  if (daytime.kind === 'full-frame') {
    expect(DAYTIME_FRAME_STYLES.some((s) => s.id === daytime.style.id)).toBe(true);
  }
});

test('floating mode keeps the entire framed piece on screen and gives paintings a tighter liner', () => {
  const printLayout = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'floating',
    isPainting: false,
    random: () => 0.5,
  });
  const paintingLayout = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'floating',
    isPainting: true,
    random: () => 0.5,
  });
  expect(printLayout.kind).toBe('floating');
  expect(paintingLayout.kind).toBe('floating');
  if (printLayout.kind !== 'floating' || paintingLayout.kind !== 'floating') return;
  expect(printLayout.outerRect.left).toBeGreaterThanOrEqual(0);
  expect(printLayout.outerRect.top).toBeGreaterThanOrEqual(0);
  expect(printLayout.outerRect.left + printLayout.outerRect.width).toBeLessThanOrEqual(screen.width + 1e-6);
  expect(printLayout.outerRect.top + printLayout.outerRect.height).toBeLessThanOrEqual(screen.height + 1e-6);
  // Paintings have a tighter liner (smaller surround) so the canvas itself is larger.
  expect(paintingLayout.artworkRect.height).toBeGreaterThan(printLayout.artworkRect.height);
});

test('pickFrameStyle avoids repeating the previous style and next/previousFrameMode cycle cleanly', () => {
  const first = DARK_FRAME_STYLES[0].id;
  for (const r of [0, 0.25, 0.5, 0.75, 0.999999]) {
    expect(pickFrameStyle('dark-gallery', first, () => r).id).not.toBe(first);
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
