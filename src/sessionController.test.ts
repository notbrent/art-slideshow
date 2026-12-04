import { expect, test } from 'bun:test';

import type { CatalogueEntry } from './catalogue';
import {
  SessionController,
  type DisplaySlots,
  type SessionConfig,
  type SessionControllerOptions,
  type TimerHandle,
} from './sessionController';

function makeEntry(id: string, overrides: Partial<CatalogueEntry> = {}): CatalogueEntry {
  return {
    id,
    source: 'cleveland',
    url: `https://example.com/${id}.jpg`,
    width: 3400,
    height: 2725,
    title: `Work ${id}`,
    artist: 'Claude Monet (French, 1840–1926)',
    date: '1888',
    rights: 'CC0',
    type: 'Painting',
    ...overrides,
  };
}

class FakeClock {
  nowMs = 0;
  private nextId = 1;
  private timers = new Map<number, { at: number; fn: () => void }>();

  setTimeout = (fn: () => void, ms: number): TimerHandle => {
    const id = this.nextId++;
    this.timers.set(id, { at: this.nowMs + ms, fn });
    return id as unknown as TimerHandle;
  };

  clearTimeout = (handle: TimerHandle | undefined): void => {
    if (handle !== undefined) {
      this.timers.delete(handle as unknown as number);
    }
  };

  advance(ms: number): void {
    const target = this.nowMs + ms;
    while (true) {
      let next: { id: number; at: number; fn: () => void } | undefined;
      for (const [id, timer] of this.timers) {
        if (timer.at <= target && (!next || timer.at < next.at)) {
          next = { id, ...timer };
        }
      }
      if (!next) break;
      this.timers.delete(next.id);
      this.nowMs = next.at;
      next.fn();
    }
    this.nowMs = target;
  }

  pendingCount(): number {
    return this.timers.size;
  }
}

const defaultConfig: SessionConfig = {
  intervalMs: 300_000,
  sessionMs: 4 * 60 * 60 * 1000,
  fadeMs: 1500,
  crossfadeMs: 2800,
  manualCrossfadeMs: 420,
  crossfadeLoadGraceMs: 10_000,
  loadTimeoutMs: 60_000,
  retryDelayMs: 5_000,
  maxFailures: 5,
  maxHoldMs: 30 * 60 * 1000,
};

function createHarness(
  entries: CatalogueEntry[],
  config: Partial<SessionConfig> = {},
  options: SessionControllerOptions = {}
) {
  const clock = new FakeClock();
  let slots: DisplaySlots = { current: null, incoming: null };
  let ended = false;
  let held = false;
  let keepAwake = false;
  let loadingSlow = false;
  const loadFailures: { id: string; reason: 'error' | 'timeout'; failures: number; manual: boolean }[] = [];
  const offlineFallbacks: string[] = [];
  const prefetched: string[] = [];
  const pendingCrossfades: { complete: (finished: boolean) => void; durationMs: number }[] = [];
  const pendingFadeOuts: ((finished: boolean) => void)[] = [];

  const controller = new SessionController(
    entries,
    { ...defaultConfig, ...config },
    {
      onSlotsChange: (next) => {
        slots = next;
      },
      onEndedChange: (next) => {
        ended = next;
      },
      onHoldChange: (next) => {
        held = next;
      },
      onLoadingSlowChange: (next) => {
        loadingSlow = next;
      },
      onLoadFailure: (info) => {
        loadFailures.push({
          id: info.entry.id,
          reason: info.reason,
          failures: info.failures,
          manual: info.manual,
        });
      },
      onOfflineFallback: (entry) => {
        offlineFallbacks.push(entry.id);
      },
      setKeepAwake: (active) => {
        keepAwake = active;
      },
      fadeCurrentIn: () => {},
      runCrossfade: (onComplete, durationMs) => {
        pendingCrossfades.push({ complete: onComplete, durationMs });
      },
      fadeCurrentOut: (onComplete) => {
        pendingFadeOuts.push(onComplete);
      },
      snapOpacities: (currentVisible) => {
        // Verify slots have already been emitted before snapOpacities reads them.
        if (currentVisible && slots.current === null) {
          throw new Error('snapOpacities(true) called before current slot was emitted');
        }
        if (currentVisible && slots.incoming !== null && slots.current?.requestId === slots.incoming.requestId) {
          throw new Error('duplicate requestId across slots');
        }
      },
      prefetch: (url) => {
        prefetched.push(url);
      },
      getScreen: () => ({ size: { width: 1920, height: 1080 }, scale: 2 }),
      setTimeout: clock.setTimeout,
      clearTimeout: clock.clearTimeout,
      now: () => clock.nowMs,
      random: () => 0.5,
    },
    options
  );

  return {
    clock,
    controller,
    get slots() {
      return slots;
    },
    get ended() {
      return ended;
    },
    get held() {
      return held;
    },
    get keepAwake() {
      return keepAwake;
    },
    get loadingSlow() {
      return loadingSlow;
    },
    loadFailures,
    offlineFallbacks,
    prefetched,
    pendingCrossfades,
    pendingFadeOuts,
    flushCrossfade(finished = true) {
      pendingCrossfades.shift()?.complete(finished);
    },
    flushFadeOut(finished = true) {
      pendingFadeOuts.shift()?.(finished);
    },
  };
}

test('two-slot crossfade promotes incoming to current cleanly and ignores stale fade callbacks', () => {
  const h = createHarness([makeEntry('a'), makeEntry('b'), makeEntry('c')]);
  h.controller.start();
  const req1 = h.slots.current!.requestId;
  h.controller.onDisplay(req1);
  expect(h.controller.getState()).toBe('showing');

  // After interval, incoming loads while current stays visible.
  h.clock.advance(defaultConfig.intervalMs);
  expect(h.slots.current?.requestId).toBe(req1);
  expect(h.slots.incoming).not.toBeNull();
  const req2 = h.slots.incoming!.requestId;

  // When incoming finishes loading, crossfade runs using ambient duration.
  h.controller.onDisplay(req2);
  expect(h.controller.getState()).toBe('crossfading');
  expect(h.pendingCrossfades[0].durationMs).toBe(defaultConfig.crossfadeMs);
  expect(h.controller.getDisplayed()?.requestId).toBe(req2);
  const staleFadeCb = h.pendingCrossfades[0].complete;

  // User skips mid-crossfade to req3 -> req2 promotes to current (never snaps back to req1!)
  // and old crossfade callback is ignored.
  h.controller.next();
  expect(h.slots.current?.requestId).toBe(req2);
  const req3 = h.slots.incoming!.requestId;
  h.controller.onDisplay(req3);
  expect(h.pendingCrossfades[1].durationMs).toBe(420);
  staleFadeCb(true); // stale fade from req2!
  expect(h.controller.getState()).toBe('crossfading');
  expect(h.slots.incoming?.requestId).toBe(req3);

  // Completing req3's fade promotes req3 cleanly.
  h.pendingCrossfades[1].complete(true);
  expect(h.controller.getState()).toBe('showing');
  expect(h.slots.current?.requestId).toBe(req3);
  expect(h.slots.incoming).toBeNull();
});

test('rapid Right and Left presses advance cleanly without jumping back to an older painting', () => {
  const entries = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => makeEntry(id));
  const h = createHarness(entries);
  h.controller.start();
  const idA = h.slots.current!.entry.id;
  h.controller.onDisplay(h.slots.current!.requestId);

  // Press Right #1: B loads and begins crossfading in.
  h.controller.next();
  const idB = h.slots.incoming!.entry.id;
  h.controller.onDisplay(h.slots.incoming!.requestId);
  expect(h.controller.getState()).toBe('crossfading');

  // Press Right #2 mid-crossfade: B must promote to current (never revert to A!) while C loads.
  h.controller.next();
  expect(h.slots.current?.entry.id).toBe(idB);
  const idC = h.slots.incoming!.entry.id;
  expect(idC).not.toBe(idA);
  expect(idC).not.toBe(idB);

  // Press Right #3 BEFORE C finishes loading: current stays B, D replaces unloaded C (no ghost history).
  h.controller.next();
  expect(h.slots.current?.entry.id).toBe(idB);
  const idD = h.slots.incoming!.entry.id;
  expect(idD).not.toBe(idC);
  h.controller.onDisplay(h.slots.incoming!.requestId);
  h.pendingCrossfades.at(-1)!.complete(true);
  expect(h.slots.current?.entry.id).toBe(idD);

  // Now pressing Left steps back through actually-viewed history: D -> B -> A!
  expect(h.controller.previous()).toBe(true);
  expect(h.slots.incoming?.entry.id).toBe(idB);
  // Press Left again immediately before B finishes loading -> goes straight to A!
  expect(h.controller.previous()).toBe(true);
  expect(h.slots.incoming?.entry.id).toBe(idA);
  h.controller.onDisplay(h.slots.incoming!.requestId);
  h.pendingCrossfades.at(-1)!.complete(true);
  expect(h.slots.current?.entry.id).toBe(idA);

  // Press Right repeatedly forward through history (A -> B -> D) and beyond to a new work.
  h.controller.next();
  expect(h.slots.incoming?.entry.id).toBe(idB);
  h.controller.next();
  expect(h.slots.incoming?.entry.id).toBe(idD);
  h.controller.onDisplay(h.slots.incoming!.requestId);
  h.pendingCrossfades.at(-1)!.complete(true);
  expect(h.slots.current?.entry.id).toBe(idD);
});

test('end() watchdog unmounts artwork even when native fade callback is withheld', () => {
  const h = createHarness([makeEntry('a'), makeEntry('b')]);
  h.controller.start();
  h.controller.onDisplay(h.slots.current!.requestId);

  h.controller.end();
  expect(h.ended).toBe(true);
  expect(h.keepAwake).toBe(false);
  expect(h.slots.current).not.toBeNull();

  // Do NOT flushFadeOut — verify the hard watchdog clears current to null.
  h.clock.advance(defaultConfig.fadeMs + 1000);
  expect(h.slots.current).toBeNull();
  expect(h.slots.incoming).toBeNull();
  expect(h.clock.pendingCount()).toBe(0);
});

test('OLED grace deadline fades current to black if incoming load stalls', () => {
  const h = createHarness([makeEntry('a'), makeEntry('b')]);
  h.controller.start();
  h.controller.onDisplay(h.slots.current!.requestId);

  h.clock.advance(defaultConfig.intervalMs);
  expect(h.slots.current).not.toBeNull();
  expect(h.slots.incoming).not.toBeNull();

  // Incoming stalls past crossfadeLoadGraceMs -> current fades to black so it never overstays.
  h.clock.advance(defaultConfig.crossfadeLoadGraceMs);
  h.flushFadeOut(true);
  expect(h.slots.current).toBeNull();
  expect(h.slots.incoming).not.toBeNull();
});

test('restarting during end() fade-out does not let old fade callback wipe the new artwork', () => {
  const h = createHarness([makeEntry('a'), makeEntry('b')]);
  h.controller.start();
  h.controller.onDisplay(h.slots.current!.requestId);

  h.controller.end();
  h.controller.restartIfEnded();
  const restarted = h.slots.current;
  expect(restarted).not.toBeNull();

  h.flushFadeOut(false);
  expect(h.slots.current).toEqual(restarted);
});

test('Left/Right history navigation revisits previous work and advances forward', () => {
  const h = createHarness([makeEntry('a'), makeEntry('b'), makeEntry('c')]);
  h.controller.start();
  const firstId = h.slots.current!.entry.id;
  h.controller.onDisplay(h.slots.current!.requestId);

  h.controller.next();
  const secondId = h.slots.incoming!.entry.id;
  h.controller.onDisplay(h.slots.incoming!.requestId);
  h.flushCrossfade(true);
  expect(h.slots.current?.entry.id).toBe(secondId);

  // Previous returns to firstId.
  expect(h.controller.previous()).toBe(true);
  expect(h.slots.incoming?.entry.id).toBe(firstId);
  h.controller.onDisplay(h.slots.incoming!.requestId);
  h.flushCrossfade(true);
  expect(h.slots.current?.entry.id).toBe(firstId);

  // At start of history, previous returns false.
  expect(h.controller.previous()).toBe(false);
});

test('toggleHold pauses rotation ONLY up to the monotonic 5-minute exposure ceiling (retoggling cannot extend)', () => {
  const maxExposureMs = 5 * 60 * 1000;
  const h = createHarness([makeEntry('a'), makeEntry('b')], {
    intervalMs: 60 * 1000,
    maxExposureMs,
  });
  h.controller.start();
  h.controller.onDisplay(h.slots.current!.requestId);

  expect(h.controller.toggleHold()).toBe(true);
  expect(h.held).toBe(true);

  // Advancing past the 1m interval does NOT change the artwork while studying.
  h.clock.advance(2 * 60 * 1000);
  expect(h.slots.incoming).toBeNull();

  // Retoggling Hold off and back on does NOT reset the monotonic 5-minute deadline!
  expect(h.controller.toggleHold()).toBe(false);
  expect(h.controller.toggleHold()).toBe(true);

  // Advancing the remaining 3 minutes to the 5-minute deadline forces advance automatically.
  h.clock.advance(3 * 60 * 1000);
  expect(h.held).toBe(false);
  expect(h.slots.incoming).not.toBeNull();
});

test('offline failure falls back to starter/cached works instead of immediately ending', () => {
  const starter = makeEntry('starter', { localSource: 1 });
  const h = createHarness([makeEntry('net1'), makeEntry('net2'), makeEntry('net3')], { maxFailures: 5 }, {
    starterEntries: [starter],
  });
  h.controller.start();
  // First work is the local starter.
  expect(h.slots.current?.entry.id).toBe('starter');
  h.controller.onDisplay(h.slots.current!.requestId);

  // Next work fails twice on network -> falls back cleanly to cached/starter rather than dying.
  h.controller.next();
  h.controller.onError(h.slots.incoming!.requestId);
  h.clock.advance(defaultConfig.retryDelayMs);
  h.controller.onError(h.slots.incoming!.requestId);
  expect(h.ended).toBe(false);
});

test('AppState returning active after expired session starts a fresh session cleanly', () => {
  const h = createHarness([makeEntry('a'), makeEntry('b')], { sessionMs: 100_000 });
  h.controller.start();
  h.controller.onDisplay(h.slots.current!.requestId);

  h.controller.onAppStateChange('background');
  expect(h.controller.getState()).toBe('paused');
  h.clock.advance(200_000);
  h.controller.onAppStateChange('active');

  expect(h.ended).toBe(false);
  expect(h.keepAwake).toBe(true);
  expect(h.slots.current).not.toBeNull();
});

test('setFrameMode re-computes active layout immediately, setCollectionFilter filters live, and hideCurrent advances', () => {
  const h = createHarness([
    makeEntry('a', { type: 'Painting', technique: 'oil on canvas' }),
    makeEntry('b', { type: 'Print', technique: 'etching' }),
    makeEntry('c', { type: 'Painting', technique: 'oil on canvas' }),
  ]);
  h.controller.start();
  h.controller.onDisplay(h.slots.current!.requestId);
  expect(h.slots.current?.layout.kind).toBe('ambient-glow');

  h.controller.setFrameMode('walnut-floater');
  expect(h.slots.current?.layout.kind).toBe('floater');

  h.controller.setFrameMode('full-bleed');
  expect(h.slots.current?.layout.kind).toBe('full-bleed');

  // Switching to prints-drawings while viewing a Painting immediately advances to a matching Print.
  expect(h.controller.setCollectionFilter('prints-drawings')).toBe(1);
  expect(h.slots.incoming?.entry.id).toBe('b');

  const currentId = h.slots.current!.entry.id;
  const hiddenId = h.controller.hideCurrent();
  expect(hiddenId).toBe(currentId);
  expect(h.slots.incoming).not.toBeNull();
});

test('manual Right press shows slow-loading indicator after delay, uses faster timeout, and falls back offline across repeated presses', () => {
  const starter1 = makeEntry('starter1', { localSource: 1 });
  const starter2 = makeEntry('starter2', { localSource: 2 });
  const h = createHarness(
    [makeEntry('net1'), makeEntry('net2'), makeEntry('net3'), makeEntry('net4')],
    { manualLoadTimeoutMs: 12_000, loadingNoticeDelayMs: 350, maxFailures: 5 },
    { starterEntries: [starter1, starter2] }
  );
  h.controller.start();
  h.controller.onDisplay(h.slots.current!.requestId);
  // Multi-slide prefetch should warm up to 3 upcoming remote works.
  expect(h.prefetched.length).toBeGreaterThanOrEqual(2);

  // Press Right to load a remote work: loadingSlow stays false initially, then turns true after 350ms.
  h.controller.next();
  expect(h.loadingSlow).toBe(false);
  h.clock.advance(350);
  expect(h.loadingSlow).toBe(true);

  // Stalling to manualLoadTimeoutMs (12s, not 60s) times out without fading current to black first.
  h.clock.advance(11_650);
  expect(h.slots.current).not.toBeNull();
  expect(h.loadFailures).toHaveLength(1);
  expect(h.loadFailures[0].reason).toBe('timeout');
  expect(h.loadFailures[0].manual).toBe(true);

  // User presses Right again while offline -> failures must NOT reset to 0, so a 2nd failure triggers offline fallback!
  h.controller.next();
  h.controller.onError(h.slots.incoming!.requestId, 'offline');
  expect(h.offlineFallbacks.length).toBe(1);
  expect(h.loadingSlow).toBe(false);
  expect(h.slots.incoming?.entry.localSource).toBeDefined();
  h.controller.onDisplay(h.slots.incoming!.requestId);
  h.flushCrossfade(true);
  expect(h.slots.current?.entry.localSource).toBeDefined();
});
