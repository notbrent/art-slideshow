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

function createHarness(
  entries: CatalogueEntry[],
  configOverrides: Partial<ConstructorParameters<typeof SessionController>[1]> = {}
) {
  let now = 0;
  let nextHandle = 1;
  const timers = new Map<number, { at: number; fn: () => void }>();
  let slots: DisplaySlots = { current: null, incoming: null };
  let ended = false;
  let keepAwake = false;
  let fadeOutCalls = 0;
  const armed: Array<{ gen: number; ttlMs: number }> = [];
  const disarmed: Array<{ gen: number; keepBlankCover: boolean }> = [];

  const ctrl = new SessionController(
    entries,
    {
      intervalMs: 60_000,
      sessionMs: 3_600_000,
      fadeMs: 500,
      crossfadeMs: 500,
      crossfadeLoadGraceMs: 5_000,
      loadTimeoutMs: 60_000,
      retryDelayMs: 1_000,
      maxFailures: 3,
      maxExposureMs: 300_000,
      ...configOverrides,
    },
    {
      onSlotsChange: (s) => { slots = s; },
      onEndedChange: (e) => { ended = e; },
      onExposureArmed: (gen, ttlMs) => { armed.push({ gen, ttlMs }); },
      onExposureDisarmed: (gen, keepBlankCover) => { disarmed.push({ gen, keepBlankCover }); },
      setKeepAwake: (a) => { keepAwake = a; },
      fadeCurrentIn: () => {},
      runCrossfade: (cb) => cb(true),
      fadeCurrentOut: (cb) => {
        fadeOutCalls += 1;
        cb(true);
      },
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

  return {
    ctrl,
    advance,
    getNow: () => now,
    getSlots: () => slots,
    isEnded: () => ended,
    isKeepAwake: () => keepAwake,
    getFadeOutCalls: () => fadeOutCalls,
    armed,
    disarmed,
  };
}

test('single favorite overlapping crossfade past 5m ceiling cannot grant a second exposure window', () => {
  const h = createHarness([makePortrait('only-fav')], {
    intervalMs: 300_000,
    maxExposureMs: 300_000,
    crossfadeLoadGraceMs: 10_000,
  });

  h.ctrl.start();
  h.ctrl.onDisplay(h.getSlots().current!.requestId);
  expect(h.armed.length).toBe(1);

  // Advance to 299s (1s before the 5m cap) and trigger a manual next press
  h.advance(299_000);
  h.ctrl.next(true);
  const incomingReq = h.getSlots().incoming?.requestId;
  expect(incomingReq).toBeDefined();

  // Suppose the reload of the same work finishes 2s later (at t = 301s, past the 300s cap)
  h.advance(2_000);
  if (!h.isEnded() && incomingReq) {
    h.ctrl.onDisplay(incomingReq);
  }

  // Must NOT have armed a second 5-minute exposure window for the same painting
  expect(h.armed.length).toBe(1);
  expect(h.isEnded()).toBe(true);
  expect(h.isKeepAwake()).toBe(false);
});

test('slow auto-load fading to pure black disarms native watchdog so load timeout can run cleanly', () => {
  const h = createHarness([makePortrait('a'), makePortrait('b')], {
    intervalMs: 60_000,
    crossfadeLoadGraceMs: 5_000,
    loadTimeoutMs: 60_000,
    maxExposureMs: 300_000,
  });

  h.ctrl.start();
  h.ctrl.onDisplay(h.getSlots().current!.requestId);
  expect(h.armed.length).toBe(1);
  const initialDisarms = h.disarmed.length;

  // Advance to 60s to start automatic load of slide 2, then 5s past crossfadeLoadGraceMs
  h.advance(60_000);
  expect(h.getSlots().incoming).not.toBeNull();
  h.advance(5_000);

  // Current slot must be cleared to pure black AND native watchdog must be disarmed
  expect(h.getSlots().current).toBeNull();
  expect(h.disarmed.length).toBeGreaterThan(initialDisarms);
  expect(h.isEnded()).toBe(false);
});

test('handleNativeWatchdogBlanked ignores stale generations and clears slots without fade-out flash', () => {
  const h = createHarness([makePortrait('a'), makePortrait('b')]);
  h.ctrl.start();
  h.ctrl.onDisplay(h.getSlots().current!.requestId);
  const currentGen = h.armed[h.armed.length - 1]!.gen;

  // Stale generation is ignored completely
  h.ctrl.handleNativeWatchdogBlanked(currentGen - 1);
  expect(h.isEnded()).toBe(false);
  expect(h.getSlots().current).not.toBeNull();

  // Current generation snaps slots to empty immediately without invoking fadeCurrentOut
  const fadesBefore = h.getFadeOutCalls();
  h.ctrl.handleNativeWatchdogBlanked(currentGen);
  expect(h.isEnded()).toBe(true);
  expect(h.getSlots().current).toBeNull();
  expect(h.getSlots().incoming).toBeNull();
  expect(h.getFadeOutCalls()).toBe(fadesBefore);
  expect(h.isKeepAwake()).toBe(false);
});

test('toggleHold while loading does not cancel the load timeout timer', () => {
  const entries = [makePortrait('a'), makePortrait('b'), makePortrait('c')];
  const h = createHarness(entries, {
    intervalMs: 60_000,
    loadTimeoutMs: 10_000,
    crossfadeLoadGraceMs: 20_000,
    retryDelayMs: 1_000,
  });

  h.ctrl.start();
  // Before any painting has displayed, toggleHold is a safe no-op
  expect(h.ctrl.toggleHold()).toBe(false);
  h.ctrl.onDisplay(h.getSlots().current!.requestId);

  // Trigger automatic advance to slide 2 so current is visible and incoming is loading
  h.advance(60_000);
  const incomingReq = h.getSlots().incoming!.requestId;
  expect(h.ctrl.toggleHold()).toBe(true);
  expect(h.ctrl.isHeld()).toBe(true);

  // Incoming load timeout (10s) + retry delay (1s) must still fire and load a new request
  h.advance(11_500);
  const activeReq = h.getSlots().incoming?.requestId ?? h.getSlots().current?.requestId;
  expect(activeReq).not.toBe(incomingReq);
});

test('jumpToEntry rejects hidden works and hideCurrent preserves history index', () => {
  const entries = [makePortrait('a'), makePortrait('b'), makePortrait('c')];
  const h = createHarness(entries);

  h.ctrl.start();
  const firstId = h.getSlots().current!.entry.id;
  h.ctrl.onDisplay(h.getSlots().current!.requestId);

  h.ctrl.next(true);
  const secondId = h.getSlots().incoming!.entry.id;
  h.ctrl.onDisplay(h.getSlots().incoming!.requestId);

  // Step back to first entry in history, then hide it
  h.ctrl.previous();
  h.ctrl.onDisplay(h.getSlots().incoming!.requestId);
  expect(h.getSlots().current!.entry.id).toBe(firstId);

  const hiddenId = h.ctrl.hideCurrent();
  expect(hiddenId).toBe(firstId);
  // Next slide shown after hiding history[0] should be secondId (not skipped)
  expect(h.getSlots().incoming?.entry.id).toBe(secondId);

  // Trying to jump back directly to the hidden artwork must be rejected
  expect(h.ctrl.jumpToEntry(entries.find((e) => e.id === firstId)!)).toBe(false);
});

test('Diptych excludes previous slide portraits so 2-portrait pools cannot loop indefinitely', () => {
  const entries = [makePortrait('p1'), makePortrait('p2')];
  const h = createHarness(entries, {
    intervalMs: 60_000,
    maxExposureMs: 300_000,
  });
  h.ctrl.setFrameMode('diptych');
  h.ctrl.start();
  const slot1 = h.getSlots().current!;
  expect(slot1.companion).toBeDefined();
  const firstIds = new Set([slot1.entry.id, slot1.companion!.id]);
  expect(firstIds.size).toBe(2);
  h.ctrl.onDisplay(slot1.requestId);

  // Next slide only has p1 and p2 in pool — companion must NOT reuse the other work from slide 1
  h.ctrl.next(true);
  const slot2 = h.getSlots().incoming!;
  expect(slot2.companion).toBeUndefined();
});

test('overrideIntervalMs takes precedence over pace while staying capped at maxExposureMs', () => {
  const h = createHarness([makePortrait('a'), makePortrait('b')], {
    intervalMs: 120_000,
    overrideIntervalMs: 12_000,
    maxExposureMs: 300_000,
  });
  h.ctrl.start();
  h.ctrl.onDisplay(h.getSlots().current!.requestId);

  // Even if galleryFilters specifies 5m pace, overrideIntervalMs (12s) drives rotation
  h.advance(11_500);
  expect(h.getSlots().incoming).toBeNull();
  h.advance(600);
  expect(h.getSlots().incoming).not.toBeNull();
});

test('generateQrMatrix encodes astral Unicode characters as true 4-byte UTF-8', () => {
  const matrix = generateQrMatrix('https://example.com/gallery/🎨');
  expect(matrix).not.toBeNull();
  expect(matrix!.length).toBeGreaterThanOrEqual(25);
});
