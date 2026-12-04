import { COLLECTION_FILTERS, type CollectionFilter } from './curation';
import {
  FRAME_MODES,
  LEGACY_FRAME_MODE_MAP,
  RESIZE_MODES,
  type FrameMode,
  type ResizeMode,
} from './frame';

export type GalleryPreferences = {
  frameMode: FrameMode | null;
  resizeMode: ResizeMode | null;
  collectionFilter: CollectionFilter | null;
  favoriteIds: string[];
  hiddenIds: string[];
  seenIds: string[];
};

export const MAX_SEEN_IDS = 1200;

export function emptyPreferences(): GalleryPreferences {
  return {
    frameMode: null,
    resizeMode: null,
    collectionFilter: null,
    favoriteIds: [],
    hiddenIds: [],
    seenIds: [],
  };
}

export function sanitizePreferences(raw: unknown): GalleryPreferences {
  if (!raw || typeof raw !== 'object') return emptyPreferences();
  const obj = raw as Record<string, unknown>;
  let frameMode: FrameMode | null = null;
  if (typeof obj.frameMode === 'string') {
    if ((FRAME_MODES as readonly string[]).includes(obj.frameMode)) {
      frameMode = obj.frameMode as FrameMode;
    } else if (obj.frameMode in LEGACY_FRAME_MODE_MAP) {
      frameMode = LEGACY_FRAME_MODE_MAP[obj.frameMode];
    }
  }
  const resizeMode =
    typeof obj.resizeMode === 'string' &&
    (RESIZE_MODES as readonly string[]).includes(obj.resizeMode)
      ? (obj.resizeMode as ResizeMode)
      : null;
  const collectionFilter =
    typeof obj.collectionFilter === 'string' &&
    (COLLECTION_FILTERS as readonly string[]).includes(obj.collectionFilter)
      ? (obj.collectionFilter as CollectionFilter)
      : null;
  const toStringList = (val: unknown, limit?: number): string[] => {
    if (!Array.isArray(val)) return [];
    const unique = Array.from(new Set(val.filter((x): x is string => typeof x === 'string' && x.length > 0)));
    return limit ? unique.slice(-limit) : unique;
  };
  return {
    frameMode,
    resizeMode,
    collectionFilter,
    favoriteIds: toStringList(obj.favoriteIds),
    hiddenIds: toStringList(obj.hiddenIds),
    seenIds: toStringList(obj.seenIds, MAX_SEEN_IDS),
  };
}

export function recordSeenId(seenIds: readonly string[], id: string): string[] {
  const filtered = seenIds.filter((x) => x !== id);
  filtered.push(id);
  return filtered.length > MAX_SEEN_IDS ? filtered.slice(-MAX_SEEN_IDS) : filtered;
}

export function toggleIdInList(list: readonly string[], id: string): { list: string[]; included: boolean } {
  if (list.includes(id)) {
    return { list: list.filter((x) => x !== id), included: false };
  }
  return { list: [...list, id], included: true };
}
