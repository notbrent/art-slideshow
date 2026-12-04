import type { CatalogueEntry, Size } from './catalogue';
import {
  GalleryCurator,
  matchesCollectionFilter,
  matchesGalleryFilters,
  SLIDE_PACE_MS,
  type CollectionFilter,
  type CuratedItem,
  type GalleryFilters,
  type SlidePace,
} from './curation';
import { computeArtworkLayout, type ArtworkLayout, type FrameMode } from './frame';

export type Shown = {
  entry: CatalogueEntry;
  roomTitle: string;
  layout: ArtworkLayout;
  requestId: number;
};

export type DisplaySlots = {
  current: Shown | null;
  incoming: Shown | null;
};

export type SessionState =
  | 'idle'
  | 'loading'
  | 'showing'
  | 'crossfading'
  | 'fading_out'
  | 'retrying'
  | 'paused';

export type SessionConfig = {
  intervalMs: number;
  sessionMs: number;
  fadeMs: number;
  crossfadeMs: number;
  /** Faster crossfade used for manual remote navigation (Right/Left) so rapid clicks feel snappy. */
  manualCrossfadeMs?: number;
  /** Maximum time `current` may remain visible while waiting for `incoming` to load before fading to black. */
  crossfadeLoadGraceMs: number;
  loadTimeoutMs: number;
  /** Shorter load timeout for user-initiated Right/Left presses so a stalled network fails over quickly. */
  manualLoadTimeoutMs?: number;
  /** Delay before showing a subtle loading indicator during a manual Right/Left fetch. */
  loadingNoticeDelayMs?: number;
  retryDelayMs: number;
  maxFailures: number;
  /** Maximum OLED-safe duration a user-initiated Play/Pause hold may last before resuming automatically. */
  maxHoldMs: number;
};

export type LoadFailureInfo = {
  entry: CatalogueEntry;
  reason: 'error' | 'timeout';
  message?: string;
  failures: number;
  manual: boolean;
};

export type TimerHandle = ReturnType<typeof setTimeout>;

export type SessionEffects = {
  onSlotsChange: (slots: DisplaySlots) => void;
  onEndedChange: (ended: boolean) => void;
  onHoldChange?: (held: boolean) => void;
  onArtworkDisplayed?: (entry: CatalogueEntry) => void;
  /** Fires `true` when a manual slide change is noticeably waiting on the network, `false` once resolved. */
  onLoadingSlowChange?: (loading: boolean) => void;
  /** Fires when an artwork fails to load or times out (for telemetry / diagnostics). */
  onLoadFailure?: (info: LoadFailureInfo) => void;
  /** Fires when consecutive network failures fall back to cached or bundled local artworks. */
  onOfflineFallback?: (entry: CatalogueEntry) => void;
  setKeepAwake: (active: boolean) => void;
  /** Fade `current` slot from 0 -> 1 (initial slide or after black). */
  fadeCurrentIn: () => void;
  /** Crossfade `incoming` (0 -> 1) over `current` (1 -> 0) over `durationMs`. Calls `onComplete` when done. */
  runCrossfade: (onComplete: (finished: boolean) => void, durationMs: number) => void;
  /** Fade `current` slot from 1 -> 0 to pure black (session end or slow-network OLED safety cutoff). */
  fadeCurrentOut: (onComplete: (finished: boolean) => void) => void;
  /** Immediately reset opacity of slots: `currentVisible` sets current=1 (else 0); incoming always 0. */
  snapOpacities: (currentVisible: boolean) => void;
  prefetch: (url: string) => void;
  getScreen: () => { size: Size; scale: number };
  setTimeout: (fn: () => void, ms: number) => TimerHandle;
  clearTimeout: (handle: TimerHandle | undefined) => void;
  now: () => number;
  random?: () => number;
};

export type SessionControllerOptions = {
  starterEntries?: readonly CatalogueEntry[];
  favoriteIds?: ReadonlySet<string>;
  hiddenIds?: ReadonlySet<string>;
  seenIds?: ReadonlySet<string>;
  initialFrameMode?: FrameMode;
  initialCollectionFilter?: CollectionFilter;
  initialGalleryFilters?: GalleryFilters;
};

const MAX_HISTORY = 50;
const MAX_CACHED_FALLBACKS = 40;

/**
 * Deterministic two-slot crossfade state machine for an OLED-safe Apple TV art gallery.
 *
 * Key guarantees:
 * - Every session increments `sessionId`, every artwork request increments `requestId`, and every
 *   fade animation increments `fadeId` so stale callbacks/watchdogs can never corrupt a newer state.
 * - Both `end()` and crossfade transitions arm hard fallback watchdogs so a dropped native animation
 *   callback can never leave an artwork frozen on screen.
 * - Preloads `incoming` while `current` stays visible, with a strict OLED grace deadline (`crossfadeLoadGraceMs`)
 *   that fades `current` to black if `incoming` is slow—never exceeding exposure limits.
 * - Falls back to disk-cached or bundled starter artworks during brief Wi-Fi outages instead of dying to black.
 */
export class SessionController {
  private readonly curator: GalleryCurator;
  private readonly starterEntries: readonly CatalogueEntry[];
  private readonly config: SessionConfig;
  private readonly fx: SessionEffects;

  private state: SessionState = 'idle';
  private frameMode: FrameMode;
  private sessionId = 0;
  private requestId = 0;
  private fadeId = 0;
  private sessionStartedAt = 0;
  private lastFrameStyleId: string | undefined;
  private failures = 0;
  private held = false;
  private stayOnArtwork = false;
  private favoriteIdsSet: Set<string>;

  private current: Shown | null = null;
  private incoming: Shown | null = null;

  private history: CuratedItem[] = [];
  private historyIndex = -1;
  private pendingHistoryAppend = false;
  private pendingManualTransition = false;
  private loadingSlow = false;
  private offlineFallbackNotified = false;
  private cachedFallbacks: CuratedItem[] = [];
  private fallbackCursor = 0;

  private stepTimer: TimerHandle | undefined;
  private graceTimer: TimerHandle | undefined;
  private loadingNoticeTimer: TimerHandle | undefined;
  private watchdogTimer: TimerHandle | undefined;
  private holdTimer: TimerHandle | undefined;
  private sessionTimer: TimerHandle | undefined;
  private endWatchdogTimer: TimerHandle | undefined;

  constructor(
    catalogue: readonly CatalogueEntry[],
    config: SessionConfig,
    effects: SessionEffects,
    options: SessionControllerOptions = {}
  ) {
    this.starterEntries = options.starterEntries ?? [];
    this.favoriteIdsSet = new Set(options.favoriteIds ?? []);
    this.curator = new GalleryCurator(catalogue, {
      starterEntries: this.starterEntries,
      favoriteIds: options.favoriteIds,
      hiddenIds: options.hiddenIds,
      seenIds: options.seenIds,
      collectionFilter: options.initialCollectionFilter,
      galleryFilters: options.initialGalleryFilters,
      random: effects.random,
    });
    this.config = { ...config };
    if (options.initialGalleryFilters) {
      const paceMs = SLIDE_PACE_MS[options.initialGalleryFilters.pace];
      if (paceMs === null) {
        this.stayOnArtwork = true;
      } else {
        this.config.intervalMs = paceMs;
      }
    }
    this.fx = effects;
    this.frameMode = options.initialFrameMode ?? 'ambient-glow';
  }

  getState(): SessionState {
    return this.state;
  }

  getFrameMode(): FrameMode {
    return this.frameMode;
  }

  getCollectionFilter(): CollectionFilter {
    return this.curator.getCollectionFilter();
  }

  getGalleryFilters(): GalleryFilters {
    return this.curator.getGalleryFilters();
  }

  countMatchingCollection(filter?: CollectionFilter): number {
    return this.curator.countMatching(filter);
  }

  countMatchingGallery(filters?: GalleryFilters): number {
    return this.curator.countMatching(this.curator.getCollectionFilter(), filters);
  }

  isStayPace(): boolean {
    return this.stayOnArtwork;
  }

  isHeld(): boolean {
    return this.held;
  }

  getCurrent(): Shown | null {
    return this.current;
  }

  /**
   * Returns the artwork currently visible (or actively fading in during a crossfade),
   * so placards and actions like Favorite target the piece the viewer is looking at.
   */
  getDisplayed(): Shown | null {
    if (this.state === 'crossfading' && this.incoming) {
      return this.incoming;
    }
    return this.current;
  }

  restartIfEnded(): void {
    if (this.state === 'idle') {
      this.start();
    }
  }

  start(): void {
    this.clearAllTimers();
    this.sessionId += 1;
    this.fadeId += 1;
    const currentSession = this.sessionId;
    this.failures = 0;
    this.offlineFallbackNotified = false;
    this.setLoadingSlow(false);
    this.setHeld(false);
    this.current = null;
    this.incoming = null;
    this.history = [];
    this.historyIndex = -1;
    this.pendingHistoryAppend = false;
    this.pendingManualTransition = false;

    const first = this.nextItem();
    if (!first) {
      this.state = 'idle';
      this.fx.snapOpacities(false);
      this.emitSlots();
      this.fx.onEndedChange(true);
      this.fx.setKeepAwake(false);
      return;
    }

    this.sessionStartedAt = this.fx.now();
    this.fx.onEndedChange(false);
    this.fx.setKeepAwake(true);
    this.armSessionTimer(currentSession, this.config.sessionMs);
    this.loadItem(currentSession, first, /* recordHistory */ true);
  }

  end(): void {
    if (this.state === 'idle') return;
    this.clearAllTimers();
    this.sessionId += 1;
    this.fadeId += 1;
    const endedSession = this.sessionId;
    const activeFade = this.fadeId;
    this.state = 'idle';
    this.setLoadingSlow(false);
    this.setHeld(false);
    this.incoming = null;
    this.emitSlots();
    this.fx.onEndedChange(true);
    this.fx.setKeepAwake(false);

    if (!this.current) {
      this.fx.snapOpacities(false);
      return;
    }

    const finalize = () => {
      if (this.sessionId === endedSession && this.fadeId === activeFade) {
        this.fx.clearTimeout(this.endWatchdogTimer);
        this.endWatchdogTimer = undefined;
        this.current = null;
        this.incoming = null;
        this.fx.snapOpacities(false);
        this.emitSlots();
      }
    };

    // Hard deadline guarantees unmount to pure black even if the native fade callback is dropped.
    this.endWatchdogTimer = this.fx.setTimeout(finalize, this.config.fadeMs + 1000);
    this.fx.fadeCurrentOut(() => finalize());
  }

  onDisplay(reqId: number): void {
    if (this.state === 'idle' || this.state === 'paused') return;
    const currentSession = this.sessionId;

    // Initial load into `current` (from black)
    if (this.state === 'loading' && this.current?.requestId === reqId && !this.incoming) {
      this.clearStepTimers();
      this.setLoadingSlow(false);
      this.failures = 0;
      if (!this.current.entry.localSource) {
        this.offlineFallbackNotified = false;
      }
      this.pendingHistoryAppend = false;
      this.pendingManualTransition = false;
      this.state = 'showing';
      this.recordCached(this.current.entry, this.current.roomTitle);
      this.fx.onArtworkDisplayed?.(this.current.entry);
      this.fx.fadeCurrentIn();
      this.prefetchUpcoming();
      this.armDisplayTimer(currentSession, reqId);
      return;
    }

    // Staged load into `incoming` while `current` is visible -> smooth crossfade!
    if (this.incoming?.requestId === reqId && (this.state === 'loading' || this.state === 'showing')) {
      this.clearStepTimers();
      this.setLoadingSlow(false);
      this.failures = 0;
      if (!this.incoming.entry.localSource) {
        this.offlineFallbackNotified = false;
      }
      this.pendingHistoryAppend = false;
      this.recordCached(this.incoming.entry, this.incoming.roomTitle);
      this.fx.onArtworkDisplayed?.(this.incoming.entry);

      if (!this.current) {
        // `current` already faded to black while `incoming` was loading -> promote and fade in cleanly.
        this.pendingManualTransition = false;
        this.current = this.incoming;
        this.incoming = null;
        this.state = 'showing';
        this.emitSlots();
        this.fx.snapOpacities(false);
        this.fx.fadeCurrentIn();
        this.prefetchUpcoming();
        this.armDisplayTimer(currentSession, this.current.requestId);
        return;
      }

      const durationMs = this.pendingManualTransition
        ? (this.config.manualCrossfadeMs ?? Math.min(450, this.config.crossfadeMs))
        : this.config.crossfadeMs;
      this.pendingManualTransition = false;
      this.beginCrossfade(currentSession, reqId, durationMs);
    }
  }

  onError(reqId: number, message?: string): void {
    if (this.state === 'idle' || this.state === 'paused') return;
    const isCurrentReq = !this.incoming && this.current?.requestId === reqId && this.state === 'loading';
    const isIncomingReq = this.incoming?.requestId === reqId;
    if (!isCurrentReq && !isIncomingReq) return;
    this.handleLoadFailure(this.sessionId, reqId, 'error', message);
  }

  /** Advance to the next artwork (Right button / swipe or automatic timer). */
  next(manual = true): void {
    if (this.state === 'idle' || this.state === 'paused') return;
    const currentSession = this.sessionId;
    this.setHeld(false);
    this.clearStepTimers();

    // If a crossfade is already in progress, commit the fading-in artwork to `current`
    // immediately so rapid Right presses advance forward instead of snapping back to the older painting.
    this.promoteIncomingIfCrossfading();
    this.pendingManualTransition = manual;

    // If browsing history, step forward in history; otherwise pull next curated work.
    if (this.historyIndex < this.history.length - 1) {
      this.historyIndex += 1;
      this.loadItem(currentSession, this.history[this.historyIndex], /* recordHistory */ false, manual);
      return;
    }
    const item = this.nextItem();
    if (item) {
      this.loadItem(currentSession, item, /* recordHistory */ true, manual);
    }
  }

  /** Return to the previous artwork in session history (Left button / swipe). */
  previous(): boolean {
    if (this.state === 'idle' || this.state === 'paused') return false;
    // Commit any active crossfade before stepping back so Left returns to the immediately preceding painting.
    this.promoteIncomingIfCrossfading();
    if (this.historyIndex <= 0) return false;
    const currentSession = this.sessionId;
    this.setHeld(false);
    this.clearStepTimers();
    this.pendingManualTransition = true;
    // If the latest entry was appended by an unloaded Right press, drop that ghost entry first.
    if (this.pendingHistoryAppend && this.historyIndex === this.history.length - 1) {
      this.history.pop();
      this.historyIndex = this.history.length - 1;
      this.pendingHistoryAppend = false;
      if (this.historyIndex <= 0) {
        if (this.incoming) {
          this.incoming = null;
          this.setLoadingSlow(false);
          this.state = this.current ? 'showing' : 'idle';
          this.emitSlots();
          this.fx.snapOpacities(Boolean(this.current));
          if (this.current) {
            this.armDisplayTimer(currentSession, this.current.requestId);
          }
        }
        return false;
      }
    }
    this.historyIndex -= 1;
    this.loadItem(currentSession, this.history[this.historyIndex], /* recordHistory */ false, /* manual */ true);
    return true;
  }

  /** Backward-compatible alias for `next()`. */
  skip(): void {
    this.next();
  }

  /**
   * Toggles Play/Pause hold on the current artwork.
   * Enforces `config.maxHoldMs` (30 min default) as a hard OLED safety cap before auto-resuming.
   */
  toggleHold(): boolean {
    if (this.state === 'idle' || this.state === 'paused') return false;
    if (this.held) {
      this.setHeld(false);
      if (this.state === 'showing' && this.current) {
        this.armDisplayTimer(this.sessionId, this.current.requestId);
      }
      return false;
    }

    this.setHeld(true);
    this.fx.clearTimeout(this.stepTimer);
    this.stepTimer = undefined;
    const currentSession = this.sessionId;
    this.holdTimer = this.fx.setTimeout(() => {
      if (this.sessionId === currentSession && this.held) {
        this.setHeld(false);
        if (this.state === 'showing') {
          this.next(/* manual */ false);
        }
      }
    }, this.config.maxHoldMs);
    return true;
  }

  /** Live-updates the frame mode and immediately re-lays out the visible artwork. */
  setFrameMode(mode: FrameMode): void {
    this.frameMode = mode;
    if (this.current) {
      this.current = {
        ...this.current,
        layout: this.buildLayout(this.current.entry),
      };
    }
    if (this.incoming) {
      this.incoming = {
        ...this.incoming,
        layout: this.buildLayout(this.incoming.entry),
      };
    }
    this.emitSlots();
  }

  /** Updates the active collection filter and immediately advances if the current piece does not match. */
  setCollectionFilter(filter: CollectionFilter): number {
    this.curator.setCollectionFilter(filter);
    const matchingCount = this.curator.countMatching(filter);
    const displayed = this.getDisplayed();
    if (
      this.state !== 'idle' &&
      this.state !== 'paused' &&
      displayed &&
      !matchesCollectionFilter(displayed.entry, filter)
    ) {
      this.next(/* manual */ true);
    } else if (this.state === 'showing') {
      this.prefetchUpcoming();
    }
    return matchingCount;
  }

  /** Updates multi-museum Exhibitions, facet filters, and slide pace live. */
  setGalleryFilters(filters: GalleryFilters): number {
    this.curator.setGalleryFilters(filters);
    this.applySlidePace(filters.pace);
    const matchingCount = this.curator.countMatching(this.curator.getCollectionFilter(), filters);
    const displayed = this.getDisplayed();
    if (
      matchingCount > 0 &&
      this.state !== 'idle' &&
      this.state !== 'paused' &&
      displayed &&
      !matchesGalleryFilters(displayed.entry, filters, this.favoriteIdsSet, this.curator.getCollectionFilter())
    ) {
      this.next(/* manual */ true);
    } else if (this.state === 'showing') {
      this.prefetchUpcoming();
      if (this.current) {
        this.armDisplayTimer(this.sessionId, this.current.requestId);
      }
    }
    return matchingCount;
  }

  private applySlidePace(pace: SlidePace): void {
    const ms = SLIDE_PACE_MS[pace];
    if (ms === null) {
      this.stayOnArtwork = true;
      this.fx.clearTimeout(this.stepTimer);
      this.stepTimer = undefined;
    } else {
      this.stayOnArtwork = false;
      this.config.intervalMs = ms;
    }
  }

  setFavorite(id: string, isFavorite: boolean): void {
    if (isFavorite) {
      this.favoriteIdsSet.add(id);
    } else {
      this.favoriteIdsSet.delete(id);
    }
    this.curator.setFavorite(id, isFavorite);
  }

  /** Permanently hides the current work from future playback and advances to the next artwork. */
  hideCurrent(): string | null {
    this.promoteIncomingIfCrossfading();
    const target = this.current?.entry.id ?? null;
    if (!target) return null;
    this.curator.hide(target);
    this.history = this.history.filter((h) => h.entry.id !== target);
    this.historyIndex = Math.min(this.historyIndex, this.history.length - 1);
    this.pendingHistoryAppend = false;
    this.cachedFallbacks = this.cachedFallbacks.filter((c) => c.entry.id !== target);
    if (this.state !== 'idle' && this.state !== 'paused') {
      this.next(/* manual */ true);
    }
    return target;
  }

  onAppStateChange(nextState: string): void {
    if (nextState === 'background') {
      if (this.state === 'idle' || this.state === 'paused') return;
      this.clearAllTimers();
      this.sessionId += 1;
      this.fadeId += 1;
      this.state = 'paused';
      this.setLoadingSlow(false);
      this.setHeld(false);
      this.current = null;
      this.incoming = null;
      this.fx.snapOpacities(false);
      this.emitSlots();
      return;
    }

    if (nextState === 'active') {
      if (this.state === 'paused') {
        const elapsed = this.fx.now() - this.sessionStartedAt;
        const remaining = this.config.sessionMs - elapsed;
        if (remaining <= 0) {
          // User explicitly returned to the app after the previous session expired: start fresh!
          this.start();
          return;
        }
        this.sessionId += 1;
        this.fadeId += 1;
        const currentSession = this.sessionId;
        this.fx.setKeepAwake(true);
        this.armSessionTimer(currentSession, remaining);
        const item = this.nextItem();
        if (item) {
          this.loadItem(currentSession, item, /* recordHistory */ true);
        } else {
          this.end();
        }
      }
    }
  }

  dispose(): void {
    this.clearAllTimers();
    this.sessionId += 1;
    this.fadeId += 1;
    this.state = 'idle';
    this.setLoadingSlow(false);
    this.setHeld(false);
    this.fx.setKeepAwake(false);
  }

  private setLoadingSlow(value: boolean): void {
    if (this.loadingSlow === value) return;
    this.loadingSlow = value;
    this.fx.onLoadingSlowChange?.(value);
  }

  private setHeld(value: boolean): void {
    if (this.held === value) return;
    this.held = value;
    this.fx.clearTimeout(this.holdTimer);
    this.holdTimer = undefined;
    this.fx.onHoldChange?.(value);
  }

  private emitSlots(): void {
    this.fx.onSlotsChange({ current: this.current, incoming: this.incoming });
  }

  private armSessionTimer(currentSession: number, durationMs: number): void {
    this.fx.clearTimeout(this.sessionTimer);
    this.sessionTimer = this.fx.setTimeout(() => {
      if (this.sessionId === currentSession && this.state !== 'idle') {
        this.end();
      }
    }, durationMs);
  }

  private armDisplayTimer(currentSession: number, reqId: number): void {
    this.fx.clearTimeout(this.stepTimer);
    if (this.held || this.stayOnArtwork) return;
    this.stepTimer = this.fx.setTimeout(() => {
      if (
        this.sessionId === currentSession &&
        this.state === 'showing' &&
        this.current?.requestId === reqId &&
        !this.held &&
        !this.stayOnArtwork
      ) {
        this.next(/* manual */ false);
      }
    }, this.config.intervalMs);
  }

  private nextItem(): CuratedItem | undefined {
    return this.curator.takeNext();
  }

  private prefetchUpcoming(): void {
    const upcoming = this.curator.peekMany(3);
    for (const item of upcoming) {
      if (!item.entry.localSource) {
        this.fx.prefetch(item.entry.url);
      }
    }
  }

  private recordCached(entry: CatalogueEntry, roomTitle: string): void {
    if (this.cachedFallbacks.some((c) => c.entry.id === entry.id)) return;
    this.cachedFallbacks.push({ entry, roomTitle });
    if (this.cachedFallbacks.length > MAX_CACHED_FALLBACKS) {
      this.cachedFallbacks.shift();
    }
  }

  private nextOfflineFallback(excludeId?: string): CuratedItem | undefined {
    const candidates: CuratedItem[] = [
      ...this.cachedFallbacks,
      ...this.starterEntries.map((entry) => ({ entry, roomTitle: 'Offline Gallery' })),
    ];
    const unique: CuratedItem[] = [];
    const seen = new Set<string>();
    for (const item of candidates) {
      if (item.entry.id === excludeId || seen.has(item.entry.id)) continue;
      seen.add(item.entry.id);
      unique.push(item);
    }
    if (unique.length === 0) return undefined;
    const item = unique[this.fallbackCursor % unique.length];
    this.fallbackCursor += 1;
    return item;
  }

  private buildLayout(entry: CatalogueEntry): ArtworkLayout {
    const { size: screen, scale } = this.fx.getScreen();
    const safeScale = scale > 0 ? scale : 1;
    const layout = computeArtworkLayout(
      { width: entry.width / safeScale, height: entry.height / safeScale },
      screen,
      {
        mode: this.frameMode,
        previousStyleId: this.lastFrameStyleId,
        isPainting: entry.type === 'Painting',
        random: this.fx.random,
      }
    );
    if (layout.kind !== 'full-bleed' && layout.kind !== 'fill-screen') {
      this.lastFrameStyleId = layout.style.id;
    }
    return layout;
  }

  /**
   * Commits an in-progress crossfade's `incoming` artwork into `current` at full opacity
   * so interrupting a crossfade never snaps the older painting back onto screen.
   */
  private promoteIncomingIfCrossfading(): void {
    if (this.state !== 'crossfading' || !this.incoming) return;
    this.fadeId += 1;
    this.clearStepTimers();
    this.current = this.incoming;
    this.incoming = null;
    this.state = 'showing';
    this.pendingHistoryAppend = false;
    this.emitSlots();
    this.fx.snapOpacities(true);
  }

  private loadItem(
    currentSession: number,
    item: CuratedItem,
    recordHistory: boolean,
    manual = false
  ): void {
    if (this.sessionId !== currentSession) return;
    this.clearStepTimers();
    this.fadeId += 1;
    this.requestId += 1;
    const reqId = this.requestId;

    if (recordHistory) {
      if (this.pendingHistoryAppend && this.historyIndex === this.history.length - 1 && this.history.length > 0) {
        // Replace an unloaded newly-appended entry so rapid Right skips do not leave ghost items in history.
        this.history[this.historyIndex] = item;
      } else {
        // Truncate forward branch if user had navigated backward and now loads a new curated work.
        if (this.historyIndex < this.history.length - 1) {
          this.history = this.history.slice(0, this.historyIndex + 1);
        }
        this.history.push(item);
        if (this.history.length > MAX_HISTORY) {
          this.history.shift();
        }
        this.historyIndex = this.history.length - 1;
      }
      this.pendingHistoryAppend = true;
    } else {
      this.pendingHistoryAppend = false;
    }

    const shown: Shown = {
      entry: item.entry,
      roomTitle: item.roomTitle,
      layout: this.buildLayout(item.entry),
      requestId: reqId,
    };

    if (!this.current) {
      // Loading straight into `current` from pure black.
      this.state = 'loading';
      this.current = shown;
      this.incoming = null;
      this.emitSlots();
      this.fx.snapOpacities(false);
    } else {
      // Stage into `incoming` while `current` stays visible for a seamless crossfade.
      this.state = 'loading';
      this.incoming = shown;
      this.emitSlots();
      this.fx.snapOpacities(true);

      // OLED safety grace deadline applies to automatic interval transitions (where `current` has already
      // been shown for a full interval). Manual presses use the shorter `manualLoadTimeoutMs` to fail over
      // cleanly to another artwork without stranding the user on a black screen.
      if (!manual) {
        this.graceTimer = this.fx.setTimeout(() => {
          if (this.sessionId === currentSession && this.incoming?.requestId === reqId && this.current) {
            this.fadeCurrentToBlackDuringLoad(currentSession, reqId);
          }
        }, this.config.crossfadeLoadGraceMs);
      }
    }

    if (manual && !item.entry.localSource) {
      const noticeDelay = this.config.loadingNoticeDelayMs ?? 350;
      this.loadingNoticeTimer = this.fx.setTimeout(() => {
        if (this.sessionId === currentSession && this.state === 'loading' && this.requestId === reqId) {
          this.setLoadingSlow(true);
        }
      }, noticeDelay);
    } else {
      this.setLoadingSlow(false);
    }

    const timeoutMs = manual
      ? (this.config.manualLoadTimeoutMs ?? Math.min(12_000, this.config.loadTimeoutMs))
      : this.config.loadTimeoutMs;

    this.stepTimer = this.fx.setTimeout(() => {
      if (this.sessionId === currentSession && this.state === 'loading' && this.requestId === reqId) {
        this.handleLoadFailure(currentSession, reqId, 'timeout');
      }
    }, timeoutMs);
  }

  private fadeCurrentToBlackDuringLoad(currentSession: number, reqId: number): void {
    this.fadeId += 1;
    const activeFade = this.fadeId;
    const clearCurrent = () => {
      if (this.sessionId === currentSession && this.fadeId === activeFade && this.incoming?.requestId === reqId) {
        this.fx.clearTimeout(this.watchdogTimer);
        this.watchdogTimer = undefined;
        this.current = null;
        this.emitSlots();
        this.fx.snapOpacities(false);
      }
    };
    this.watchdogTimer = this.fx.setTimeout(clearCurrent, this.config.fadeMs + 1000);
    this.fx.fadeCurrentOut(() => clearCurrent());
  }

  private beginCrossfade(currentSession: number, incomingReqId: number, durationMs: number): void {
    if (this.sessionId !== currentSession || this.incoming?.requestId !== incomingReqId) return;
    this.clearStepTimers();
    this.fadeId += 1;
    const activeFade = this.fadeId;
    this.state = 'crossfading';
    this.emitSlots();

    const finish = () => {
      if (
        this.sessionId === currentSession &&
        this.fadeId === activeFade &&
        this.state === 'crossfading' &&
        this.incoming?.requestId === incomingReqId
      ) {
        this.clearStepTimers();
        this.current = this.incoming;
        this.incoming = null;
        this.state = 'showing';
        this.emitSlots();
        this.fx.snapOpacities(true);
        this.prefetchUpcoming();
        this.armDisplayTimer(currentSession, this.current.requestId);
      }
    };

    // Hard deadline bound to `activeFade` + `incomingReqId`.
    this.watchdogTimer = this.fx.setTimeout(finish, durationMs + 1000);
    this.fx.runCrossfade(() => finish(), durationMs);
  }

  private handleLoadFailure(
    currentSession: number,
    reqId: number,
    reason: 'error' | 'timeout',
    message?: string
  ): void {
    if (this.sessionId !== currentSession || this.requestId !== reqId) return;
    this.clearStepTimers();
    const failedEntry = this.incoming?.entry ?? this.current?.entry;
    const failedId = failedEntry?.id;
    const wasManual = this.pendingManualTransition;

    // Clear the failed slot immediately so it cannot emit late events during backoff.
    if (this.incoming?.requestId === reqId) {
      this.incoming = null;
    } else if (this.current?.requestId === reqId) {
      this.current = null;
      this.fx.snapOpacities(false);
    }
    this.emitSlots();

    this.failures += 1;
    if (failedEntry) {
      this.fx.onLoadFailure?.({
        entry: failedEntry,
        reason,
        message,
        failures: this.failures,
        manual: wasManual,
      });
    }

    // Before giving up on a brief Wi-Fi hiccup, smoothly fall back to a cached or bundled starter work.
    if (this.failures >= 2) {
      const fallback = this.nextOfflineFallback(this.current?.entry.id ?? failedId);
      if (fallback && this.failures < this.config.maxFailures) {
        this.setLoadingSlow(false);
        if (!this.offlineFallbackNotified) {
          this.offlineFallbackNotified = true;
          this.fx.onOfflineFallback?.(fallback.entry);
        }
        this.loadItem(currentSession, fallback, /* recordHistory */ false, wasManual);
        return;
      }
    }

    if (this.failures >= this.config.maxFailures) {
      this.setLoadingSlow(false);
      this.end();
      return;
    }

    this.state = 'retrying';
    const retryMs = wasManual ? Math.min(300, this.config.retryDelayMs) : this.config.retryDelayMs * this.failures;
    this.stepTimer = this.fx.setTimeout(() => {
      if (this.sessionId === currentSession && this.state === 'retrying') {
        const item = this.nextItem();
        if (item) {
          this.loadItem(currentSession, item, /* recordHistory */ true, wasManual);
        } else {
          this.end();
        }
      }
    }, retryMs);
  }

  private clearStepTimers(): void {
    this.fx.clearTimeout(this.stepTimer);
    this.fx.clearTimeout(this.graceTimer);
    this.fx.clearTimeout(this.loadingNoticeTimer);
    this.fx.clearTimeout(this.watchdogTimer);
    this.stepTimer = undefined;
    this.graceTimer = undefined;
    this.loadingNoticeTimer = undefined;
    this.watchdogTimer = undefined;
  }

  private clearAllTimers(): void {
    this.clearStepTimers();
    this.fx.clearTimeout(this.holdTimer);
    this.fx.clearTimeout(this.sessionTimer);
    this.fx.clearTimeout(this.endWatchdogTimer);
    this.holdTimer = undefined;
    this.sessionTimer = undefined;
    this.endWatchdogTimer = undefined;
  }
}
