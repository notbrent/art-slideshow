import {
  GALLERY_HOURS_MODES,
  SESSION_DURATIONS,
  type GalleryHoursMode,
  type SessionDuration,
} from './ambiance';
import {
  COLLECTION_FILTERS,
  DEFAULT_GALLERY_FILTERS,
  EXHIBITION_IDS,
  MOOD_FILTERS,
  MUSEUM_FILTERS,
  ORIENTATION_FILTERS,
  SLIDE_PACES,
  SUBJECT_FILTERS,
  type CollectionFilter,
  type ExhibitionId,
  type GalleryFilters,
  type MoodFilter,
  type MuseumFilter,
  type OrientationFilter,
  type SlidePace,
  type SubjectFilter,
} from './curation';
import { FRAME_MODES, LEGACY_FRAME_MODE_MAP, type FrameMode } from './frame';

export type PanelLayout = 'deck' | 'sidebar';

export const PANEL_LAYOUTS: readonly PanelLayout[] = ['deck', 'sidebar'];

export const DEFAULT_PANEL_LAYOUT: PanelLayout = 'deck';

export const PANEL_LAYOUT_LABELS: Record<PanelLayout, string> = {
  deck: 'Bottom Deck',
  sidebar: 'Wall Sidebar',
};

export function togglePanelLayout(current: PanelLayout): PanelLayout {
  return current === 'deck' ? 'sidebar' : 'deck';
}

export type GalleryPreferences = {
  frameMode: FrameMode | null;
  collectionFilter: CollectionFilter | null;
  galleryFilters: GalleryFilters;
  panelLayout: PanelLayout;
  autoCaption: boolean;
  suppressHdrWarning: boolean;
  sessionDuration: SessionDuration;
  galleryHours: GalleryHoursMode;
  favoriteIds: string[];
  hiddenIds: string[];
  seenIds: string[];
  /** Most recently viewed artwork IDs (newest last, max 32) for "Recently Viewed". */
  recentIds: string[];
  /** Local implicit personalization: counts of fast skips / hides per artist key. */
  artistPenalties: Record<string, number>;
  /** Local implicit personalization: counts of fast skips / hides per style label. */
  stylePenalties: Record<string, number>;
};

export const MAX_SEEN_IDS = 1200;
export const MAX_RECENT_IDS = 32;
export const MAX_PENALTY_KEYS = 80;

export function emptyPreferences(): GalleryPreferences {
  return {
    frameMode: null,
    collectionFilter: null,
    galleryFilters: { ...DEFAULT_GALLERY_FILTERS },
    panelLayout: DEFAULT_PANEL_LAYOUT,
    autoCaption: true,
    suppressHdrWarning: false,
    sessionDuration: '2h',
    galleryHours: 'off',
    favoriteIds: [],
    hiddenIds: [],
    seenIds: [],
    recentIds: [],
    artistPenalties: {},
    stylePenalties: {},
  };
}

function sanitizeGalleryFilters(raw: unknown): GalleryFilters {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_GALLERY_FILTERS };
  const obj = raw as Record<string, unknown>;
  const pick = <T extends string>(val: unknown, allowed: readonly T[], fallback: T): T =>
    typeof val === 'string' && (allowed as readonly string[]).includes(val) ? (val as T) : fallback;

  // Migrate legacy long/uncapped paces ('15m', '30m', 'stay') safely onto the strict 5-minute OLED ceiling.
  let pace: SlidePace = DEFAULT_GALLERY_FILTERS.pace;
  if (typeof obj.pace === 'string') {
    if ((SLIDE_PACES as readonly string[]).includes(obj.pace)) {
      pace = obj.pace as SlidePace;
    } else if (obj.pace === '15m' || obj.pace === '30m' || obj.pace === 'stay') {
      pace = '5m';
    }
  }

  return {
    exhibition: pick<ExhibitionId>(obj.exhibition, EXHIBITION_IDS, DEFAULT_GALLERY_FILTERS.exhibition),
    museum: pick<MuseumFilter>(obj.museum, MUSEUM_FILTERS, DEFAULT_GALLERY_FILTERS.museum),
    subject: pick<SubjectFilter>(obj.subject, SUBJECT_FILTERS, DEFAULT_GALLERY_FILTERS.subject),
    orientation: pick<OrientationFilter>(obj.orientation, ORIENTATION_FILTERS, DEFAULT_GALLERY_FILTERS.orientation),
    mood: pick<MoodFilter>(obj.mood, MOOD_FILTERS, DEFAULT_GALLERY_FILTERS.mood),
    pace,
  };
}

function sanitizePenaltyMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, number> = {};
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter(([k, v]) => typeof k === 'string' && k.length > 0 && typeof v === 'number' && Number.isFinite(v) && v > 0)
    .sort((a, b) => (b[1] as number) - (a[1] as number))
    .slice(0, MAX_PENALTY_KEYS);
  for (const [k, v] of entries) {
    out[k] = Math.min(10, Math.round(v as number));
  }
  return out;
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
  const collectionFilter =
    typeof obj.collectionFilter === 'string' &&
    (COLLECTION_FILTERS as readonly string[]).includes(obj.collectionFilter)
      ? (obj.collectionFilter as CollectionFilter)
      : null;
  const panelLayout: PanelLayout =
    typeof obj.panelLayout === 'string' && (PANEL_LAYOUTS as readonly string[]).includes(obj.panelLayout)
      ? (obj.panelLayout as PanelLayout)
      : DEFAULT_PANEL_LAYOUT;
  const autoCaption = typeof obj.autoCaption === 'boolean' ? obj.autoCaption : true;
  const suppressHdrWarning = typeof obj.suppressHdrWarning === 'boolean' ? obj.suppressHdrWarning : false;
  const sessionDuration: SessionDuration =
    typeof obj.sessionDuration === 'string' && (SESSION_DURATIONS as readonly string[]).includes(obj.sessionDuration)
      ? (obj.sessionDuration as SessionDuration)
      : '2h';
  const galleryHours: GalleryHoursMode =
    typeof obj.galleryHours === 'string' && (GALLERY_HOURS_MODES as readonly string[]).includes(obj.galleryHours)
      ? (obj.galleryHours as GalleryHoursMode)
      : 'off';

  const toStringList = (val: unknown, limit?: number): string[] => {
    if (!Array.isArray(val)) return [];
    const unique = Array.from(new Set(val.filter((x): x is string => typeof x === 'string' && x.length > 0)));
    return limit ? unique.slice(-limit) : unique;
  };
  return {
    frameMode,
    collectionFilter,
    galleryFilters: sanitizeGalleryFilters(obj.galleryFilters),
    panelLayout,
    autoCaption,
    suppressHdrWarning,
    sessionDuration,
    galleryHours,
    favoriteIds: toStringList(obj.favoriteIds),
    hiddenIds: toStringList(obj.hiddenIds),
    seenIds: toStringList(obj.seenIds, MAX_SEEN_IDS),
    recentIds: toStringList(obj.recentIds, MAX_RECENT_IDS),
    artistPenalties: sanitizePenaltyMap(obj.artistPenalties),
    stylePenalties: sanitizePenaltyMap(obj.stylePenalties),
  };
}

export function recordSeenId(seenIds: readonly string[], id: string): string[] {
  const filtered = seenIds.filter((x) => x !== id);
  filtered.push(id);
  return filtered.length > MAX_SEEN_IDS ? filtered.slice(-MAX_SEEN_IDS) : filtered;
}

export function recordRecentId(recentIds: readonly string[], id: string): string[] {
  const filtered = recentIds.filter((x) => x !== id);
  filtered.push(id);
  return filtered.length > MAX_RECENT_IDS ? filtered.slice(-MAX_RECENT_IDS) : filtered;
}

export function bumpPenaltyMap(
  map: Record<string, number>,
  key: string | undefined,
  delta = 1
): Record<string, number> {
  if (!key) return map;
  const next = { ...map, [key]: Math.min(10, (map[key] ?? 0) + delta) };
  const keys = Object.keys(next);
  if (keys.length <= MAX_PENALTY_KEYS) return next;
  return sanitizePenaltyMap(next);
}

export function toggleIdInList(list: readonly string[], id: string): { list: string[]; included: boolean } {
  if (list.includes(id)) {
    return { list: list.filter((x) => x !== id), included: false };
  }
  return { list: [...list, id], included: true };
}
