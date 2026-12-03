import { File, Paths } from 'expo-file-system';

import {
  emptyPreferences,
  recordSeenId,
  sanitizePreferences,
  toggleIdInList,
  type GalleryPreferences,
} from './preferences';

export { emptyPreferences, recordSeenId, sanitizePreferences, toggleIdInList, type GalleryPreferences };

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

export function savePreferences(prefs: GalleryPreferences): void {
  try {
    const file = new File(Paths.cache, STATE_FILENAME);
    file.write(JSON.stringify(prefs));
  } catch {
    // Cache writes are best-effort on tvOS.
  }
}
