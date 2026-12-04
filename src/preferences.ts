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
  favoriteIds: string[];
  hiddenIds: string[];
  seenIds: string[];
};

export const MAX_SEEN_IDS = 1200;

export function emptyPreferences(): GalleryPreferences {
  return {
    frameMode: null,
    collectionFilter: null,
    galleryFilters: { ...DEFAULT_GALLERY_FILTERS },
    panelLayout: DEFAULT_PANEL_LAYOUT,
    autoCaption: true,
    suppressHdrWarning: false,
    favoriteIds: [],
    hiddenIds: [],
    seenIds: [],
  };
}

function sanitizeGalleryFilters(raw: unknown): GalleryFilters {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_GALLERY_FILTERS };
  const obj = raw as Record<string, unknown>;
  const pick = <T extends string>(val: unknown, allowed: readonly T[], fallback: T): T =>
    typeof val === 'string' && (allowed as readonly string[]).includes(val) ? (val as T) : fallback;
  return {
    exhibition: pick<ExhibitionId>(obj.exhibition, EXHIBITION_IDS, DEFAULT_GALLERY_FILTERS.exhibition),
    museum: pick<MuseumFilter>(obj.museum, MUSEUM_FILTERS, DEFAULT_GALLERY_FILTERS.museum),
    subject: pick<SubjectFilter>(obj.subject, SUBJECT_FILTERS, DEFAULT_GALLERY_FILTERS.subject),
    orientation: pick<OrientationFilter>(obj.orientation, ORIENTATION_FILTERS, DEFAULT_GALLERY_FILTERS.orientation),
    mood: pick<MoodFilter>(obj.mood, MOOD_FILTERS, DEFAULT_GALLERY_FILTERS.mood),
    pace: pick<SlidePace>(obj.pace, SLIDE_PACES, DEFAULT_GALLERY_FILTERS.pace),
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
