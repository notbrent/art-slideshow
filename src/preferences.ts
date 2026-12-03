import { FRAME_MODES, type FrameMode } from './frame';

export type GalleryPreferences = {
  frameMode: FrameMode | null;
  favoriteIds: string[];
  hiddenIds: string[];
  seenIds: string[];
};

export const MAX_SEEN_IDS = 1200;

export function emptyPreferences(): GalleryPreferences {
  return {
    frameMode: null,
    favoriteIds: [],
    hiddenIds: [],
    seenIds: [],
  };
}

export function sanitizePreferences(raw: unknown): GalleryPreferences {
  if (!raw || typeof raw !== 'object') return emptyPreferences();
  const obj = raw as Record<string, unknown>;
  const frameMode =
    typeof obj.frameMode === 'string' && (FRAME_MODES as readonly string[]).includes(obj.frameMode)
      ? (obj.frameMode as FrameMode)
      : null;
  const toStringList = (val: unknown, limit?: number): string[] => {
    if (!Array.isArray(val)) return [];
    const unique = Array.from(new Set(val.filter((x): x is string => typeof x === 'string' && x.length > 0)));
    return limit ? unique.slice(-limit) : unique;
  };
  return {
    frameMode,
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
