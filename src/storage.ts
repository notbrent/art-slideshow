import { File, Paths } from 'expo-file-system';

import {
  bumpPenaltyMap,
  DEFAULT_PANEL_LAYOUT,
  emptyPreferences,
  PANEL_LAYOUT_LABELS,
  recordRecentId,
  recordSeenId,
  sanitizePreferences,
  toggleIdInList,
  togglePanelLayout,
  type GalleryPreferences,
  type PanelLayout,
} from './preferences';

export {
  bumpPenaltyMap,
  DEFAULT_PANEL_LAYOUT,
  emptyPreferences,
  PANEL_LAYOUT_LABELS,
  recordRecentId,
  recordSeenId,
  sanitizePreferences,
  toggleIdInList,
  togglePanelLayout,
  type GalleryPreferences,
  type PanelLayout,
};

const STATE_FILENAME = 'art-slideshow-state-v1.json';

/**
 * Persists lightweight gallery state in tvOS's writable `Paths.cache` directory.
 * Always fails safely so a storage purge or unavailable filesystem never interrupts playback.
 */
export function loadPreferences(): GalleryPreferences {
  try {
    const file = new File(Paths.cache, STATE_FILENAME);
    if (!file.exists) return emptyPreferences();
    return sanitizePreferences(JSON.parse(file.textSync()));
  } catch {
    return emptyPreferences();
  }
}

let pendingPrefs: GalleryPreferences | null = null;
let saveTimer: ReturnType<typeof setTimeout> | undefined;

function writePreferencesNow(prefs: GalleryPreferences): void {
  try {
    const file = new File(Paths.cache, STATE_FILENAME);
    file.write(JSON.stringify(prefs));
  } catch {
    // Cache writes are best-effort on tvOS.
  }
}

/**
 * Debounced cache persistence so menu button clicks never stall the JS thread
 * with synchronous JSON serialization + filesystem I/O.
 */
export function savePreferences(prefs: GalleryPreferences): void {
  pendingPrefs = prefs;
  if (saveTimer !== undefined) {
    clearTimeout(saveTimer);
  }
  saveTimer = setTimeout(() => {
    saveTimer = undefined;
    if (pendingPrefs) {
      const toWrite = pendingPrefs;
      pendingPrefs = null;
      writePreferencesNow(toWrite);
    }
  }, 250);
}

/** Immediately flushes any pending debounced preference write (e.g. on app backgrounding). */
export function flushPreferences(): void {
  if (saveTimer !== undefined) {
    clearTimeout(saveTimer);
    saveTimer = undefined;
  }
  if (pendingPrefs) {
    const toWrite = pendingPrefs;
    pendingPrefs = null;
    writePreferencesNow(toWrite);
  }
}
