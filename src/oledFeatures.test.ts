import { expect, test } from 'bun:test';

import { buildAuthoredExhibitions } from './authoredExhibitions';
import { getMuseumWebUrl, type CatalogueEntry } from './catalogue';
import { computeArtworkLayout } from './frame';
import { FILL_KEN_BURNS_PAN_PT, FILL_OVERSCAN_PT, PIXEL_SHIFT_RADIUS_PT } from './pixelShift';
import { generateQrMatrix } from './qr';
import { SessionController, type DisplaySlots } from './sessionController';

function makePortrait(id: string, extra: Partial<CatalogueEntry> = {}): CatalogueEntry {
  return {
    id,
    source: 'nga',
    url: `https://api.nga.gov/iiif/${id}/full/!3840,2160/0/default.jpg`,
    width: 1400,
    height: 2000,
    title: `Portrait ${id}`,
    artist: `Artist ${id}`,
    date: '1885',
    rights: 'CC0',
    type: 'Painting',
    technique: 'oil on canvas',
    luma: 28,
    lumaP95: 60,
    palette: ['#223344', '#334455', '#aa8855'],
    subjects: ['night', 'seascape'],
    mood: 'dark',
    ...extra,
  };
}

test('FILL_OVERSCAN_PT guarantees zero black edge slivers at worst combined orbit + Ken Burns pan', () => {
  expect(FILL_OVERSCAN_PT).toBeGreaterThanOrEqual(PIXEL_SHIFT_RADIUS_PT + FILL_KEN_BURNS_PAN_PT + 4);
});

test('Gallery Diptych mode pairs two portraits side-by-side filling 16:9 and falls back for landscape', () => {
  const screen = { width: 1920, height: 1080 };
  const diptych = computeArtworkLayout(
    { width: 700, height: 1000 },
    screen,
    { mode: 'diptych', companionSize: { width: 700, height: 1000 }, random: () => 0.5 }
  );
  expect(diptych.kind).toBe('diptych');
  if (diptych.kind === 'diptych') {
    expect(diptych.rightRect.left).toBeGreaterThan(diptych.leftRect.left + diptych.leftRect.width);
  }

  const landscapeFallback = computeArtworkLayout(
    { width: 1600, height: 1000 },
    screen,
    { mode: 'diptych', random: () => 0.5 }
  );
  expect(landscapeFallback.kind).toBe('ambient-glow');
});

test('generateQrMatrix produces valid square QR matrix with finder & timing patterns for museum URLs', () => {
  const url = getMuseumWebUrl(makePortrait('nga:12345'));
  expect(url).toBe('https://www.nga.gov/collection/art-object-page.12345.html');
  const matrix = generateQrMatrix(url);
  expect(matrix).not.toBeNull();
  const n = matrix!.length;
  expect(n).toBeGreaterThanOrEqual(25);
  expect(matrix!.every((row) => row.length === n)).toBe(true);
  // Top-left finder corners are dark
  expect(matrix![0][0]).toBe(true);
  expect(matrix![0][6]).toBe(true);
  expect(matrix![6][0]).toBe(true);
  expect(matrix![3][3]).toBe(true);
  // Top-right and bottom-left finder centers are dark
  expect(matrix![3][n - 4]).toBe(true);
  expect(matrix![n - 4][3]).toBe(true);
});

test('authored finite exhibition plays exact sequence and fades cleanly to black at close', () => {
  const entries = [makePortrait('w1'), makePortrait('w2'), makePortrait('w3')];
  const shows = buildAuthoredExhibitions(entries);
  const waterShow = shows.find((s) => s.id === 'water-after-dark')!;
  expect(waterShow.items.length).toBe(3);

  let now = 0;
  let nextHandle = 1;
  const timers = new Map<number, { at: number; fn: () => void }>();
  let slots: DisplaySlots = { current: null, incoming: null };
  let ended = false;
  let keepAwake = false;
  let finishedTitle: string | null = null;
  let armedCount = 0;
  let disarmedCount = 0;

  const ctrl = new SessionController(
    entries,
    {
      intervalMs: 60_000,
      sessionMs: 3_600_000,
      fadeMs: 500,
      crossfadeMs: 500,
      crossfadeLoadGraceMs: 5_000,
      loadTimeoutMs: 10_000,
      retryDelayMs: 1_000,
      maxFailures: 3,
      maxExposureMs: 300_000,
    },
    {
      onSlotsChange: (s) => { slots = s; },
      onEndedChange: (e) => { ended = e; },
      onAuthoredShowFinished: (t) => { finishedTitle = t; },
      onExposureArmed: () => { armedCount += 1; },
      onExposureDisarmed: () => { disarmedCount += 1; },
      setKeepAwake: (a) => { keepAwake = a; },
      fadeCurrentIn: () => {},
      runCrossfade: (cb) => cb(true),
      fadeCurrentOut: (cb) => cb(true),
      snapOpacities: () => {},
      prefetch: () => {},
      getScreen: () => ({ size: { width: 1920, height: 1080 }, scale: 1 }),
      setTimeout: (fn, ms) => {
        const id = nextHandle++;
        timers.set(id, { at: now + ms, fn });
        return id as unknown as ReturnType<typeof setTimeout>;
      },
      clearTimeout: (h) => {
        if (h !== undefined) timers.delete(h as unknown as number);
      },
      now: () => now,
      random: () => 0.5,
    }
  );

  const advance = (ms: number) => {
    const target = now + ms;
    while (true) {
      let nextId: number | null = null;
      let nextAt = Infinity;
      for (const [id, t] of timers) {
        if (t.at <= target && t.at < nextAt) {
          nextAt = t.at;
          nextId = id;
        }
      }
      if (nextId === null) break;
      const t = timers.get(nextId)!;
      timers.delete(nextId);
      now = t.at;
      t.fn();
    }
    now = target;
  };

  ctrl.startAuthoredExhibition(waterShow);
  expect(keepAwake).toBe(true);
  ctrl.onDisplay(slots.current!.requestId);
  expect(armedCount).toBe(1);

  // Advance through item 2 and item 3
  advance(waterShow.slideDurationMs);
  ctrl.onDisplay(slots.incoming!.requestId);
  advance(waterShow.slideDurationMs);
  ctrl.onDisplay(slots.incoming!.requestId);

  // After item 3 completes its dwell, show finishes cleanly to pure black and releases keepAwake
  advance(waterShow.slideDurationMs);
  expect(finishedTitle as string | null).toBe('Water After Dark');
  expect(ended).toBe(true);
  expect(keepAwake).toBe(false);
  expect(disarmedCount).toBeGreaterThanOrEqual(1);
});

test('single-artwork collection parks black at 5-minute exposure deadline and background releases keepAwake', () => {
  const only = [makePortrait('solo')];
  let now = 0;
  let nextHandle = 1;
  const timers = new Map<number, { at: number; fn: () => void }>();
  let slots: DisplaySlots = { current: null, incoming: null };
  let ended = false;
  let keepAwake = false;

  const ctrl = new SessionController(
    only,
    {
      intervalMs: 300_000,
      sessionMs: 3_600_000,
      fadeMs: 500,
      crossfadeMs: 500,
      crossfadeLoadGraceMs: 5_000,
      loadTimeoutMs: 10_000,
      retryDelayMs: 1_000,
      maxFailures: 3,
      maxExposureMs: 300_000,
    },
    {
      onSlotsChange: (s) => { slots = s; },
      onEndedChange: (e) => { ended = e; },
      setKeepAwake: (a) => { keepAwake = a; },
      fadeCurrentIn: () => {},
      runCrossfade: (cb) => cb(true),
      fadeCurrentOut: (cb) => cb(true),
      snapOpacities: () => {},
      prefetch: () => {},
      getScreen: () => ({ size: { width: 1920, height: 1080 }, scale: 1 }),
      setTimeout: (fn, ms) => {
        const id = nextHandle++;
        timers.set(id, { at: now + ms, fn });
        return id as unknown as ReturnType<typeof setTimeout>;
      },
      clearTimeout: (h) => {
        if (h !== undefined) timers.delete(h as unknown as number);
      },
      now: () => now,
      random: () => 0.5,
    }
  );

  ctrl.start();
  ctrl.onDisplay(slots.current!.requestId);
  expect(keepAwake).toBe(true);

  // Background explicitly releases keepAwake immediately
  ctrl.onAppStateChange('background');
  expect(keepAwake).toBe(false);

  // Return active and run until the 5-minute exposure deadline expires on the solo work
  ctrl.onAppStateChange('active');
  expect(keepAwake).toBe(true);
  ctrl.onDisplay(slots.current!.requestId);

  const target = now + 300_000;
  while (true) {
    let nextId: number | null = null;
    let nextAt = Infinity;
    for (const [id, t] of timers) {
      if (t.at <= target && t.at < nextAt) {
        nextAt = t.at;
        nextId = id;
      }
    }
    if (nextId === null) break;
    const t = timers.get(nextId)!;
    timers.delete(nextId);
    now = t.at;
    t.fn();
  }
  expect(ended).toBe(true);
  expect(keepAwake).toBe(false);
});
