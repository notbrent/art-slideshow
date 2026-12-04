import { Image } from 'expo-image';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Observe, ObserveErrorBoundary, ObserveRoot, useObserve } from 'expo-observe';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  BackHandler,
  Easing,
  Linking,
  PixelRatio,
  Pressable,
  StyleSheet,
  TVEventControl,
  useTVEventHandler,
  useWindowDimensions,
  View,
} from 'react-native';

import catalogueJson from './assets/catalogue.json';
import {
  armNativeExposureWatchdogAsync,
  disarmNativeExposureWatchdogAsync,
  getTvDisplayModeAsync,
  subscribeDisplayModeChange,
  subscribeThermalStateChange,
  subscribeWatchdogBlanked,
  type TvDisplayModeInfo,
  type TvThermalState,
} from './modules/tv-display-mode';
import {
  computeArtworkOledDimmer,
  evaluateGalleryHours,
  GALLERY_HOURS_LABELS,
  GALLERY_HOURS_MODES,
  getTimeOfDayProfile,
  SESSION_DURATION_LABELS,
  SESSION_DURATION_MS,
  SESSION_DURATIONS,
  type GalleryHoursMode,
  type SessionDuration,
} from './src/ambiance';
import { buildAuthoredExhibitions, type AuthoredExhibitionId } from './src/authoredExhibitions';
import { filterCatalogue, type CatalogueEntry } from './src/catalogue';
import {
  artistKey,
  cycleValue,
  DEFAULT_COLLECTION_FILTER,
  DEFAULT_GALLERY_FILTERS,
  EXHIBITION_LABELS,
  matchesCollectionFilter,
  MAX_ARTWORK_EXPOSURE_MS,
  MOOD_FILTER_LABELS,
  MOOD_FILTERS,
  MUSEUM_FILTER_LABELS,
  MUSEUM_FILTERS,
  ORIENTATION_FILTER_LABELS,
  ORIENTATION_FILTERS,
  SLIDE_PACE_LABELS,
  SLIDE_PACES,
  SUBJECT_FILTER_LABELS,
  SUBJECT_FILTERS,
  summarizeGalleryFilters,
  type CollectionFilter,
  type ExhibitionId,
  type GalleryFilters,
} from './src/curation';
import {
  FRAME_MODES,
  FRAME_MODE_LABELS,
  nextFrameMode,
  previousFrameMode,
  type FrameMode,
} from './src/frame';
import { FramedArtwork } from './src/FramedArtwork';
import { HdrWarningModal } from './src/HdrWarningModal';
import {
  PIXEL_SHIFT_GLIDE_MS,
  pixelShiftIntervalMs,
  pixelShiftOffsetForStep,
} from './src/pixelShift';
import { MuseumPlacard, StatusPill, type PlacardMode } from './src/Placard';
import { parseIntervalMs } from './src/session';
import { SessionController, type DisplaySlots } from './src/sessionController';
import { STARTER_ENTRIES } from './src/starter';
import {
  bumpPenaltyMap,
  flushPreferences,
  loadPreferences,
  PANEL_LAYOUT_LABELS,
  recordRecentId,
  recordSeenId,
  savePreferences,
  toggleIdInList,
  togglePanelLayout,
  type GalleryPreferences,
  type PanelLayout,
} from './src/storage';

const catalogue = filterCatalogue(catalogueJson as CatalogueEntry[]);
const CATALOGUE_BY_ID = new Map<string, CatalogueEntry>(catalogue.map((e) => [e.id, e]));
const TOTAL_COLOR_PAINTINGS = catalogue.filter((e) => matchesCollectionFilter(e, 'color-paintings')).length;

// Hydrate bundled starter entries with measured pixel stats (`luma`, `lumaP95`, `palette`, `focalY`)
// from `assets/catalogue.json` so cold-launch slides get fast palette washes and calibrated dimming.
const HYDRATED_STARTER_ENTRIES: readonly CatalogueEntry[] = STARTER_ENTRIES.map((s) => {
  const fromCat = CATALOGUE_BY_ID.get(s.id);
  if (!fromCat) return s;
  return {
    ...s,
    luma: fromCat.luma,
    lumaP95: fromCat.lumaP95,
    palette: fromCat.palette,
    focalY: fromCat.focalY,
    mood: fromCat.mood ?? s.mood,
    style: fromCat.style ?? s.style,
    subjects: fromCat.subjects ?? s.subjects,
  };
});

const HAS_EXPLICIT_INTERVAL_OVERRIDE = Boolean(process.env.EXPO_PUBLIC_INTERVAL_SECONDS?.trim());
const INTERVAL_MS = Math.min(
  MAX_ARTWORK_EXPOSURE_MS,
  parseIntervalMs(process.env.EXPO_PUBLIC_INTERVAL_SECONDS, 300)
);
const FADE_MS = 1500;
const CROSSFADE_MS = 2800;
const MANUAL_CROSSFADE_MS = 420;
const CROSSFADE_LOAD_GRACE_MS = 10 * 1000;
const LOAD_TIMEOUT_MS = 60 * 1000;
const MANUAL_LOAD_TIMEOUT_MS = 12 * 1000;
const LOADING_NOTICE_DELAY_MS = 350;
const RETRY_DELAY_MS = 5 * 1000;
const MAX_FAILURES = 5;
const CAPTION_DURATION_MS = 6 * 1000;
const PLACARD_DURATION_MS = 15 * 1000;
const PLACARD_ABSOLUTE_MAX_MS = 60 * 1000;
const TOAST_DURATION_MS = 3000;
const QUICK_SKIP_THRESHOLD_MS = 8 * 1000;
const HDR_FALLBACK_POLL_MS = 5 * 60 * 1000;
const KEEP_AWAKE_TAG = 'session';
const MAX_DISK_CACHE_BYTES = 100 * 1024 * 1024;
const MAX_MEMORY_CACHE_COUNT = 6;

Image.configureCache({
  maxDiskSize: MAX_DISK_CACHE_BYTES,
  maxMemoryCount: MAX_MEMORY_CACHE_COUNT,
});

function ArtSlideshowApp() {
  const { markInteractive } = useObserve();
  const markedInteractiveRef = useRef(false);
  const markInteractiveRef = useRef(markInteractive);
  markInteractiveRef.current = markInteractive;

  const screen = useWindowDimensions();
  const screenRef = useRef(screen);
  screenRef.current = screen;

  const prefsRef = useRef<GalleryPreferences | null>(null);
  if (prefsRef.current === null) {
    prefsRef.current = loadPreferences();
  }

  const [clockTick, setClockTick] = useState(() => Date.now());
  const clockDate = new Date(clockTick);
  const timeProfile = getTimeOfDayProfile(clockDate.getHours(), clockDate.getMinutes());

  const initialMode: FrameMode = prefsRef.current.frameMode ?? timeProfile.defaultFrameMode;
  const initialCollectionFilter: CollectionFilter =
    prefsRef.current.collectionFilter ?? DEFAULT_COLLECTION_FILTER;
  const initialGalleryFilters: GalleryFilters = prefsRef.current.galleryFilters;
  const initialPanelLayout: PanelLayout = prefsRef.current.panelLayout;
  const initialAutoCaption: boolean = prefsRef.current.autoCaption;

  const [slots, setSlots] = useState<DisplaySlots>({ current: null, incoming: null });
  const slotsRef = useRef<DisplaySlots>(slots);
  slotsRef.current = slots;

  const [ended, setEnded] = useState(false);
  const [held, setHeld] = useState(false);
  const [lookCloser, setLookCloser] = useState(false);
  const lookCloserRef = useRef(false);
  lookCloserRef.current = lookCloser;
  const [frameMode, setFrameModeState] = useState<FrameMode>(initialMode);
  const [galleryFilters, setGalleryFiltersState] = useState<GalleryFilters>(initialGalleryFilters);
  const galleryFiltersRef = useRef<GalleryFilters>(initialGalleryFilters);
  galleryFiltersRef.current = galleryFilters;
  const [sessionDuration, setSessionDurationState] = useState<SessionDuration>(
    () => prefsRef.current!.sessionDuration
  );
  const [galleryHours, setGalleryHoursState] = useState<GalleryHoursMode>(
    () => prefsRef.current!.galleryHours
  );
  const galleryHoursRef = useRef<GalleryHoursMode>(galleryHours);
  galleryHoursRef.current = galleryHours;
  const [matchingCount, setMatchingCount] = useState<number>(TOTAL_COLOR_PAINTINGS);
  const [panelLayout, setPanelLayoutState] = useState<PanelLayout>(initialPanelLayout);
  const [autoCaption, setAutoCaptionState] = useState<boolean>(initialAutoCaption);
  const autoCaptionRef = useRef<boolean>(initialAutoCaption);
  autoCaptionRef.current = autoCaption;
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => prefsRef.current!.favoriteIds);
  const [recentIds, setRecentIds] = useState<string[]>(() => prefsRef.current!.recentIds);
  const [hiddenVersion, setHiddenVersion] = useState(0);
  const [placardMode, setPlacardMode] = useState<PlacardMode>('hidden');
  const placardModeRef = useRef<PlacardMode>('hidden');
  placardModeRef.current = placardMode;
  const [showCuratorNote, setShowCuratorNote] = useState(false);
  const showCuratorNoteRef = useRef(false);
  showCuratorNoteRef.current = showCuratorNote;
  const [placardJitter, setPlacardJitter] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [toast, setToast] = useState<string | null>(null);
  const [loadingSlow, setLoadingSlow] = useState(false);
  const [displayMode, setDisplayMode] = useState<TvDisplayModeInfo | null>(null);
  const [thermalState, setThermalState] = useState<TvThermalState>('nominal');
  const thermalStateRef = useRef<TvThermalState>('nominal');
  thermalStateRef.current = thermalState;
  const [checkingDisplay, setCheckingDisplay] = useState(false);
  const [hdrStatusNote, setHdrStatusNote] = useState<string | null>(null);
  const [hdrConfirming, setHdrConfirming] = useState(false);
  const hdrConfirmingRef = useRef(false);
  hdrConfirmingRef.current = hdrConfirming;
  const [suppressHdrWarning, setSuppressHdrWarning] = useState<boolean>(
    () => prefsRef.current!.suppressHdrWarning
  );
  const [activeAuthoredShowTitle, setActiveAuthoredShowTitle] = useState<string | null>(null);
  const activeAuthoredShowTitleRef = useRef<string | null>(null);
  activeAuthoredShowTitleRef.current = activeAuthoredShowTitle;

  const hdrLoggedRef = useRef(false);
  const hdrRecheckTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hdrNoteTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lastRoomTitleRef = useRef<string>('');
  const lastSlideDisplayedAtRef = useRef<number>(0);
  const initialUrlHandledRef = useRef(false);
  /** Date string (YYYY-MM-DD) for which Smart Night has already auto-switched to Evening Nocturnes. */
  const smartNightAppliedDateRef = useRef<string | null>(null);
  /** Suspends automatic Gallery Hours close after an explicit manual wake or setting change until next open window. */
  const manualHoursOverrideRef = useRef(false);

  const telemetryRef = useRef({
    slidesShown: 0,
    maxDwellSec: 0,
    dimmerSum: 0,
    dimmerCount: 0,
    hdrDetected: false,
    thermalDowngrades: 0,
    watchdogBlanks: 0,
    frameModeCounts: {} as Record<string, number>,
  });

  const hdrWarningVisible = Boolean(
    displayMode?.displayState === 'hdr' && !suppressHdrWarning && !ended
  );
  const hdrWarningVisibleRef = useRef(hdrWarningVisible);
  hdrWarningVisibleRef.current = hdrWarningVisible;

  useEffect(() => {
    if (!hdrWarningVisible) {
      setHdrConfirming(false);
    }
  }, [hdrWarningVisible]);

  const authoredExhibitions = useMemo(
    () => buildAuthoredExhibitions(catalogue, new Set(prefsRef.current?.hiddenIds ?? [])),
    [hiddenVersion]
  );
  const authoredExhibitionsRef = useRef(authoredExhibitions);
  authoredExhibitionsRef.current = authoredExhibitions;

  const recentEntries = useMemo(() => {
    const hiddenSet = new Set(prefsRef.current?.hiddenIds ?? []);
    const out: CatalogueEntry[] = [];
    for (let i = recentIds.length - 1; i >= 0; i--) {
      const id = recentIds[i];
      if (hiddenSet.has(id)) continue;
      const e = CATALOGUE_BY_ID.get(id);
      if (e) out.push(e);
    }
    return out;
  }, [recentIds, hiddenVersion]);

  const keepAwakeDesiredRef = useRef(false);
  const forceKeepAwake = useCallback(() => {
    void deactivateKeepAwake(KEEP_AWAKE_TAG)
      .catch(() => {})
      .finally(() => {
        if (keepAwakeDesiredRef.current && AppState.currentState === 'active') {
          void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
        }
      });
  }, []);

  useEffect(() => {
    if (ended || hdrWarningVisible) return;
    const id = setInterval(() => {
      if (keepAwakeDesiredRef.current && AppState.currentState === 'active') {
        forceKeepAwake();
      }
    }, 60 * 1000);
    return () => clearInterval(id);
  }, [ended, hdrWarningVisible, forceKeepAwake]);

  const placardTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const placardAbsoluteTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const orbitX = useRef(new Animated.Value(0)).current;
  const orbitY = useRef(new Animated.Value(0)).current;
  const orbitStepRef = useRef(0);

  useEffect(() => {
    if (ended) return;
    const intervalMs = pixelShiftIntervalMs(held);
    const id = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      orbitStepRef.current += 1;
      const next = pixelShiftOffsetForStep(orbitStepRef.current);
      Animated.parallel([
        Animated.timing(orbitX, {
          toValue: next.x,
          duration: PIXEL_SHIFT_GLIDE_MS,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(orbitY, {
          toValue: next.y,
          duration: PIXEL_SHIFT_GLIDE_MS,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]).start();
    }, intervalMs);
    return () => clearInterval(id);
  }, [ended, held, orbitX, orbitY]);

  useEffect(() => {
    Observe.setGlobalAttributes({
      frame_mode: frameMode,
      exhibition: galleryFilters.exhibition,
      museum_filter: galleryFilters.museum,
      orientation_filter: galleryFilters.orientation,
      mood_filter: galleryFilters.mood,
      slide_pace: galleryFilters.pace,
      session_duration: sessionDuration,
      gallery_hours: galleryHours,
      panel_layout: panelLayout,
    });
  }, [frameMode, galleryFilters, sessionDuration, galleryHours, panelLayout]);

  const opacitiesRef = useRef<Map<number, Animated.Value>>(new Map());
  const getOpacity = useCallback((requestId: number): Animated.Value => {
    let val = opacitiesRef.current.get(requestId);
    if (!val) {
      val = new Animated.Value(0);
      opacitiesRef.current.set(requestId, val);
    }
    return val;
  }, []);

  const showToast = useCallback((message: string) => {
    clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(null), TOAST_DURATION_MS);
  }, []);

  const flushExposureTelemetry = useCallback((reason: string) => {
    const t = telemetryRef.current;
    if (t.slidesShown === 0 && !t.hdrDetected && t.watchdogBlanks === 0) return;
    const meanDimmer =
      t.dimmerCount > 0 ? Number((t.dimmerSum / t.dimmerCount).toFixed(3)) : 0;
    Observe.logEvent('session.exposure_summary', {
      severity: t.hdrDetected || t.watchdogBlanks > 0 ? 'warn' : 'info',
      attributes: {
        reason,
        slides_shown: t.slidesShown,
        max_dwell_sec: Math.round(t.maxDwellSec),
        mean_dimmer: meanDimmer,
        hdr_detected: t.hdrDetected,
        thermal_downgrades: t.thermalDowngrades,
        watchdog_blanks: t.watchdogBlanks,
      },
    });
    telemetryRef.current = {
      slidesShown: 0,
      maxDwellSec: 0,
      dimmerSum: 0,
      dimmerCount: 0,
      hdrDetected: false,
      thermalDowngrades: 0,
      watchdogBlanks: 0,
      frameModeCounts: {},
    };
  }, []);

  const applyThermalPolicy = useCallback(
    (nextThermal: TvThermalState) => {
      thermalStateRef.current = nextThermal;
      setThermalState(nextThermal);
      const controller = controllerRef.current;
      if (nextThermal === 'critical') {
        telemetryRef.current.thermalDowngrades += 1;
        showToast('Apple TV warm · pausing gallery for safety');
        controller?.end();
      } else if (nextThermal === 'serious') {
        telemetryRef.current.thermalDowngrades += 1;
        controller?.setPrefetchLimit(1);
      } else {
        controller?.setPrefetchLimit(3);
      }
    },
    [showToast]
  );

  const applyDisplayModeSnapshot = useCallback(
    (info: TvDisplayModeInfo, userInitiated = false) => {
      setDisplayMode(info);
      if (info.thermalState !== thermalStateRef.current) {
        applyThermalPolicy(info.thermalState);
      }

      if (info.displayState === 'hdr') {
        telemetryRef.current.hdrDetected = true;
        if (!hdrLoggedRef.current) {
          hdrLoggedRef.current = true;
          Observe.logEvent('display.hdr_output_detected', {
            severity: 'warn',
            attributes: {
              edr_headroom: Number(info.currentEDRHeadroom.toFixed(2)),
              potential_edr_headroom: Number(info.potentialEDRHeadroom.toFixed(2)),
              ...(info.isMatchContentEnabled !== null
                ? { match_content_enabled: info.isMatchContentEnabled }
                : {}),
            },
          });
        }
      }

      if (info.isDisplayModeSwitchInProgress) {
        clearTimeout(hdrRecheckTimerRef.current);
        hdrRecheckTimerRef.current = setTimeout(() => {
          void getTvDisplayModeAsync().then((next) => applyDisplayModeSnapshot(next, false));
        }, 1500);
      } else if (userInitiated) {
        if (info.displayState === 'hdr') {
          clearTimeout(hdrNoteTimerRef.current);
          setHdrStatusNote(`Still outputting HDR (${info.currentEDRHeadroom.toFixed(1)}×)`);
          hdrNoteTimerRef.current = setTimeout(() => setHdrStatusNote(null), 3500);
        } else {
          setHdrStatusNote(null);
          showToast('Display is now in SDR');
        }
      }
    },
    [applyThermalPolicy, showToast]
  );

  const checkDisplayMode = useCallback(
    async (userInitiated = false) => {
      if (userInitiated) setCheckingDisplay(true);
      clearTimeout(hdrRecheckTimerRef.current);
      const info = await getTvDisplayModeAsync();
      if (userInitiated) setCheckingDisplay(false);
      applyDisplayModeSnapshot(info, userInitiated);
    },
    [applyDisplayModeSnapshot]
  );

  const confirmDisableHdrWarning = useCallback(() => {
    setSuppressHdrWarning(true);
    setHdrConfirming(false);
    if (prefsRef.current) {
      prefsRef.current = { ...prefsRef.current, suppressHdrWarning: true };
      savePreferences(prefsRef.current);
      flushPreferences();
    }
    Observe.logEvent('display.hdr_warning_disabled', {
      severity: 'warn',
      attributes: {
        edr_headroom: Number((displayMode?.currentEDRHeadroom ?? 1).toFixed(2)),
      },
    });
    showToast('HDR alert disabled (re-enable anytime in Gallery → OLED Care)');
  }, [displayMode, showToast]);

  const hidePlacard = useCallback(() => {
    clearTimeout(placardTimer.current);
    clearTimeout(placardAbsoluteTimer.current);
    placardModeRef.current = 'hidden';
    setPlacardMode('hidden');
  }, []);

  const showPlacard = useCallback((nextMode: Exclude<PlacardMode, 'hidden'>) => {
    clearTimeout(placardTimer.current);
    const wasHiddenOrCaption =
      placardModeRef.current === 'hidden' || placardModeRef.current === 'caption';
    placardModeRef.current = nextMode;
    setPlacardMode(nextMode);

    if (nextMode === 'caption') {
      clearTimeout(placardAbsoluteTimer.current);
      setPlacardJitter({
        x: Math.round((Math.random() * 2 - 1) * 26),
        y: Math.round((Math.random() * 2 - 1) * 16),
      });
      placardTimer.current = setTimeout(() => {
        placardModeRef.current = 'hidden';
        setPlacardMode('hidden');
      }, CAPTION_DURATION_MS);
    } else {
      if (wasHiddenOrCaption) {
        clearTimeout(placardAbsoluteTimer.current);
        placardAbsoluteTimer.current = setTimeout(() => {
          placardModeRef.current = 'hidden';
          setPlacardMode('hidden');
        }, PLACARD_ABSOLUTE_MAX_MS);
      }
      placardTimer.current = setTimeout(() => {
        clearTimeout(placardAbsoluteTimer.current);
        placardModeRef.current = 'hidden';
        setPlacardMode('hidden');
      }, PLACARD_DURATION_MS);
    }
  }, []);

  const resetPlacardIdleTimer = useCallback(() => {
    if (placardModeRef.current === 'full' || placardModeRef.current === 'exhibitions') {
      clearTimeout(placardTimer.current);
      placardTimer.current = setTimeout(() => {
        clearTimeout(placardAbsoluteTimer.current);
        placardModeRef.current = 'hidden';
        setPlacardMode('hidden');
      }, PLACARD_DURATION_MS);
    }
  }, []);

  const controllerRef = useRef<SessionController | null>(null);
  if (controllerRef.current === null) {
    const prefs = prefsRef.current;
    controllerRef.current = new SessionController(
      catalogue,
      {
        intervalMs: INTERVAL_MS,
        overrideIntervalMs: HAS_EXPLICIT_INTERVAL_OVERRIDE ? INTERVAL_MS : undefined,
        sessionMs: SESSION_DURATION_MS[prefs.sessionDuration],
        fadeMs: FADE_MS,
        crossfadeMs: CROSSFADE_MS,
        manualCrossfadeMs: MANUAL_CROSSFADE_MS,
        crossfadeLoadGraceMs: CROSSFADE_LOAD_GRACE_MS,
        loadTimeoutMs: LOAD_TIMEOUT_MS,
        manualLoadTimeoutMs: MANUAL_LOAD_TIMEOUT_MS,
        loadingNoticeDelayMs: LOADING_NOTICE_DELAY_MS,
        retryDelayMs: RETRY_DELAY_MS,
        maxFailures: MAX_FAILURES,
        maxExposureMs: MAX_ARTWORK_EXPOSURE_MS,
      },
      {
        onSlotsChange: (nextSlots) => {
          slotsRef.current = nextSlots;
          setSlots(nextSlots);
          const activeIds = new Set<number>();
          if (nextSlots.current) activeIds.add(nextSlots.current.requestId);
          if (nextSlots.incoming) activeIds.add(nextSlots.incoming.requestId);
          for (const key of opacitiesRef.current.keys()) {
            if (!activeIds.has(key)) opacitiesRef.current.delete(key);
          }
        },
        onEndedChange: (isEnded) => {
          setEnded(isEnded);
          if (isEnded) {
            setLookCloser(false);
            setActiveAuthoredShowTitle(null);
            hidePlacard();
            flushExposureTelemetry('session_ended');
          }
        },
        onAuthoredShowChange: (title) => {
          setActiveAuthoredShowTitle(title);
        },
        onHoldChange: (isHeld) => setHeld(isHeld),
        onAuthoredShowFinished: (title) => {
          showToast(`${title} complete · fading to black`);
        },
        onExposureArmed: (generation, ttlMs) => {
          void armNativeExposureWatchdogAsync(generation, ttlMs);
        },
        onExposureDisarmed: (generation, keepBlankCover) => {
          void disarmNativeExposureWatchdogAsync(generation, keepBlankCover);
        },
        onLoadingSlowChange: (isSlow) => setLoadingSlow(isSlow),
        onLoadFailure: ({ entry, reason, failures, manual }) => {
          Observe.logEvent('artwork.load_failed', {
            severity: failures >= MAX_FAILURES ? 'error' : 'warn',
            attributes: {
              artwork_id: entry.id,
              museum: entry.source,
              reason,
              consecutive_failures: failures,
              manual,
            },
          });
        },
        onOfflineFallback: (entry) => {
          Observe.logEvent('artwork.offline_fallback', {
            severity: 'info',
            attributes: { artwork_id: entry.id, museum: entry.source },
          });
          showToast('Connection slow · showing cached gallery');
        },
        onArtworkDisplayed: (entry, roomTitle) => {
          const nowMs = Date.now();
          if (lastSlideDisplayedAtRef.current > 0) {
            const dwellSec = (nowMs - lastSlideDisplayedAtRef.current) / 1000;
            if (dwellSec > telemetryRef.current.maxDwellSec) {
              telemetryRef.current.maxDwellSec = dwellSec;
            }
          }
          lastSlideDisplayedAtRef.current = nowMs;
          telemetryRef.current.slidesShown += 1;
          setLookCloser(false);
          setClockTick(nowMs);

          if (!markedInteractiveRef.current) {
            markedInteractiveRef.current = true;
            markInteractiveRef.current();
          }

          if (prefsRef.current) {
            const nextSeen = recordSeenId(prefsRef.current.seenIds, entry.id);
            const nextRecent = recordRecentId(prefsRef.current.recentIds, entry.id);
            prefsRef.current = { ...prefsRef.current, seenIds: nextSeen, recentIds: nextRecent };
            setRecentIds(nextRecent);
            savePreferences(prefsRef.current);
          }

          const isNewRoom = roomTitle !== lastRoomTitleRef.current;
          lastRoomTitleRef.current = roomTitle;
          const activePace = controllerRef.current?.getGalleryFilters().pace ?? '5m';
          const isFastPace = activePace === '1m' || activePace === '2m';
          const shouldShowAutoCaption =
            autoCaptionRef.current && (!isFastPace || isNewRoom);

          if (
            shouldShowAutoCaption &&
            !hdrWarningVisibleRef.current &&
            placardModeRef.current !== 'full' &&
            placardModeRef.current !== 'exhibitions'
          ) {
            showPlacard('caption');
          }
        },
        setKeepAwake: (active) => {
          keepAwakeDesiredRef.current = active;
          if (active) {
            forceKeepAwake();
          } else {
            void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
          }
        },
        fadeCurrentIn: () => {
          const cur = slotsRef.current.current;
          if (!cur) return;
          const op = getOpacity(cur.requestId);
          op.stopAnimation();
          Animated.timing(op, { toValue: 1, duration: FADE_MS, useNativeDriver: true }).start();
        },
        runCrossfade: (onComplete, durationMs) => {
          const cur = slotsRef.current.current;
          const inc = slotsRef.current.incoming;
          if (!inc) {
            onComplete(false);
            return;
          }
          const incOp = getOpacity(inc.requestId);
          incOp.stopAnimation();
          incOp.setValue(0);
          const animations = [
            Animated.timing(incOp, { toValue: 1, duration: durationMs, useNativeDriver: true }),
          ];
          if (cur) {
            const curOp = getOpacity(cur.requestId);
            curOp.stopAnimation();
            animations.push(
              Animated.timing(curOp, { toValue: 0, duration: durationMs, useNativeDriver: true })
            );
          }
          Animated.parallel(animations).start(({ finished }) => onComplete(finished));
        },
        fadeCurrentOut: (onComplete) => {
          const cur = slotsRef.current.current;
          if (!cur) {
            onComplete(true);
            return;
          }
          const op = getOpacity(cur.requestId);
          op.stopAnimation();
          Animated.timing(op, { toValue: 0, duration: FADE_MS, useNativeDriver: true }).start(
            ({ finished }) => onComplete(finished)
          );
        },
        snapOpacities: (currentVisible) => {
          const cur = slotsRef.current.current;
          const inc = slotsRef.current.incoming;
          if (cur) {
            const op = getOpacity(cur.requestId);
            op.stopAnimation();
            op.setValue(currentVisible ? 1 : 0);
          }
          if (inc) {
            const op = getOpacity(inc.requestId);
            op.stopAnimation();
            op.setValue(0);
          }
        },
        prefetch: (url) => {
          void Image.prefetch(url, 'disk').catch(() => {});
        },
        getScreen: () => ({ size: screenRef.current, scale: PixelRatio.get() }),
        setTimeout: (fn, ms) => setTimeout(fn, ms),
        clearTimeout: (handle) => clearTimeout(handle),
        now: () => Date.now(),
      },
      {
        starterEntries: HYDRATED_STARTER_ENTRIES,
        favoriteIds: new Set(prefs.favoriteIds),
        hiddenIds: new Set(prefs.hiddenIds),
        seenIds: new Set(prefs.seenIds),
        artistPenalties: prefs.artistPenalties,
        stylePenalties: prefs.stylePenalties,
        initialFrameMode: initialMode,
        initialCollectionFilter,
        initialGalleryFilters,
      }
    );
  }

  // Suspend slideshow rotation underneath while the blocking HDR alert is visible.
  useEffect(() => {
    controllerRef.current?.setSuspendedForAlert(hdrWarningVisible);
  }, [hdrWarningVisible]);

  // Enable tvOS Menu key interception whenever an in-tree overlay or Look Closer is active;
  // disable on the bare gallery stage so Menu still exits cleanly to the Apple TV Home Screen.
  const shouldInterceptMenuKey =
    hdrWarningVisible ||
    placardMode === 'full' ||
    placardMode === 'exhibitions' ||
    lookCloser;

  useEffect(() => {
    if (shouldInterceptMenuKey) {
      TVEventControl.enableTVMenuKey();
    } else {
      TVEventControl.disableTVMenuKey();
    }
    return () => {
      TVEventControl.disableTVMenuKey();
    };
  }, [shouldInterceptMenuKey]);

  // Subscribe to native AVDisplayManager mode switches, thermal state, and Swift blanking watchdog.
  useEffect(() => {
    const subDisplay = subscribeDisplayModeChange((info) => {
      applyDisplayModeSnapshot(info, false);
    });
    const subThermal = subscribeThermalStateChange((nextThermal) => {
      applyThermalPolicy(nextThermal);
    });
    const subWatchdog = subscribeWatchdogBlanked((gen) => {
      if (controllerRef.current?.handleNativeWatchdogBlanked(gen)) {
        telemetryRef.current.watchdogBlanks += 1;
      }
    });

    const pollId = setInterval(() => {
      if (AppState.currentState === 'active') {
        void checkDisplayMode(false);
      }
    }, HDR_FALLBACK_POLL_MS);

    return () => {
      subDisplay?.remove();
      subThermal?.remove();
      subWatchdog?.remove();
      clearInterval(pollId);
    };
  }, [applyDisplayModeSnapshot, applyThermalPolicy, checkDisplayMode]);

  // Gallery Hours & Smart Night scheduler (runs on 60s wall-clock tick; respects manual overrides
  // and applies Smart Night auto-nocturnes at most once per evening without overriding manual filter choices).
  useEffect(() => {
    if (galleryHours === 'off') {
      manualHoursOverrideRef.current = false;
      return;
    }
    const evaluate = () => {
      const now = new Date();
      const status = evaluateGalleryHours(galleryHoursRef.current, now.getHours());
      const controller = controllerRef.current;
      if (!controller) return;

      if (status.isOpen) {
        // Reaching an open window clears any previous manual closed-hours override.
        manualHoursOverrideRef.current = false;
      }

      if (!status.isOpen && !manualHoursOverrideRef.current && controller.getState() !== 'idle') {
        showToast('Gallery Hours closed · fading to black');
        controller.end();
        return;
      }

      const todayKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
      const curFilters = galleryFiltersRef.current;
      if (
        status.isOpen &&
        status.preferNocturnes &&
        smartNightAppliedDateRef.current !== todayKey &&
        !activeAuthoredShowTitleRef.current &&
        curFilters.exhibition === 'all' &&
        curFilters.mood === 'all' &&
        !curFilters.artist
      ) {
        smartNightAppliedDateRef.current = todayKey;
        const next: GalleryFilters = { ...curFilters, exhibition: 'evening-nocturnes' };
        const count = controller.setGalleryFilters(next);
        setGalleryFiltersState(next);
        setMatchingCount(count);
        if (prefsRef.current) {
          prefsRef.current = { ...prefsRef.current, galleryFilters: next };
          savePreferences(prefsRef.current);
        }
        showToast('Smart Night · switched to Evening Nocturnes');
      }
    };
    const id = setInterval(evaluate, 60 * 1000);
    return () => clearInterval(id);
  }, [galleryHours, showToast]);

  useEffect(() => {
    const controller = controllerRef.current;
    if (controller) {
      setMatchingCount(controller.countMatchingGallery());
    }
  }, []);

  useEffect(() => {
    if (galleryFilters.exhibition !== 'favorites') return;
    const controller = controllerRef.current;
    if (controller) {
      setMatchingCount(controller.countMatchingGallery(galleryFilters));
    }
  }, [favoriteIds, galleryFilters]);

  const canStartPlayback = useCallback(
    (manualWake: boolean): boolean => {
      if (thermalStateRef.current === 'critical') {
        showToast('Apple TV is too warm · wait a moment to resume');
        return false;
      }
      if (!manualWake) {
        const hours = evaluateGalleryHours(galleryHoursRef.current, new Date().getHours());
        if (!hours.isOpen) return false;
      } else {
        const hours = evaluateGalleryHours(galleryHoursRef.current, new Date().getHours());
        if (!hours.isOpen) {
          manualHoursOverrideRef.current = true;
        }
      }
      return true;
    },
    [showToast]
  );

  // Stable deep-link handler reading live state from refs (never causes getInitialURL replay loops!).
  const handleDeepLink = useCallback(
    (url: string | null) => {
      if (!url) return;
      const controller = controllerRef.current;
      if (!controller) return;
      if (!canStartPlayback(/* manualWake */ true)) return;

      const cleaned = url.replace(/^artslideshow:\/\//i, '').replace(/^\/+/, '');
      const [kind, rawId] = cleaned.split('/');
      const id = rawId ? decodeURIComponent(rawId) : '';
      const curFilters = galleryFiltersRef.current;

      if (kind === 'evening') {
        const next: GalleryFilters = {
          ...curFilters,
          exhibition: 'evening-nocturnes',
          artist: undefined,
        };
        const count = controller.setGalleryFilters(next);
        setGalleryFiltersState(next);
        setMatchingCount(count);
        controller.setSessionDurationMs(SESSION_DURATION_MS['1h']);
        setSessionDurationState('1h');
        controller.restartIfEnded();
        showToast('Evening Gallery · 60m');
      } else if (kind === 'authored' && id) {
        const show = authoredExhibitionsRef.current.find((s) => s.id === id);
        if (show && controller.startAuthoredExhibition(show)) {
          showToast(`${show.title} · ${show.durationLabel}`);
        }
      } else if (kind === 'exhibition' && id && id in EXHIBITION_LABELS) {
        const next: GalleryFilters = {
          ...curFilters,
          exhibition: id as ExhibitionId,
          artist: undefined,
        };
        const count = controller.setGalleryFilters(next);
        setGalleryFiltersState(next);
        setMatchingCount(count);
        controller.restartIfEnded();
        showToast(EXHIBITION_LABELS[id as ExhibitionId]);
      } else if (kind === 'artwork' && id) {
        const entry = CATALOGUE_BY_ID.get(id);
        if (entry && controller.jumpToEntry(entry, 'Featured Work')) {
          showToast(`Opened "${entry.title}"`);
        }
      }
    },
    [canStartPlayback, showToast]
  );

  // Consume initial launch URL strictly ONCE on mount; subscribe to live incoming URLs separately.
  useEffect(() => {
    if (!initialUrlHandledRef.current) {
      initialUrlHandledRef.current = true;
      void Linking.getInitialURL().then((url) => {
        if (url) handleDeepLink(url);
      });
    }
    const sub = Linking.addEventListener('url', ({ url }) => handleDeepLink(url));
    return () => sub.remove();
  }, [handleDeepLink]);

  useEffect(() => {
    const controller = controllerRef.current!;
    let started = false;
    const startSessionIfAllowed = () => {
      if (!canStartPlayback(/* manualWake */ false)) {
        setEnded(true);
        return;
      }
      started = true;
      controller.start();
    };

    if (AppState.currentState === 'active') {
      startSessionIfAllowed();
      hdrRecheckTimerRef.current = setTimeout(() => {
        void checkDisplayMode(false);
      }, 1400);
    }
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background') {
        flushPreferences();
        flushExposureTelemetry('backgrounded');
      }
      if (nextState === 'active' && !started) {
        startSessionIfAllowed();
      } else if (nextState === 'active') {
        if (!canStartPlayback(/* manualWake */ false)) {
          controller.end();
        } else {
          controller.onAppStateChange(nextState);
          if (keepAwakeDesiredRef.current) {
            forceKeepAwake();
          }
        }
      } else {
        controller.onAppStateChange(nextState);
      }
      if (nextState === 'active') {
        setClockTick(Date.now());
        hdrRecheckTimerRef.current = setTimeout(() => {
          void checkDisplayMode(false);
        }, 1000);
      }
    });
    return () => {
      subscription.remove();
      flushPreferences();
      clearTimeout(hdrRecheckTimerRef.current);
      clearTimeout(hdrNoteTimerRef.current);
      clearTimeout(placardTimer.current);
      clearTimeout(placardAbsoluteTimer.current);
      clearTimeout(toastTimer.current);
      controller.dispose();
    };
  }, [canStartPlayback, checkDisplayMode, flushExposureTelemetry, forceKeepAwake]);

  // Collapse Curator's Note drawer whenever leaving the full placard mode.
  useEffect(() => {
    if (placardMode !== 'full') {
      setShowCuratorNote(false);
    }
  }, [placardMode]);

  const dismissModal = useCallback(() => {
    if (placardModeRef.current === 'exhibitions') {
      showPlacard('full');
      return;
    }
    if (showCuratorNoteRef.current) {
      setShowCuratorNote(false);
      resetPlacardIdleTimer();
      return;
    }
    hidePlacard();
  }, [hidePlacard, resetPlacardIdleTimer, showPlacard]);

  // Unified Menu/Back handler (enabled via TVEventControl.enableTVMenuKey whenever an overlay or Look Closer is active).
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (hdrWarningVisibleRef.current) {
        // Step 1 stays strictly persistent; Step 2 backs out cleanly to Step 1.
        if (hdrConfirmingRef.current) {
          setHdrConfirming(false);
        }
        return true;
      }
      if (placardModeRef.current === 'full' || placardModeRef.current === 'exhibitions') {
        dismissModal();
        return true;
      }
      if (lookCloserRef.current) {
        setLookCloser(false);
        showToast('Returned to full frame');
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [dismissModal, showToast]);

  const recordQuickSkipIfNeeded = useCallback(() => {
    const cur = controllerRef.current?.getDisplayed();
    if (!cur || !prefsRef.current) return;
    const elapsed = Date.now() - lastSlideDisplayedAtRef.current;
    if (lastSlideDisplayedAtRef.current > 0 && elapsed < QUICK_SKIP_THRESHOLD_MS) {
      const aKey = artistKey(cur.entry.artist);
      const nextArtists = bumpPenaltyMap(prefsRef.current.artistPenalties, aKey, 1);
      const nextStyles = bumpPenaltyMap(prefsRef.current.stylePenalties, cur.entry.style, 1);
      prefsRef.current = {
        ...prefsRef.current,
        artistPenalties: nextArtists,
        stylePenalties: nextStyles,
      };
      controllerRef.current?.updatePersonalizationPenalties(nextArtists, nextStyles);
      savePreferences(prefsRef.current);
    }
  }, []);

  const toggleHoldCurrent = useCallback(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    const nowHeld = controller.toggleHold();
    const remSec = Math.max(1, Math.round(controller.getRemainingExposureMs() / 1000));
    const remMin = Math.ceil(remSec / 60);
    showToast(nowHeld ? `❚❚ Studying (${remMin}m left of 5m OLED limit)` : '▸ Resumed');
  }, [showToast]);

  const toggleLookCloser = useCallback(() => {
    setLookCloser((prev) => {
      const next = !prev;
      if (next) hidePlacard();
      showToast(next ? 'Look Closer · 4K brushwork tour' : 'Returned to full frame');
      return next;
    });
  }, [hidePlacard, showToast]);

  const toggleFavoriteCurrent = useCallback(() => {
    const cur = controllerRef.current?.getDisplayed();
    if (!cur || !prefsRef.current) return;
    const { list, included } = toggleIdInList(prefsRef.current.favoriteIds, cur.entry.id);
    prefsRef.current = { ...prefsRef.current, favoriteIds: list };
    savePreferences(prefsRef.current);
    setFavoriteIds(list);
    controllerRef.current?.setFavorite(cur.entry.id, included);
    showToast(included ? '★ Saved to Favorites' : 'Removed from Favorites');
  }, [showToast]);

  const hideCurrentArtwork = useCallback(() => {
    const cur = controllerRef.current?.getDisplayed();
    const hiddenId = controllerRef.current?.hideCurrent();
    if (!hiddenId || !prefsRef.current) return;
    const nextHidden = Array.from(new Set([...prefsRef.current.hiddenIds, hiddenId]));
    const nextArtists = bumpPenaltyMap(
      prefsRef.current.artistPenalties,
      cur ? artistKey(cur.entry.artist) : undefined,
      2
    );
    const nextStyles = bumpPenaltyMap(prefsRef.current.stylePenalties, cur?.entry.style, 2);
    prefsRef.current = {
      ...prefsRef.current,
      hiddenIds: nextHidden,
      artistPenalties: nextArtists,
      stylePenalties: nextStyles,
    };
    controllerRef.current?.updatePersonalizationPenalties(nextArtists, nextStyles);
    savePreferences(prefsRef.current);
    setHiddenVersion((v) => v + 1);
    hidePlacard();
    showToast('Hidden from gallery');
  }, [hidePlacard, showToast]);

  const cycleFrameMode = useCallback(
    (direction: 'next' | 'previous' = 'next') => {
      const controller = controllerRef.current;
      if (!controller || !prefsRef.current) return;
      const next =
        direction === 'next'
          ? nextFrameMode(controller.getFrameMode())
          : previousFrameMode(controller.getFrameMode());
      controller.setFrameMode(next);
      setFrameModeState(next);
      setLookCloser(false);
      prefsRef.current = { ...prefsRef.current, frameMode: next };
      savePreferences(prefsRef.current);
      const index = FRAME_MODES.indexOf(next) + 1;
      const displayed = controller.getDisplayed();
      if (next === 'fill-screen' && displayed && displayed.layout.kind !== 'fill-screen') {
        showToast(`Frame: 16:9 Fill · portrait kept uncropped (${index}/${FRAME_MODES.length})`);
      } else {
        showToast(`Frame: ${FRAME_MODE_LABELS[next]} (${index}/${FRAME_MODES.length})`);
      }
    },
    [showToast]
  );

  const toggleAutoCaptionPref = useCallback(() => {
    if (!prefsRef.current) return;
    const next = !autoCaptionRef.current;
    autoCaptionRef.current = next;
    setAutoCaptionState(next);
    prefsRef.current = { ...prefsRef.current, autoCaption: next };
    savePreferences(prefsRef.current);
    showToast(next ? 'Auto Title: On' : 'Auto Title: Off (press Down anytime)');
  }, [showToast]);

  const togglePanelLayoutPref = useCallback(() => {
    if (!prefsRef.current) return;
    const next = togglePanelLayout(prefsRef.current.panelLayout);
    setPanelLayoutState(next);
    prefsRef.current = { ...prefsRef.current, panelLayout: next };
    savePreferences(prefsRef.current);
    showToast(`Panel: ${PANEL_LAYOUT_LABELS[next]}`);
  }, [showToast]);

  const applyGalleryFilters = useCallback(
    (next: GalleryFilters, toastPrefix?: string) => {
      const controller = controllerRef.current;
      if (!controller || !prefsRef.current) return;
      const count = controller.setGalleryFilters(next);
      setGalleryFiltersState(next);
      setMatchingCount(count);
      prefsRef.current = { ...prefsRef.current, galleryFilters: next };
      savePreferences(prefsRef.current);
      if (toastPrefix) {
        showToast(`${toastPrefix} (${count.toLocaleString()})`);
      }
    },
    [showToast]
  );

  const selectExhibition = useCallback(
    (id: Exclude<ExhibitionId, 'all'>) => {
      if (id === 'favorites' && (prefsRef.current?.favoriteIds.length ?? 0) === 0) {
        showToast('Save favorites with ♥ first');
        return;
      }
      const nextExhibition: ExhibitionId = galleryFilters.exhibition === id ? 'all' : id;
      const next: GalleryFilters = { ...galleryFilters, exhibition: nextExhibition, artist: undefined };
      applyGalleryFilters(next, EXHIBITION_LABELS[nextExhibition]);
      hidePlacard();
    },
    [applyGalleryFilters, galleryFilters, hidePlacard, showToast]
  );

  const startAuthoredShow = useCallback(
    (id: AuthoredExhibitionId) => {
      const controller = controllerRef.current;
      const show = authoredExhibitions.find((s) => s.id === id);
      if (!controller || !show) return;
      if (controller.startAuthoredExhibition(show)) {
        hidePlacard();
        showToast(`${show.title} · ${show.durationLabel}`);
      }
    },
    [authoredExhibitions, hidePlacard, showToast]
  );

  const startEveningGalleryPreset = useCallback(() => {
    const controller = controllerRef.current;
    if (!controller || !prefsRef.current) return;
    const nextFilters: GalleryFilters = {
      ...galleryFilters,
      exhibition: 'evening-nocturnes',
      mood: 'all',
      artist: undefined,
      pace: '5m',
    };
    const count = controller.setGalleryFilters(nextFilters);
    controller.setSessionDurationMs(SESSION_DURATION_MS['1h']);
    setGalleryFiltersState(nextFilters);
    setMatchingCount(count);
    setSessionDurationState('1h');
    autoCaptionRef.current = false;
    setAutoCaptionState(false);
    prefsRef.current = {
      ...prefsRef.current,
      galleryFilters: nextFilters,
      sessionDuration: '1h',
      autoCaption: false,
    };
    savePreferences(prefsRef.current);
    hidePlacard();
    showToast('Evening Gallery · Dark OLED · 60m stop timer');
  }, [galleryFilters, hidePlacard, showToast]);

  const jumpToRecentArtwork = useCallback(
    (entry: CatalogueEntry) => {
      if (controllerRef.current?.jumpToEntry(entry, 'Recently Viewed')) {
        hidePlacard();
        showToast(`Reopened "${entry.title}"`);
      }
    },
    [hidePlacard, showToast]
  );

  const handleMoreByArtist = useCallback(() => {
    const cur = controllerRef.current?.getDisplayed();
    if (!cur) return;
    if (galleryFilters.artist) {
      applyGalleryFilters({ ...galleryFilters, artist: undefined }, 'All Galleries');
      hidePlacard();
      return;
    }
    const name = artistKey(cur.entry.artist);
    if (!name) return;
    applyGalleryFilters(
      { ...galleryFilters, exhibition: 'all', artist: name },
      `Works by ${name}`
    );
    hidePlacard();
  }, [applyGalleryFilters, galleryFilters, hidePlacard]);

  const cycleMuseumFilter = useCallback(() => {
    const nextMuseum = cycleValue(MUSEUM_FILTERS, galleryFilters.museum);
    applyGalleryFilters(
      { ...galleryFilters, museum: nextMuseum },
      `Museum: ${MUSEUM_FILTER_LABELS[nextMuseum]}`
    );
  }, [applyGalleryFilters, galleryFilters]);

  const cycleSubjectFilter = useCallback(() => {
    const nextSubject = cycleValue(SUBJECT_FILTERS, galleryFilters.subject);
    applyGalleryFilters(
      { ...galleryFilters, subject: nextSubject },
      `Subject: ${SUBJECT_FILTER_LABELS[nextSubject]}`
    );
  }, [applyGalleryFilters, galleryFilters]);

  const cycleOrientationFilter = useCallback(() => {
    const nextOrientation = cycleValue(ORIENTATION_FILTERS, galleryFilters.orientation);
    applyGalleryFilters(
      { ...galleryFilters, orientation: nextOrientation },
      `Fit: ${ORIENTATION_FILTER_LABELS[nextOrientation]}`
    );
  }, [applyGalleryFilters, galleryFilters]);

  const cycleMoodFilter = useCallback(() => {
    const nextMood = cycleValue(MOOD_FILTERS, galleryFilters.mood);
    applyGalleryFilters(
      { ...galleryFilters, mood: nextMood },
      `Mood: ${MOOD_FILTER_LABELS[nextMood]}`
    );
  }, [applyGalleryFilters, galleryFilters]);

  const cyclePaceFilter = useCallback(() => {
    const nextPace = cycleValue(SLIDE_PACES, galleryFilters.pace);
    applyGalleryFilters(
      { ...galleryFilters, pace: nextPace },
      `Pace: ${SLIDE_PACE_LABELS[nextPace]}`
    );
  }, [applyGalleryFilters, galleryFilters]);

  const resetAllFilters = useCallback(() => {
    applyGalleryFilters({ ...DEFAULT_GALLERY_FILTERS }, 'Filters reset');
  }, [applyGalleryFilters]);

  const cycleSessionDurationPref = useCallback(() => {
    if (!prefsRef.current) return;
    const next = cycleValue(SESSION_DURATIONS, sessionDuration);
    setSessionDurationState(next);
    controllerRef.current?.setSessionDurationMs(SESSION_DURATION_MS[next]);
    prefsRef.current = { ...prefsRef.current, sessionDuration: next };
    savePreferences(prefsRef.current);
    showToast(`Stop Timer: ${SESSION_DURATION_LABELS[next]}`);
  }, [sessionDuration, showToast]);

  const cycleGalleryHoursPref = useCallback(() => {
    if (!prefsRef.current) return;
    const next = cycleValue(GALLERY_HOURS_MODES, galleryHours);
    // Keep session open while user is actively choosing a schedule; takes effect at next window boundary.
    const status = evaluateGalleryHours(next, new Date().getHours());
    if (!status.isOpen) {
      manualHoursOverrideRef.current = true;
    }
    setGalleryHoursState(next);
    prefsRef.current = { ...prefsRef.current, galleryHours: next };
    savePreferences(prefsRef.current);
    showToast(`Gallery Hours: ${GALLERY_HOURS_LABELS[next]}`);
  }, [galleryHours, showToast]);

  const toggleOrRecheckHdrWarning = useCallback(() => {
    if (!prefsRef.current) return;
    if (suppressHdrWarning) {
      setSuppressHdrWarning(false);
      prefsRef.current = { ...prefsRef.current, suppressHdrWarning: false };
      savePreferences(prefsRef.current);
      flushPreferences();
      showToast('HDR warning re-enabled · checking display');
      void checkDisplayMode(true);
    } else {
      void checkDisplayMode(true);
    }
  }, [checkDisplayMode, showToast, suppressHdrWarning]);

  const handleStagePress = useCallback(() => {
    if (hdrWarningVisibleRef.current) return;
    const controller = controllerRef.current;
    if (!controller) return;
    if (controller.getState() === 'idle') {
      if (!canStartPlayback(/* manualWake */ true)) return;
      controller.restartIfEnded();
      void checkDisplayMode(false);
      return;
    }
    if (placardModeRef.current === 'full' || placardModeRef.current === 'exhibitions') {
      hidePlacard();
    } else {
      showPlacard('full');
    }
  }, [canStartPlayback, checkDisplayMode, hidePlacard, showPlacard]);

  // Single handler for long-press Select (no duplicate `longSelect` branch in useTVEventHandler!).
  const handleStageLongPress = useCallback(() => {
    if (hdrWarningVisibleRef.current) return;
    if (controllerRef.current?.getState() === 'idle') return;
    toggleFavoriteCurrent();
  }, [toggleFavoriteCurrent]);

  const lastKeyNavRef = useRef<{ type: string; at: number }>({ type: '', at: 0 });
  const shouldHandleKey = useCallback((type: string, action: string, minGapMs = 120): boolean => {
    const isDown = action === '0' || action === 'down' || action === 'undefined';
    if (!isDown) return false;
    const now = Date.now();
    if (lastKeyNavRef.current.type === type && now - lastKeyNavRef.current.at < minGapMs) {
      return false;
    }
    lastKeyNavRef.current = { type, at: now };
    return true;
  }, []);

  useTVEventHandler((event) => {
    if (hdrWarningVisibleRef.current) return;
    const action = String(event.eventKeyAction);
    const controller = controllerRef.current;
    if (!controller) return;

    if (controller.getState() === 'idle') {
      if (action !== '1' && action !== 'up') return;
      if (
        event.eventType === 'select' ||
        event.eventType === 'playPause' ||
        event.eventType === 'right' ||
        event.eventType === 'left' ||
        event.eventType === 'up' ||
        event.eventType === 'down'
      ) {
        if (!canStartPlayback(/* manualWake */ true)) return;
        controller.restartIfEnded();
        void checkDisplayMode(false);
      }
      return;
    }

    if (placardModeRef.current === 'full' || placardModeRef.current === 'exhibitions') {
      resetPlacardIdleTimer();
      return;
    }

    if (event.eventType === 'right' || event.eventType === 'swipeRight') {
      if (shouldHandleKey('right', action, 110)) {
        recordQuickSkipIfNeeded();
        controller.next(/* manual */ true);
      }
    } else if (event.eventType === 'left' || event.eventType === 'swipeLeft') {
      if (shouldHandleKey('left', action, 110)) {
        const moved = controller.previous();
        if (!moved) showToast('Start of session');
      }
    } else if (event.eventType === 'down' || event.eventType === 'swipeDown') {
      if (shouldHandleKey('down', action, 150)) {
        showPlacard('full');
      }
    } else if (event.eventType === 'longDown') {
      if (action === '1' || action === 'up') hideCurrentArtwork();
    } else if (event.eventType === 'up' || event.eventType === 'swipeUp') {
      if (shouldHandleKey('up', action, 140)) {
        cycleFrameMode('next');
      }
    } else if (event.eventType === 'longUp') {
      if (action === '1' || action === 'up') cycleFrameMode('previous');
    } else if (event.eventType === 'playPause') {
      if (shouldHandleKey('playPause', action, 180)) {
        toggleHoldCurrent();
      }
    } else if (event.eventType === 'longPlayPause') {
      if (action === '1' || action === 'up') toggleLookCloser();
    }
  });

  const activeEntry = slots.incoming && controllerRef.current?.getState() === 'crossfading'
    ? slots.incoming
    : slots.current;
  const isCurrentFavorite = activeEntry ? favoriteIds.includes(activeEntry.entry.id) : false;
  const favoritePreviewEntry = useMemo(() => {
    const hiddenSet = new Set(prefsRef.current?.hiddenIds ?? []);
    for (let i = favoriteIds.length - 1; i >= 0; i -= 1) {
      const id = favoriteIds[i];
      if (hiddenSet.has(id)) continue;
      const found = CATALOGUE_BY_ID.get(id);
      if (found) return found;
    }
    return null;
  }, [favoriteIds]);
  const activeArtistCount = activeEntry
    ? (controllerRef.current?.countByArtist(artistKey(activeEntry.entry.artist)) ?? 0)
    : 0;
  const renderedSlots = [slots.current, slots.incoming].filter((s): s is NonNullable<typeof s> => s !== null);
  const statusMessage = toast ?? (loadingSlow ? 'Loading artwork…' : null);

  const isOverlayOpen = hdrWarningVisible || placardMode === 'full' || placardMode === 'exhibitions';
  const isSwitchingMode = displayMode?.displayState === 'switching';
  const effectiveOledDimmer = computeArtworkOledDimmer(
    activeEntry?.entry ?? null,
    timeProfile,
    displayMode?.displayState ?? 'sdr',
    hdrWarningVisible
  );

  useEffect(() => {
    if (!activeEntry || ended) return;
    telemetryRef.current.dimmerSum += effectiveOledDimmer;
    telemetryRef.current.dimmerCount += 1;
  }, [activeEntry?.requestId, effectiveOledDimmer, ended]);

  return (
    <ObserveErrorBoundary fallback={() => <View style={styles.screen} />}>
      <View style={styles.screen}>
        <Pressable
          style={StyleSheet.absoluteFill}
          focusable={!isOverlayOpen}
          hasTVPreferredFocus={!isOverlayOpen}
          tvParallaxProperties={{ enabled: false }}
          onPress={handleStagePress}
          onLongPress={handleStageLongPress}
          accessible={!isOverlayOpen}
          accessibilityLabel={
            activeEntry
              ? `${activeEntry.entry.title} by ${activeEntry.entry.artist || 'unknown artist'}. Press Select or Down for options.`
              : 'Art Slideshow'
          }
        >
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              {
                opacity: isSwitchingMode ? 0 : 1,
                transform: [{ translateX: orbitX }, { translateY: orbitY }],
              },
            ]}
          >
            {renderedSlots.map((slot) => {
              const isIncoming = slots.incoming?.requestId === slot.requestId;
              return (
                <Animated.View
                  key={slot.requestId}
                  style={[
                    StyleSheet.absoluteFill,
                    {
                      opacity: getOpacity(slot.requestId),
                      zIndex: isIncoming ? 2 : 1,
                    },
                  ]}
                >
                  <FramedArtwork
                    shown={slot}
                    eveningScrimOpacity={timeProfile.eveningScrimOpacity}
                    oledDimmerOpacity={effectiveOledDimmer}
                    lookCloser={lookCloser && !isIncoming}
                    reducedEffects={thermalState === 'serious' || thermalState === 'critical'}
                    onDisplay={(reqId) => controllerRef.current?.onDisplay(reqId)}
                    onError={(reqId, message) => controllerRef.current?.onError(reqId, message)}
                  />
                </Animated.View>
              );
            })}
          </Animated.View>
        </Pressable>

        {activeEntry && !ended && !hdrWarningVisible && (
          <MuseumPlacard
            entry={activeEntry.entry}
            companion={activeEntry.companion}
            roomTitle={activeEntry.roomTitle}
            frameLabel={FRAME_MODE_LABELS[frameMode]}
            collectionLabel={activeAuthoredShowTitle ?? summarizeGalleryFilters(galleryFilters)}
            panelLayout={panelLayout}
            autoCaption={autoCaption}
            mode={placardMode}
            showCuratorNote={showCuratorNote}
            isFavorite={isCurrentFavorite}
            isHeld={held}
            lookCloser={lookCloser}
            artistWorkCount={activeArtistCount}
            jitterX={placardJitter.x}
            jitterY={placardJitter.y}
            orbitX={orbitX}
            orbitY={orbitY}
            toastMessage={toast}
            galleryFilters={galleryFilters}
            authoredExhibitions={authoredExhibitions}
            activeAuthoredShowTitle={activeAuthoredShowTitle}
            recentEntries={recentEntries}
            favoritePreviewEntry={favoritePreviewEntry}
            sessionDuration={sessionDuration}
            galleryHours={galleryHours}
            displayMode={displayMode}
            suppressHdrWarning={suppressHdrWarning}
            matchingCount={matchingCount}
            totalPaintingsCount={TOTAL_COLOR_PAINTINGS}
            favoriteCount={favoriteIds.length}
            onDismiss={dismissModal}
            onToggleCuratorNote={() => setShowCuratorNote((prev) => !prev)}
            onCycleFrame={() => {
              resetPlacardIdleTimer();
              cycleFrameMode('next');
            }}
            onOpenExhibitions={() => {
              showPlacard('exhibitions');
            }}
            onSelectExhibition={(id) => {
              selectExhibition(id);
            }}
            onStartAuthoredExhibition={(id) => {
              startAuthoredShow(id);
            }}
            onStartEveningGallery={() => {
              startEveningGalleryPreset();
            }}
            onJumpToRecent={(entry) => {
              jumpToRecentArtwork(entry);
            }}
            onCycleMuseum={() => {
              resetPlacardIdleTimer();
              cycleMuseumFilter();
            }}
            onCycleSubject={() => {
              resetPlacardIdleTimer();
              cycleSubjectFilter();
            }}
            onCycleOrientation={() => {
              resetPlacardIdleTimer();
              cycleOrientationFilter();
            }}
            onCycleMood={() => {
              resetPlacardIdleTimer();
              cycleMoodFilter();
            }}
            onCyclePace={() => {
              resetPlacardIdleTimer();
              cyclePaceFilter();
            }}
            onResetFilters={() => {
              resetPlacardIdleTimer();
              resetAllFilters();
            }}
            onCycleSessionDuration={() => {
              resetPlacardIdleTimer();
              cycleSessionDurationPref();
            }}
            onCycleGalleryHours={() => {
              resetPlacardIdleTimer();
              cycleGalleryHoursPref();
            }}
            onToggleHdrWarning={() => {
              resetPlacardIdleTimer();
              toggleOrRecheckHdrWarning();
            }}
            onToggleAutoCaption={() => {
              resetPlacardIdleTimer();
              toggleAutoCaptionPref();
            }}
            onTogglePanelLayout={() => {
              resetPlacardIdleTimer();
              togglePanelLayoutPref();
            }}
            onToggleFavorite={() => {
              resetPlacardIdleTimer();
              toggleFavoriteCurrent();
            }}
            onToggleHold={() => {
              resetPlacardIdleTimer();
              toggleHoldCurrent();
            }}
            onToggleLookCloser={() => {
              toggleLookCloser();
            }}
            onMoreByArtist={() => {
              handleMoreByArtist();
            }}
            onHideArtwork={() => {
              hideCurrentArtwork();
            }}
            onInteraction={resetPlacardIdleTimer}
          />
        )}

        <HdrWarningModal
          visible={hdrWarningVisible}
          displayMode={displayMode}
          checking={checkingDisplay}
          statusNote={hdrStatusNote}
          confirming={hdrConfirming}
          onSetConfirming={setHdrConfirming}
          onRecheck={() => {
            void checkDisplayMode(true);
          }}
          onConfirmDisable={confirmDisableHdrWarning}
          onIdleTimeout={() => {
            Observe.logEvent('display.hdr_warning_idle_blanked', { severity: 'info' });
            controllerRef.current?.end();
          }}
        />

        {!isOverlayOpen && <StatusPill message={statusMessage} />}
      </View>
    </ObserveErrorBoundary>
  );
}

export default function App() {
  return (
    <ObserveRoot>
      <ArtSlideshowApp />
    </ObserveRoot>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#000',
  },
});
