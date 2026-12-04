import type { AuthoredExhibition } from './authoredExhibitions';
import type { CatalogueEntry, Size } from './catalogue';
import {
  GalleryCurator,
  matchesCollectionFilter,
  matchesGalleryFilters,
  MAX_ARTWORK_EXPOSURE_MS,
  SLIDE_PACE_MS,
  type CollectionFilter,
  type CuratedItem,
  type GalleryFilters,
  type SlidePace,
} from './curation';
import { computeArtworkLayout, type ArtworkLayout, type FrameMode } from './frame';

export type Shown = {
  entry: CatalogueEntry;
  /** Optional harmonious companion portrait paired for 2-up Gallery Diptych mode. */
  companion?: CatalogueEntry;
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
  /** Maximum time `current` may remain visible past deadline while waiting for `incoming` to load before fading to black. */
  crossfadeLoadGraceMs: number;
  loadTimeoutMs: number;
  /** Shorter load timeout for user-initiated Right/Left presses so a stalled network fails over quickly. */
  manualLoadTimeoutMs?: number;
  /** Delay before showing a subtle loading indicator during a manual Right/Left fetch. */
  loadingNoticeDelayMs?: number;
  retryDelayMs: number;
  maxFailures: number;
  /** Strict monotonic per-artwork OLED exposure cap (defaults to 5 minutes). */
  maxExposureMs?: number;
  /** @deprecated Kept for backwards compatibility with older callers/tests; clamped to `maxExposureMs`. */
  maxHoldMs?: number;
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
  onArtworkDisplayed?: (entry: CatalogueEntry, roomTitle: string) => void;
  /** Fires when a finite authored exhibition reaches its natural end (before fading to black). */
  onAuthoredShowFinished?: (title: string) => void;
  /** Fires when a fresh presentation arms or disarms the native tvOS Swift blanking watchdog. */
  onExposureArmed?: (generation: number, ttlMs: number) => void;
  onExposureDisarmed?: (keepBlankCover: boolean) => void;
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
  /** Fade `current` slot from 1 -> 0 to pure black (session end or OLED exposure deadline cutoff). */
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
  artistPenalties?: Readonly<Record<string, number>>;
  stylePenalties?: Readonly<Record<string, number>>;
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
 * - **Strict 5-minute monotonic exposure governor**: Every displayed artwork gets a single
 *   `exposureDeadlineAt = now + maxExposureMs` when it first becomes visible. Hold/Study toggles,
 *   frame-mode changes, load retries, and repeat requests for the same work NEVER extend that
 *   deadline. At `exposureDeadlineAt + crossfadeLoadGraceMs`, `current` unconditionally fades to
 *   pure black, and a native tvOS Swift watchdog enforces the same deadline even if JS stalls.
 * - **Finite authored exhibitions**: Supports curated finite sequences that play in exact order,
 *   skip unavailable works, and fade cleanly to pure black when complete.
 * - **Background safety**: Explicitly releases `keepAwake` and disarms the watchdog on backgrounding.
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
  private exposureGeneration = 0;
  private sessionStartedAt = 0;
  private lastFrameStyleId: string | undefined;
  private failures = 0;
  private held = false;
  private favoriteIdsSet: Set<string>;
  private prefetchLimit = 3;

  /** Monotonic exposure tracking for the currently visible artwork. */
  private currentExposureEntryId: string | null = null;
  private currentExposureDeadlineAt = 0;

  /** Active finite authored exhibition queue (when running an authored show). */
  private authoredShow: { title: string; items: CuratedItem[]; cursor: number; slideDurationMs: number } | null = null;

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
  private exposureTimer: TimerHandle | undefined;
  private graceTimer: TimerHandle | undefined;
  private loadingNoticeTimer: TimerHandle | undefined;
  private watchdogTimer: TimerHandle | undefined;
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
      artistPenalties: options.artistPenalties,
      stylePenalties: options.stylePenalties,
      collectionFilter: options.initialCollectionFilter,
      galleryFilters: options.initialGalleryFilters,
      random: effects.random,
    });
    const maxExposureMs = Math.min(
      MAX_ARTWORK_EXPOSURE_MS,
      config.maxExposureMs ?? MAX_ARTWORK_EXPOSURE_MS
    );
    this.config = {
      ...config,
      maxExposureMs,
      intervalMs: Math.min(config.intervalMs, maxExposureMs),
    };
    if (options.initialGalleryFilters) {
      const paceMs = SLIDE_PACE_MS[options.initialGalleryFilters.pace];
      this.config.intervalMs = Math.min(paceMs, maxExposureMs);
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

  getActiveAuthoredShowTitle(): string | null {
    return this.authoredShow?.title ?? null;
  }

  getMaxExposureMs(): number {
    return this.config.maxExposureMs ?? MAX_ARTWORK_EXPOSURE_MS;
  }

  getRemainingExposureMs(): number {
    if (!this.current || this.currentExposureDeadlineAt <= 0) return 0;
    return Math.max(0, this.currentExposureDeadlineAt - this.fx.now());
  }

  countByArtist(name: string): number {
    return this.curator.countByArtist(name);
  }

  countMatchingCollection(filter?: CollectionFilter): number {
    return this.curator.countMatching(filter);
  }

  countMatchingGallery(filters?: GalleryFilters): number {
    return this.curator.countMatching(this.curator.getCollectionFilter(), filters);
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

  setSessionDurationMs(durationMs: number): void {
    this.config.sessionMs = Math.max(5 * 60 * 1000, durationMs);
    if (this.state !== 'idle' && this.state !== 'paused') {
      const elapsed = this.fx.now() - this.sessionStartedAt;
      const remaining = Math.max(1000, this.config.sessionMs - elapsed);
      this.armSessionTimer(this.sessionId, remaining);
    }
  }

  setPrefetchLimit(limit: number): void {
    this.prefetchLimit = Math.max(0, Math.min(4, Math.floor(limit)));
  }

  updatePersonalizationPenalties(
    artistPenalties: Readonly<Record<string, number>>,
    stylePenalties: Readonly<Record<string, number>>
  ): void {
    this.curator.updatePenalties(artistPenalties, stylePenalties);
  }

  restartIfEnded(): void {
    if (this.state === 'idle') {
      this.start();
    }
  }

  /** Starts a finite, ordered authored museum exhibition that fades cleanly to black at close. */
  startAuthoredExhibition(exhibition: AuthoredExhibition): boolean {
    if (exhibition.items.length === 0) return false;
    this.authoredShow = {
      title: exhibition.title,
      items: [...exhibition.items],
      cursor: 0,
      slideDurationMs: Math.min(exhibition.slideDurationMs, this.getMaxExposureMs()),
    };
    this.start(/* preserveAuthoredShow */ true);
    return true;
  }

  /** Jumps directly to a specific artwork (e.g., from Recently Viewed or Top Shelf deep link). */
  jumpToEntry(entry: CatalogueEntry, roomTitle = 'Recently Viewed'): void {
    this.authoredShow = null;
    if (this.state === 'idle' || this.state === 'paused') {
      this.clearAllTimers();
      this.sessionId += 1;
      this.fadeId += 1;
      const currentSession = this.sessionId;
      this.failures = 0;
      this.current = null;
      this.incoming = null;
      this.history = [];
      this.historyIndex = -1;
      this.sessionStartedAt = this.fx.now();
      this.fx.onEndedChange(false);
      this.fx.setKeepAwake(true);
      this.armSessionTimer(currentSession, this.config.sessionMs);
      this.loadItem(currentSession, { entry, roomTitle }, /* recordHistory */ true, /* manual */ true);
      return;
    }
    const currentSession = this.sessionId;
    this.setHeld(false);
    this.clearStepTimers();
    this.promoteIncomingIfCrossfading();
    this.pendingManualTransition = true;
    this.loadItem(currentSession, { entry, roomTitle }, /* recordHistory */ true, /* manual */ true);
  }

  start(preserveAuthoredShow = false): void {
    this.clearAllTimers();
    if (!preserveAuthoredShow) {
      this.authoredShow = null;
    }
    this.sessionId += 1;
    this.fadeId += 1;
    const currentSession = this.sessionId;
    this.failures = 0;
    this.offlineFallbackNotified = false;
    this.currentExposureEntryId = null;
    this.currentExposureDeadlineAt = 0;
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
      this.fx.onExposureDisarmed?.(false);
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
    this.authoredShow = null;
    this.sessionId += 1;
    this.fadeId += 1;
    const endedSession = this.sessionId;
    const activeFade = this.fadeId;
    this.state = 'idle';
    this.currentExposureEntryId = null;
    this.currentExposureDeadlineAt = 0;
    this.setLoadingSlow(false);
    this.setHeld(false);
    this.incoming = null;
    this.emitSlots();
    this.fx.onEndedChange(true);
    this.fx.setKeepAwake(false);
    this.fx.onExposureDisarmed?.(false);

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
      this.beginExposureWindow(currentSession, this.current.entry.id);
      this.fx.onArtworkDisplayed?.(this.current.entry, this.current.roomTitle);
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
      this.fx.onArtworkDisplayed?.(this.incoming.entry, this.incoming.roomTitle);

      if (!this.current) {
        // `current` already faded to black while `incoming` was loading -> promote and fade in cleanly.
        this.pendingManualTransition = false;
        this.current = this.incoming;
        this.incoming = null;
        this.state = 'showing';
        this.emitSlots();
        this.fx.snapOpacities(false);
        this.beginExposureWindow(currentSession, this.current.entry.id);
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

    this.promoteIncomingIfCrossfading();
    this.pendingManualTransition = manual;

    // If browsing history, step forward in history; otherwise pull next curated/authored work.
    if (this.historyIndex < this.history.length - 1) {
      this.historyIndex += 1;
      this.loadItem(currentSession, this.history[this.historyIndex], /* recordHistory */ false, manual);
      return;
    }

    const item = this.nextItem();
    if (!item) {
      if (this.authoredShow) {
        this.fx.onAuthoredShowFinished?.(this.authoredShow.title);
      }
      this.end();
      return;
    }

    // Single-work collection guardrail: if an automatic deadline triggered and the only available work
    // is the exact same artwork whose exposure window has expired, park black instead of looping it!
    if (
      !manual &&
      this.current &&
      item.entry.id === this.current.entry.id &&
      this.currentExposureDeadlineAt > 0 &&
      this.fx.now() >= this.currentExposureDeadlineAt - 1000
    ) {
      this.end();
      return;
    }

    this.loadItem(currentSession, item, /* recordHistory */ true, manual);
  }

  /** Return to the previous artwork in session history (Left button / swipe). */
  previous(): boolean {
    if (this.state === 'idle' || this.state === 'paused') return false;
    this.promoteIncomingIfCrossfading();
    if (this.historyIndex <= 0) return false;
    const currentSession = this.sessionId;
    this.setHeld(false);
    this.clearStepTimers();
    this.pendingManualTransition = true;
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
   * Toggles Play/Pause Study Hold on the current artwork.
   * Uses ONLY the remaining monotonic 5-minute OLED exposure budget — retoggling Hold
   * never extends an artwork past `currentExposureDeadlineAt`.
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

    const remaining = this.getRemainingExposureMs();
    if (remaining <= 1000) {
      // Exposure budget exhausted — advance cleanly instead of extending static dwell.
      this.next(/* manual */ false);
      return false;
    }

    this.setHeld(true);
    this.fx.clearTimeout(this.stepTimer);
    this.stepTimer = undefined;
    // `exposureTimer` remains armed at `currentExposureDeadlineAt` and will auto-advance when budget ends.
    return true;
  }

  /** Live-updates the frame mode and immediately re-lays out the visible artwork (preserving exposure deadline!). */
  setFrameMode(mode: FrameMode): void {
    this.frameMode = mode;
    if (this.current) {
      const companion =
        mode === 'diptych'
          ? (this.current.companion ?? this.curator.pickCompanionPortrait(this.current.entry))
          : undefined;
      this.current = {
        ...this.current,
        companion,
        layout: this.buildLayout(this.current.entry, companion),
      };
    }
    if (this.incoming) {
      const companion =
        mode === 'diptych'
          ? (this.incoming.companion ?? this.curator.pickCompanionPortrait(this.incoming.entry))
          : undefined;
      this.incoming = {
        ...this.incoming,
        companion,
        layout: this.buildLayout(this.incoming.entry, companion),
      };
    }
    this.emitSlots();
  }

  /** Updates the active collection filter and immediately advances if the current piece does not match. */
  setCollectionFilter(filter: CollectionFilter): number {
    this.authoredShow = null;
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
    this.authoredShow = null;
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
    this.config.intervalMs = Math.min(ms, this.getMaxExposureMs());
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
      this.currentExposureEntryId = null;
      this.currentExposureDeadlineAt = 0;
      this.setLoadingSlow(false);
      this.setHeld(false);
      this.current = null;
      this.incoming = null;
      this.fx.snapOpacities(false);
      this.fx.setKeepAwake(false);
      this.fx.onExposureDisarmed?.(false);
      this.emitSlots();
      return;
    }

    if (nextState === 'active') {
      if (this.state === 'paused') {
        const elapsed = this.fx.now() - this.sessionStartedAt;
        const remaining = this.config.sessionMs - elapsed;
        if (remaining <= 0) {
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
    this.currentExposureEntryId = null;
    this.currentExposureDeadlineAt = 0;
    this.setLoadingSlow(false);
    this.setHeld(false);
    this.fx.setKeepAwake(false);
    this.fx.onExposureDisarmed?.(false);
  }

  private setLoadingSlow(value: boolean): void {
    if (this.loadingSlow === value) return;
    this.loadingSlow = value;
    this.fx.onLoadingSlowChange?.(value);
  }

  private setHeld(value: boolean): void {
    if (this.held === value) return;
    this.held = value;
    this.fx.onHoldChange?.(value);
  }

  private emitSlots(): void {
    this.fx.onSlotsChange({ current: this.current, incoming: this.incoming });
  }

  /**
   * Starts (or preserves, if the exact same artwork is re-shown) the single monotonic
   * 5-minute OLED exposure deadline and arms both the JS timer and native Swift watchdog.
   */
  private beginExposureWindow(currentSession: number, entryId: string): void {
    const now = this.fx.now();
    const maxMs = this.getMaxExposureMs();

    if (this.currentExposureEntryId !== entryId || this.currentExposureDeadlineAt <= now) {
      this.currentExposureEntryId = entryId;
      this.currentExposureDeadlineAt = now + maxMs;
    }

    const remainingMs = Math.max(500, this.currentExposureDeadlineAt - now);
    this.exposureGeneration += 1;
    const gen = this.exposureGeneration;

    // Native Swift watchdog sits at `remainingMs + grace + 5s` as a hard failsafe if JS ever hangs.
    const nativeTtlMs = remainingMs + this.config.crossfadeLoadGraceMs + 5000;
    this.fx.onExposureArmed?.(gen, nativeTtlMs);

    this.fx.clearTimeout(this.exposureTimer);
    this.exposureTimer = this.fx.setTimeout(() => {
      if (this.sessionId !== currentSession || !this.current) return;
      if (this.state === 'showing') {
        this.setHeld(false);
        this.next(/* manual */ false);
      } else if (this.state === 'loading' || this.state === 'retrying') {
        this.armStrictGraceCutoff(currentSession, this.requestId);
      }
    }, remainingMs);
  }

  /** Ensures `current` fades to pure black no later than `exposureDeadlineAt + crossfadeLoadGraceMs`. */
  private armStrictGraceCutoff(currentSession: number, reqId: number): void {
    if (!this.current || this.graceTimer !== undefined) return;
    const now = this.fx.now();
    const hardCutoffAt =
      this.currentExposureDeadlineAt > 0
        ? this.currentExposureDeadlineAt + this.config.crossfadeLoadGraceMs
        : now + this.config.crossfadeLoadGraceMs;
    const delayMs = Math.max(0, Math.min(this.config.crossfadeLoadGraceMs, hardCutoffAt - now));
    this.graceTimer = this.fx.setTimeout(() => {
      this.graceTimer = undefined;
      if (this.sessionId === currentSession && this.current) {
        this.fadeCurrentToBlackDuringLoad(currentSession, reqId);
      }
    }, delayMs);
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
    if (this.held) return;
    const desiredInterval = this.authoredShow
      ? this.authoredShow.slideDurationMs
      : this.config.intervalMs;
    const remainingBudget = this.getRemainingExposureMs();
    const delayMs =
      remainingBudget > 0 ? Math.min(desiredInterval, remainingBudget) : desiredInterval;

    this.stepTimer = this.fx.setTimeout(() => {
      if (
        this.sessionId === currentSession &&
        this.state === 'showing' &&
        this.current?.requestId === reqId &&
        !this.held
      ) {
        this.next(/* manual */ false);
      }
    }, Math.max(50, delayMs));
  }

  private nextItem(): CuratedItem | undefined {
    if (this.authoredShow) {
      if (this.authoredShow.cursor >= this.authoredShow.items.length) {
        return undefined;
      }
      const next = this.authoredShow.items[this.authoredShow.cursor];
      this.authoredShow.cursor += 1;
      return next;
    }
    return this.curator.takeNext();
  }

  private prefetchUpcoming(): void {
    if (this.prefetchLimit <= 0) return;
    if (this.authoredShow) {
      const slice = this.authoredShow.items.slice(
        this.authoredShow.cursor,
        this.authoredShow.cursor + this.prefetchLimit
      );
      for (const item of slice) {
        if (!item.entry.localSource) this.fx.prefetch(item.entry.url);
      }
      return;
    }
    const upcoming = this.curator.peekMany(this.prefetchLimit);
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

  private buildLayout(entry: CatalogueEntry, companion?: CatalogueEntry): ArtworkLayout {
    const { size: screen, scale } = this.fx.getScreen();
    const safeScale = scale > 0 ? scale : 1;
    const orientationLocked = this.curator.getGalleryFilters().orientation !== 'all';
    const layout = computeArtworkLayout(
      { width: entry.width / safeScale, height: entry.height / safeScale },
      screen,
      {
        mode: this.frameMode,
        previousStyleId: this.lastFrameStyleId,
        isPainting: entry.type === 'Painting',
        orientationLocked,
        companionSize: companion
          ? { width: companion.width / safeScale, height: companion.height / safeScale }
          : undefined,
        random: this.fx.random,
      }
    );
    if (layout.kind !== 'full-bleed' && layout.kind !== 'fill-screen') {
      this.lastFrameStyleId = layout.style.id;
    }
    return layout;
  }

  private promoteIncomingIfCrossfading(): void {
    if (this.state !== 'crossfading' || !this.incoming) return;
    this.fadeId += 1;
    this.clearStepTimers();
    this.current = this.incoming;
    this.incoming = null;
    this.state = 'showing';
    this.pendingHistoryAppend = false;
    this.beginExposureWindow(this.sessionId, this.current.entry.id);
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
    // Clear step/notice/watchdog timers, but preserve any active `graceTimer` so retries cannot extend OLED grace!
    this.fx.clearTimeout(this.stepTimer);
    this.fx.clearTimeout(this.loadingNoticeTimer);
    this.fx.clearTimeout(this.watchdogTimer);
    this.stepTimer = undefined;
    this.loadingNoticeTimer = undefined;
    this.watchdogTimer = undefined;

    this.fadeId += 1;
    this.requestId += 1;
    const reqId = this.requestId;

    if (recordHistory) {
      if (this.pendingHistoryAppend && this.historyIndex === this.history.length - 1 && this.history.length > 0) {
        this.history[this.historyIndex] = item;
      } else {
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

    const companion =
      this.frameMode === 'diptych'
        ? (item.companion ?? this.curator.pickCompanionPortrait(item.entry))
        : undefined;

    const shown: Shown = {
      entry: item.entry,
      companion,
      roomTitle: item.roomTitle,
      layout: this.buildLayout(item.entry, companion),
      requestId: reqId,
    };

    if (!this.current) {
      this.state = 'loading';
      this.current = shown;
      this.incoming = null;
      this.emitSlots();
      this.fx.snapOpacities(false);
    } else {
      this.state = 'loading';
      this.incoming = shown;
      this.emitSlots();
      this.fx.snapOpacities(true);

      // Arm strict grace cutoff on automatic transitions OR if the current artwork is already at/past its 5m deadline.
      if (!manual || this.getRemainingExposureMs() <= 0) {
        this.armStrictGraceCutoff(currentSession, reqId);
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
    if (!this.current) return;
    this.fadeId += 1;
    const activeFade = this.fadeId;
    const clearCurrent = () => {
      if (this.sessionId === currentSession && this.fadeId === activeFade) {
        this.fx.clearTimeout(this.watchdogTimer);
        this.watchdogTimer = undefined;
        this.current = null;
        this.currentExposureEntryId = null;
        this.currentExposureDeadlineAt = 0;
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
        this.beginExposureWindow(currentSession, this.current.entry.id);
        this.prefetchUpcoming();
        this.armDisplayTimer(currentSession, this.current.requestId);
      }
    };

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
    // Preserve `graceTimer` across retries so consecutive failures cannot keep `current` alive past its deadline!
    this.fx.clearTimeout(this.stepTimer);
    this.fx.clearTimeout(this.loadingNoticeTimer);
    this.fx.clearTimeout(this.watchdogTimer);
    this.stepTimer = undefined;
    this.loadingNoticeTimer = undefined;
    this.watchdogTimer = undefined;

    const failedEntry = this.incoming?.entry ?? this.current?.entry;
    const failedId = failedEntry?.id;
    const wasManual = this.pendingManualTransition;

    if (this.incoming?.requestId === reqId) {
      this.incoming = null;
    } else if (this.current?.requestId === reqId) {
      this.current = null;
      this.currentExposureEntryId = null;
      this.currentExposureDeadlineAt = 0;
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

    // In authored finite exhibitions, simply skip unavailable works in sequence without injecting unrelated fallbacks.
    if (this.authoredShow) {
      const next = this.nextItem();
      if (next && this.failures < this.config.maxFailures) {
        this.loadItem(currentSession, next, /* recordHistory */ true, wasManual);
      } else {
        this.end();
      }
      return;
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
    this.fx.clearTimeout(this.exposureTimer);
    this.fx.clearTimeout(this.sessionTimer);
    this.fx.clearTimeout(this.endWatchdogTimer);
    this.exposureTimer = undefined;
    this.sessionTimer = undefined;
    this.endWatchdogTimer = undefined;
  }
}
