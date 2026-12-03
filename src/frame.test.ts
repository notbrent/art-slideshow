import { expect, test } from 'bun:test';

import {
  computeArtworkLayout,
  DARK_FRAME_STYLES,
  DAYTIME_FRAME_STYLES,
  isFullScreenArtwork,
  nextFrameMode,
  pickFrameStyle,
} from './frame';

const screen = { width: 1920, height: 1080 };

test('isFullScreenArtwork returns true only for near-16:9 artworks large enough to fill the screen', () => {
  expect(isFullScreenArtwork({ width: 1920, height: 1080 }, screen)).toBe(true);
  expect(isFullScreenArtwork({ width: 1920, height: 1040 }, screen)).toBe(true);
  expect(isFullScreenArtwork({ width: 1100, height: 1700 }, screen)).toBe(false);
  expect(isFullScreenArtwork({ width: 1700, height: 1362 }, screen)).toBe(false);
  expect(isFullScreenArtwork({ width: 960, height: 540 }, screen)).toBe(false);
});

test('computeArtworkLayout uses minimal layout for full-screen artworks or minimal mode', () => {
  expect(computeArtworkLayout({ width: 1920, height: 1080 }, screen, { random: () => 0.5 }).kind).toBe('minimal');
  expect(
    computeArtworkLayout({ width: 1100, height: 1700 }, screen, { mode: 'minimal', random: () => 0.5 }).kind
  ).toBe('minimal');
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

test('daytime-mat mode selects archival daytime palettes', () => {
  const layout = computeArtworkLayout({ width: 1100, height: 1700 }, screen, {
    mode: 'daytime-mat',
    random: () => 0.2,
  });
  expect(layout.kind).toBe('full-frame');
  if (layout.kind !== 'full-frame') return;
  expect(DAYTIME_FRAME_STYLES.some((s) => s.id === layout.style.id)).toBe(true);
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

test('pickFrameStyle avoids repeating the previous style and nextFrameMode cycles cleanly', () => {
  const first = DARK_FRAME_STYLES[0].id;
  for (const r of [0, 0.25, 0.5, 0.75, 0.999999]) {
    expect(pickFrameStyle('dark-gallery', first, () => r).id).not.toBe(first);
  }
  expect(nextFrameMode('dark-gallery')).toBe('floating');
  expect(nextFrameMode('floating')).toBe('minimal');
  expect(nextFrameMode('minimal')).toBe('daytime-mat');
  expect(nextFrameMode('daytime-mat')).toBe('dark-gallery');
});
