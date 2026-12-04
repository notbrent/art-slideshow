import { Image } from 'expo-image';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Observe, ObserveErrorBoundary, ObserveRoot, useObserve } from 'expo-observe';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  BackHandler,
  Easing,
  PixelRatio,
  Pressable,
  StyleSheet,
  useTVEventHandler,
  useWindowDimensions,
  View,
} from 'react-native';

import catalogueJson from './assets/catalogue.json';
import { getTimeOfDayProfile } from './src/ambiance';
import { filterCatalogue, type CatalogueEntry } from './src/catalogue';
import {
  COLLECTION_FILTER_LABELS,
  COLLECTION_FILTERS,
  DEFAULT_COLLECTION_FILTER,
  nextCollectionFilter,
  type CollectionFilter,
} from './src/curation';
import {
  FRAME_MODES,
  FRAME_MODE_LABELS,
  nextFrameMode,
  previousFrameMode,
  type FrameMode,
} from './src/frame';
import { FramedArtwork } from './src/FramedArtwork';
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
  loadPreferences,
  PANEL_LAYOUT_LABELS,
  recordSeenId,
  savePreferences,
  toggleIdInList,
  togglePanelLayout,
  type GalleryPreferences,
  type PanelLayout,
} from './src/storage';

const catalogue = filterCatalogue(catalogueJson as CatalogueEntry[]);

/** How long each artwork is visible. Set EXPO_PUBLIC_INTERVAL_SECONDS at build time to test with a shorter one. */
const INTERVAL_MS = parseIntervalMs(process.env.EXPO_PUBLIC_INTERVAL_SECONDS, 300);
const SESSION_MS = 4 * 60 * 60 * 1000;
const FADE_MS = 1500;
const CROSSFADE_MS = 2800;
const MANUAL_CROSSFADE_MS = 420;
/** Max time the current work waits for a staged successor before fading to black (OLED safety). */
const CROSSFADE_LOAD_GRACE_MS = 10 * 1000;
/** An image that is not on screen this long after it was requested counts as a failure. */
const LOAD_TIMEOUT_MS = 60 * 1000;
/** Shorter timeout for user-initiated Right/Left presses so a stalled network fails over quickly. */
const MANUAL_LOAD_TIMEOUT_MS = 12 * 1000;
const LOADING_NOTICE_DELAY_MS = 350;
const RETRY_DELAY_MS = 5 * 1000;
const MAX_FAILURES = 5;
/** Hard OLED safety cap for Play/Pause hold before auto-resuming rotation. */
const MAX_HOLD_MS = 30 * 60 * 1000;
const CAPTION_DURATION_MS = 6 * 1000;
const PLACARD_DURATION_MS = 15 * 1000;
const TOAST_DURATION_MS = 3000;
const KEEP_AWAKE_TAG = 'session';
/** Cap SDWebImage caches so multi-megabyte print JPEGs do not grow without bound on tvOS while keeping recent history & frame switches instant. */
const MAX_DISK_CACHE_BYTES = 100 * 1024 * 1024;
const MAX_MEMORY_CACHE_COUNT = 6;

Image.configureCache({
  maxDiskSize: MAX_DISK_CACHE_BYTES,
  maxMemoryCount: MAX_MEMORY_CACHE_COUNT,
});

/**
 * Apple TV OLED gallery display.
 *
 * Shows curated thematic rooms of high-resolution CC0 museum art with smooth crossfades,
 * 8 architectural museum framing modes, collection filters, and brief auto-fading artwork captions
 * (zero standing UI). Remote controls:
 * - Right / Left (or swipe): next / previous work (unlimited rapid browsing)
 * - Down / Select: open/toggle full museum placard with Frame, Collection, Favorite, Hold, Hide pills
 * - Up / Long-press Up: cycle forward / backward through 8 museum frame styles (or close placard)
 * - Play/Pause: hold current artwork (auto-resumes after 30 min for OLED safety)
 * - Long-press Select: favorite current work
 * - Long-press Down: hide current work
 */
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

  const timeProfile = getTimeOfDayProfile(new Date().getHours());
  const initialMode: FrameMode = prefsRef.current.frameMode ?? timeProfile.defaultFrameMode;
  const initialCollectionFilter: CollectionFilter =
    prefsRef.current.collectionFilter ?? DEFAULT_COLLECTION_FILTER;
  const initialPanelLayout: PanelLayout = prefsRef.current.panelLayout;
  const initialAutoCaption: boolean = prefsRef.current.autoCaption;

  const [slots, setSlots] = useState<DisplaySlots>({ current: null, incoming: null });
  const slotsRef = useRef<DisplaySlots>(slots);
  slotsRef.current = slots;

  const [ended, setEnded] = useState(false);
  const [held, setHeld] = useState(false);
  const [frameMode, setFrameModeState] = useState<FrameMode>(initialMode);
  const [collectionFilter, setCollectionFilterState] = useState<CollectionFilter>(initialCollectionFilter);
  const [panelLayout, setPanelLayoutState] = useState<PanelLayout>(initialPanelLayout);
  const [autoCaption, setAutoCaptionState] = useState<boolean>(initialAutoCaption);
  const autoCaptionRef = useRef<boolean>(initialAutoCaption);
  autoCaptionRef.current = autoCaption;
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => prefsRef.current!.favoriteIds);
  const [placardMode, setPlacardMode] = useState<PlacardMode>('hidden');
  const placardModeRef = useRef<PlacardMode>('hidden');
  placardModeRef.current = placardMode;
  const [placardJitterX, setPlacardJitterX] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [loadingSlow, setLoadingSlow] = useState(false);

  const placardTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const orbitX = useRef(new Animated.Value(0)).current;
  const orbitY = useRef(new Animated.Value(0)).current;
  const orbitStepRef = useRef(0);

  // Samsung OLED-style continuous pixel shift: imperceptibly glides the entire framed stage
  // along a 25-point clockwise 5×5 orbit (±6pt / ±12px at 4K) every 60s while Held (90s during
  // normal playback) so static frame edges and painting details never hammer identical subpixels.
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
      collection_filter: collectionFilter,
      panel_layout: panelLayout,
    });
  }, [frameMode, collectionFilter, panelLayout]);

  // Per-requestId Animated.Value map so promoting `incoming` -> `current` keeps the exact
  // native Image view mounted at opacity 1 with zero blink or re-decode.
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

  const hidePlacard = useCallback(() => {
    clearTimeout(placardTimer.current);
    placardModeRef.current = 'hidden';
    setPlacardMode('hidden');
  }, []);

  const showPlacard = useCallback((mode: 'caption' | 'full') => {
    clearTimeout(placardTimer.current);
    // Keep the interactive full placard strictly centered (zero horizontal shift);
    // only vary subtle horizontal offset on the brief auto-caption for OLED wear safety.
    setPlacardJitterX(mode === 'caption' ? Math.round((Math.random() * 2 - 1) * 28) : 0);
    placardModeRef.current = mode;
    setPlacardMode(mode);
    const duration = mode === 'full' ? PLACARD_DURATION_MS : CAPTION_DURATION_MS;
    placardTimer.current = setTimeout(() => {
      placardModeRef.current = 'hidden';
      setPlacardMode('hidden');
    }, duration);
  }, []);

  const controllerRef = useRef<SessionController | null>(null);

  if (controllerRef.current === null) {
    const prefs = prefsRef.current!;
    controllerRef.current = new SessionController(
      catalogue,
      {
        intervalMs: INTERVAL_MS,
        sessionMs: SESSION_MS,
        fadeMs: FADE_MS,
        crossfadeMs: CROSSFADE_MS,
        manualCrossfadeMs: MANUAL_CROSSFADE_MS,
        crossfadeLoadGraceMs: CROSSFADE_LOAD_GRACE_MS,
        loadTimeoutMs: LOAD_TIMEOUT_MS,
        manualLoadTimeoutMs: MANUAL_LOAD_TIMEOUT_MS,
        loadingNoticeDelayMs: LOADING_NOTICE_DELAY_MS,
        retryDelayMs: RETRY_DELAY_MS,
        maxFailures: MAX_FAILURES,
        maxHoldMs: MAX_HOLD_MS,
      },
      {
        onSlotsChange: (nextSlots) => {
          // Prune stale opacity entries no longer mounted.
          const activeIds = new Set<number>();
          if (nextSlots.current) activeIds.add(nextSlots.current.requestId);
          if (nextSlots.incoming) activeIds.add(nextSlots.incoming.requestId);
          for (const key of opacitiesRef.current.keys()) {
            if (!activeIds.has(key)) opacitiesRef.current.delete(key);
          }
          slotsRef.current = nextSlots;
          setSlots(nextSlots);
        },
        onEndedChange: (nextEnded) => {
          setEnded(nextEnded);
          if (nextEnded) hidePlacard();
        },
        onHoldChange: setHeld,
        onLoadingSlowChange: setLoadingSlow,
        onLoadFailure: ({ entry, reason, message, failures, manual }) => {
          Observe.logEvent('artwork.load_failed', {
            severity: 'warn',
            attributes: {
              artwork_id: entry.id,
              reason,
              failures,
              manual,
              ...(message ? { error_message: message } : {}),
            },
          });
        },
        onOfflineFallback: (entry) => {
          showToast('Offline — showing saved gallery');
          Observe.logEvent('artwork.offline_fallback', {
            severity: 'warn',
            attributes: { artwork_id: entry.id },
          });
        },
        onArtworkDisplayed: (entry) => {
          if (!markedInteractiveRef.current) {
            markedInteractiveRef.current = true;
            markInteractiveRef.current();
          }
          if (prefsRef.current) {
            prefsRef.current = {
              ...prefsRef.current,
              seenIds: recordSeenId(prefsRef.current.seenIds, entry.id),
            };
            savePreferences(prefsRef.current);
          }
          // Show a brief museum caption when each piece appears (if Auto Title is enabled),
          // or keep the full placard refreshed if already open.
          if (placardModeRef.current === 'full') {
            showPlacard('full');
          } else if (autoCaptionRef.current) {
            showPlacard('caption');
          }
        },
        setKeepAwake: (active) => {
          if (active) {
            void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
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
            onComplete(true);
            return;
          }
          const incOp = getOpacity(inc.requestId);
          incOp.stopAnimation();
          incOp.setValue(0);

          const animations: Animated.CompositeAnimation[] = [
            Animated.timing(incOp, { toValue: 1, duration: durationMs, useNativeDriver: true }),
          ];
          if (cur) {
            const curOp = getOpacity(cur.requestId);
            curOp.stopAnimation();
            animations.push(Animated.timing(curOp, { toValue: 0, duration: durationMs, useNativeDriver: true }));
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
          Animated.timing(op, { toValue: 0, duration: FADE_MS, useNativeDriver: true }).start(({ finished }) =>
            onComplete(finished)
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
        starterEntries: STARTER_ENTRIES,
        favoriteIds: new Set(prefs.favoriteIds),
        hiddenIds: new Set(prefs.hiddenIds),
        seenIds: new Set(prefs.seenIds),
        initialFrameMode: initialMode,
        initialCollectionFilter,
      }
    );
  }

  useEffect(() => {
    const controller = controllerRef.current!;
    let started = false;
    if (AppState.currentState === 'active') {
      started = true;
      controller.start();
    }
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && !started) {
        started = true;
        controller.start();
      } else {
        controller.onAppStateChange(nextState);
      }
    });
    return () => {
      subscription.remove();
      clearTimeout(placardTimer.current);
      clearTimeout(toastTimer.current);
      controller.dispose();
    };
  }, []);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (placardModeRef.current === 'full') {
        hidePlacard();
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [hidePlacard]);

  const toggleHoldCurrent = useCallback(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    const nowHeld = controller.toggleHold();
    showToast(nowHeld ? '❚❚ Held (resumes in 30m)' : '▸ Resumed');
  }, [showToast]);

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
    const hiddenId = controllerRef.current?.hideCurrent();
    if (!hiddenId || !prefsRef.current) return;
    const nextHidden = Array.from(new Set([...prefsRef.current.hiddenIds, hiddenId]));
    prefsRef.current = { ...prefsRef.current, hiddenIds: nextHidden };
    savePreferences(prefsRef.current);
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
      prefsRef.current = { ...prefsRef.current, frameMode: next };
      savePreferences(prefsRef.current);
      const index = FRAME_MODES.indexOf(next) + 1;
      showToast(`Frame: ${FRAME_MODE_LABELS[next]} (${index}/${FRAME_MODES.length})`);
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

  const cycleCollectionFilter = useCallback(() => {
    const controller = controllerRef.current;
    if (!controller || !prefsRef.current) return;
    const next = nextCollectionFilter(controller.getCollectionFilter());
    const count = controller.setCollectionFilter(next);
    setCollectionFilterState(next);
    prefsRef.current = { ...prefsRef.current, collectionFilter: next };
    savePreferences(prefsRef.current);
    const index = COLLECTION_FILTERS.indexOf(next) + 1;
    showToast(
      `Collection: ${COLLECTION_FILTER_LABELS[next]} (${count.toLocaleString()} works · ${index}/${COLLECTION_FILTERS.length})`
    );
  }, [showToast]);

  const openFullPlacard = useCallback(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    if (controller.getState() === 'idle') {
      controller.restartIfEnded();
      return;
    }
    if (controller.getDisplayed()) {
      showPlacard('full');
    }
  }, [showPlacard]);

  const refreshFullPlacard = useCallback(() => {
    if (placardModeRef.current !== 'full') return;
    clearTimeout(placardTimer.current);
    placardTimer.current = setTimeout(() => {
      placardModeRef.current = 'hidden';
      setPlacardMode('hidden');
    }, PLACARD_DURATION_MS);
  }, []);

  useTVEventHandler((event) => {
    // Ignore key-down events (0) so discrete actions do not fire twice.
    if (String(event.eventKeyAction) === '0') return;
    const controller = controllerRef.current;
    if (!controller) return;

    // When the full Liquid Glass panel modal is open, let Left/Right/Up/Down move native tvOS focus
    // freely across both rows (Bottom Deck) or the vertical list (Wall Sidebar); Back closes natively.
    if (placardModeRef.current === 'full') {
      switch (event.eventType) {
        case 'menu':
          hidePlacard();
          break;
        case 'playPause':
          toggleHoldCurrent();
          refreshFullPlacard();
          break;
      }
      return;
    }

    switch (event.eventType) {
      case 'right':
      case 'swipeRight':
        controller.next();
        break;
      case 'left':
      case 'swipeLeft':
        if (!controller.previous()) {
          showToast('Beginning of session');
        }
        break;
      case 'playPause':
        toggleHoldCurrent();
        break;
      case 'up':
      case 'swipeUp':
        cycleFrameMode('next');
        break;
      case 'longUp':
        cycleFrameMode('previous');
        break;
      case 'down':
      case 'swipeDown':
      case 'select':
        openFullPlacard();
        break;
      case 'longSelect':
        toggleFavoriteCurrent();
        break;
      case 'longDown':
        hideCurrentArtwork();
        break;
    }
  });

  const activeEntry = controllerRef.current?.getDisplayed() ?? slots.current;
  const renderedSlots = [slots.current, slots.incoming].filter((s): s is NonNullable<typeof s> => s !== null);
  const statusMessage = toast ?? (loadingSlow ? 'Loading artwork…' : null);

  return (
    <ObserveErrorBoundary fallback={() => <View style={styles.screen} />}>
      <Pressable
        style={styles.screen}
        hasTVPreferredFocus={placardMode !== 'full'}
        focusable={placardMode !== 'full'}
        tvParallaxProperties={{ enabled: false }}
      >
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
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
                  onDisplay={(reqId) => controllerRef.current?.onDisplay(reqId)}
                  onError={(reqId, message) => controllerRef.current?.onError(reqId, message)}
                />
              </Animated.View>
            );
          })}
        </Animated.View>

        {activeEntry && !ended && (
          <MuseumPlacard
            entry={activeEntry.entry}
            roomTitle={activeEntry.roomTitle}
            frameLabel={FRAME_MODE_LABELS[frameMode]}
            collectionLabel={COLLECTION_FILTER_LABELS[collectionFilter]}
            panelLayout={panelLayout}
            autoCaption={autoCaption}
            mode={placardMode}
            isFavorite={favoriteIds.includes(activeEntry.entry.id)}
            isHeld={held}
            jitterX={placardJitterX}
            toastMessage={statusMessage}
            onDismiss={hidePlacard}
            onCycleFrame={() => {
              cycleFrameMode('next');
              refreshFullPlacard();
            }}
            onCycleCollection={() => {
              cycleCollectionFilter();
              refreshFullPlacard();
            }}
            onToggleAutoCaption={() => {
              toggleAutoCaptionPref();
              refreshFullPlacard();
            }}
            onTogglePanelLayout={() => {
              togglePanelLayoutPref();
              refreshFullPlacard();
            }}
            onToggleFavorite={() => {
              toggleFavoriteCurrent();
              refreshFullPlacard();
            }}
            onToggleHold={() => {
              toggleHoldCurrent();
              refreshFullPlacard();
            }}
            onHideArtwork={hideCurrentArtwork}
            onInteraction={refreshFullPlacard}
          />
        )}

        {placardMode !== 'full' && <StatusPill message={statusMessage} />}
      </Pressable>
    </ObserveErrorBoundary>
  );
}

export default ObserveRoot.wrap(ArtSlideshowApp);

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#000',
    overflow: 'hidden',
  },
});
