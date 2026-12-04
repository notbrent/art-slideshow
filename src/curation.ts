import {
  MUSEUM_SHORT_NAMES,
  type CatalogueEntry,
  type MoodTag,
  type MuseumSource,
  type SubjectTag,
} from './catalogue';
import { shuffledOrder } from './session';

export type CollectionFilter = 'color-paintings' | 'oil-paintings' | 'color-art' | 'prints-drawings' | 'all';

export type ExhibitionId =
  | 'all'
  | 'impressionist-light'
  | 'evening-nocturnes'
  | 'japanese-woodblocks'
  | 'nordic-dutch-seas'
  | 'favorites';

export type MuseumFilter = 'all' | MuseumSource;
export type SubjectFilter = 'all' | Exclude<SubjectTag, 'mythology'>;
export type OrientationFilter = 'all' | 'landscape' | 'portrait';
export type MoodFilter = 'all' | MoodTag;
/** Strict OLED-safe paces: every artwork is capped at a 5-minute monotonic exposure ceiling. */
export type SlidePace = '1m' | '2m' | '3m' | '5m';

export type GalleryFilters = {
  exhibition: ExhibitionId;
  museum: MuseumFilter;
  subject: SubjectFilter;
  orientation: OrientationFilter;
  mood: MoodFilter;
  pace: SlidePace;
  /** Optional focused artist name (from "More by This Artist" on the placard). */
  artist?: string;
};

export const DEFAULT_GALLERY_FILTERS: GalleryFilters = {
  exhibition: 'all',
  museum: 'all',
  subject: 'all',
  orientation: 'all',
  mood: 'all',
  pace: '5m',
};

export const EXHIBITION_IDS: readonly ExhibitionId[] = [
  'all',
  'impressionist-light',
  'evening-nocturnes',
  'japanese-woodblocks',
  'nordic-dutch-seas',
  'favorites',
];

export const EXHIBITION_LABELS: Record<ExhibitionId, string> = {
  all: 'All Galleries',
  'impressionist-light': 'Impressionist Light',
  'evening-nocturnes': 'Evening Nocturnes',
  'japanese-woodblocks': 'Japanese Woodblocks',
  'nordic-dutch-seas': 'Nordic & Dutch Seas',
  favorites: 'Your Favorites',
};

export const MUSEUM_FILTERS: readonly MuseumFilter[] = ['all', 'cleveland', 'nga', 'smk', 'met'];
export const MUSEUM_FILTER_LABELS: Record<MuseumFilter, string> = {
  all: 'All (4)',
  ...MUSEUM_SHORT_NAMES,
};

export const SUBJECT_FILTERS: readonly SubjectFilter[] = [
  'all',
  'landscape',
  'seascape',
  'portrait',
  'still-life',
  'cityscape',
  'night',
];
export const SUBJECT_FILTER_LABELS: Record<SubjectFilter, string> = {
  all: 'All',
  landscape: 'Landscapes',
  seascape: 'Seascapes',
  portrait: 'Portraits',
  'still-life': 'Still Life',
  cityscape: 'Cityscapes',
  night: 'Night',
};

export const ORIENTATION_FILTERS: readonly OrientationFilter[] = ['all', 'landscape', 'portrait'];
export const ORIENTATION_FILTER_LABELS: Record<OrientationFilter, string> = {
  all: 'All',
  landscape: 'Landscape',
  portrait: 'Portrait',
};

export const MOOD_FILTERS: readonly MoodFilter[] = ['all', 'dark', 'warm', 'cool', 'airy'];
export const MOOD_FILTER_LABELS: Record<MoodFilter, string> = {
  all: 'All',
  dark: 'Dark OLED',
  warm: 'Warm',
  cool: 'Cool',
  airy: 'Airy',
};

export const SLIDE_PACES: readonly SlidePace[] = ['1m', '2m', '3m', '5m'];
export const SLIDE_PACE_LABELS: Record<SlidePace, string> = {
  '1m': '1 min',
  '2m': '2 min',
  '3m': '3 min',
  '5m': '5 min',
};
export const SLIDE_PACE_MS: Record<SlidePace, number> = {
  '1m': 60 * 1000,
  '2m': 2 * 60 * 1000,
  '3m': 3 * 60 * 1000,
  '5m': 5 * 60 * 1000,
};

/** Hard OLED exposure ceiling per displayed artwork (5 minutes). */
export const MAX_ARTWORK_EXPOSURE_MS = 5 * 60 * 1000;

export function cycleValue<T>(list: readonly T[], current: T): T {
  const idx = list.indexOf(current);
  return list[(idx + 1) % list.length];
}

/** Returns true if an entry qualifies as dark/low-APL (using measured pixel luma when available). */
export function isDarkOledArtwork(entry: CatalogueEntry): boolean {
  if (typeof entry.luma === 'number') {
    return entry.luma <= 35 && (entry.lumaP95 === undefined || entry.lumaP95 <= 74);
  }
  return entry.mood === 'dark' || Boolean(entry.subjects?.includes('night'));
}

export function matchesGalleryFilters(
  entry: CatalogueEntry,
  filters: GalleryFilters,
  favoriteIds: ReadonlySet<string> = new Set(),
  baseCollectionFilter: CollectionFilter = DEFAULT_COLLECTION_FILTER
): boolean {
  // 0. Artist focus ("More by This Artist")
  if (filters.artist) {
    if (artistKey(entry.artist).toLowerCase() !== filters.artist.toLowerCase()) {
      return false;
    }
  }

  // 1. Exhibition preset match
  if (filters.exhibition === 'favorites') {
    if (!favoriteIds.has(entry.id)) return false;
  } else if (filters.exhibition === 'impressionist-light') {
    if (!matchesCollectionFilter(entry, 'color-paintings')) return false;
    const y = parseYear(entry.date);
    const isImpStyle = /impressionis/i.test(entry.style ?? '');
    if (!isImpStyle && (y === null || y < 1860 || y > 1925)) return false;
  } else if (filters.exhibition === 'evening-nocturnes') {
    if (!matchesCollectionFilter(entry, 'color-paintings')) return false;
    if (!isDarkOledArtwork(entry)) return false;
  } else if (filters.exhibition === 'japanese-woodblocks') {
    const isJapanese =
      entry.style === 'Japanese Ukiyo-e' ||
      /\bJapanese\b/i.test(entry.artist) ||
      /\bwoodblock\b/i.test(entry.technique ?? '');
    if (!isJapanese) return false;
  } else if (filters.exhibition === 'nordic-dutch-seas') {
    if (!matchesCollectionFilter(entry, 'color-paintings')) return false;
    const matchesNordicDutch =
      entry.source === 'smk' ||
      entry.style === 'Nordic & Danish' ||
      entry.style === 'Dutch & Flemish' ||
      /\b(Dutch|Flemish|Danish|Dansk|Norwegian|Swedish)\b/i.test(entry.artist) ||
      Boolean(entry.subjects?.includes('seascape'));
    if (!matchesNordicDutch) return false;
  } else if (!filters.artist) {
    // Default 'all' exhibition respects the base collection filter (default Color Paintings).
    if (!matchesCollectionFilter(entry, baseCollectionFilter)) return false;
  }

  // 2. Museum filter
  if (filters.museum !== 'all' && entry.source !== filters.museum) {
    return false;
  }

  // 3. Subject filter
  if (filters.subject !== 'all' && !entry.subjects?.includes(filters.subject)) {
    return false;
  }

  // 4. Orientation filter (16:9 TV fit)
  if (filters.orientation === 'landscape' && entry.width <= entry.height * 1.05) {
    return false;
  }
  if (filters.orientation === 'portrait' && entry.height <= entry.width * 1.05) {
    return false;
  }

  // 5. Color & Mood filter (uses measured pixel luminance for 'dark' and 'airy' when available)
  if (filters.mood !== 'all') {
    if (filters.mood === 'dark') {
      if (!isDarkOledArtwork(entry)) return false;
    } else if (filters.mood === 'airy') {
      const isAiry = typeof entry.luma === 'number' ? entry.luma >= 60 : entry.mood === 'airy';
      if (!isAiry) return false;
    } else if (entry.mood !== filters.mood) {
      return false;
    }
  }

  return true;
}

/** Crisp short summary for the Bottom Deck / Wall Sidebar Collection button. */
export function summarizeGalleryFilters(filters: GalleryFilters): string {
  if (filters.artist) {
    return filters.artist;
  }
  if (filters.exhibition !== 'all') {
    return EXHIBITION_LABELS[filters.exhibition];
  }
  const parts: string[] = [];
  if (filters.museum !== 'all') parts.push(MUSEUM_FILTER_LABELS[filters.museum]);
  if (filters.subject !== 'all') parts.push(SUBJECT_FILTER_LABELS[filters.subject]);
  if (filters.mood !== 'all') parts.push(MOOD_FILTER_LABELS[filters.mood]);
  if (filters.orientation !== 'all') parts.push(ORIENTATION_FILTER_LABELS[filters.orientation]);
  if (parts.length === 0) return 'Curated Galleries';
  return parts.slice(0, 2).join(' · ');
}

export const COLLECTION_FILTERS: readonly CollectionFilter[] = [
  'color-paintings',
  'oil-paintings',
  'color-art',
  'prints-drawings',
  'all',
];

export const DEFAULT_COLLECTION_FILTER: CollectionFilter = 'color-paintings';

export const COLLECTION_FILTER_LABELS: Record<CollectionFilter, string> = {
  'color-paintings': 'Color Paintings',
  'oil-paintings': 'Oil & Canvas',
  'color-art': 'All Color Works',
  'prints-drawings': 'Prints & Drawings',
  all: 'Full Archive',
};

export function nextCollectionFilter(current: CollectionFilter): CollectionFilter {
  const idx = COLLECTION_FILTERS.indexOf(current);
  return COLLECTION_FILTERS[(idx + 1) % COLLECTION_FILTERS.length];
}

const COLOR_TECHNIQUE_RE =
  /\b(oil|tempera|acrylic|watercolor|watercolour|gouache|pastel|color|colour|chromolithograph|polychrome|gold|enamel|pigment|fresco|encaustic|hand-colored|hand colored|colored|tinted|screenprint|serigraph|silkscreen|sanguine)\b/i;
const MONO_INK_RE = /\bink\b/i;
const OIL_CANVAS_RE = /\b(oil|acrylic|tempera|canvas|fabric|wood|panel|board|linen|copper|watercolor|gouache|pastel|fresco)\b/i;
const GUM_TEMPERA_RE = /\bgum tempera\b/i;
const COLOR_PRINT_OR_DRAWING_RE =
  /\b(color|colour|watercolor|watercolour|gouache|pastel|chromolithograph|hand-colored|hand colored|screenprint|serigraph)\b/i;

export function matchesCollectionFilter(entry: CatalogueEntry, filter: CollectionFilter): boolean {
  if (filter === 'all') return true;
  const technique = entry.technique ?? '';

  if (filter === 'oil-paintings') {
    if (entry.type !== 'Painting') return false;
    if (!technique) return true;
    return OIL_CANVAS_RE.test(technique) && !GUM_TEMPERA_RE.test(technique);
  }

  if (filter === 'color-paintings') {
    if (entry.type !== 'Painting') return false;
    // Exclude pure monochrome ink scrolls/albums unless paired with color/gold/pigment/oil/tempera.
    if (MONO_INK_RE.test(technique) && !COLOR_TECHNIQUE_RE.test(technique)) return false;
    return true;
  }

  if (filter === 'color-art') {
    if (matchesCollectionFilter(entry, 'color-paintings')) return true;
    return COLOR_PRINT_OR_DRAWING_RE.test(technique);
  }

  if (filter === 'prints-drawings') {
    return entry.type === 'Print' || entry.type === 'Drawing';
  }

  return true;
}

export type CuratedItem = {
  entry: CatalogueEntry;
  roomTitle: string;
  /** Optional harmonious companion portrait for 2-up Gallery Diptych mode. */
  companion?: CatalogueEntry;
};

export type PersonalizationPenalties = {
  artistPenalties?: Readonly<Record<string, number>>;
  stylePenalties?: Readonly<Record<string, number>>;
};

type CuratorOptions = {
  starterEntries?: readonly CatalogueEntry[];
  favoriteIds?: ReadonlySet<string>;
  hiddenIds?: ReadonlySet<string>;
  seenIds?: ReadonlySet<string>;
  collectionFilter?: CollectionFilter;
  galleryFilters?: GalleryFilters;
  artistPenalties?: Readonly<Record<string, number>>;
  stylePenalties?: Readonly<Record<string, number>>;
  random?: () => number;
};

const BOOK_LEAF_RE = /\b(page|leaf|folio|verso|recto|frontispiece|title page|colophon)\b/i;

/** Extracts the earliest 4-digit year from a museum date string (e.g. "c. 1885–90" -> 1885). */
export function parseYear(date: string): number | null {
  const match = date.match(/\b(1[0-9]{3}|20[0-2][0-9])\b/);
  return match ? Number(match[1]) : null;
}

/** Extracts the artist's clean primary name before parenthetical biography. */
export function artistKey(artist: string): string {
  const trimmed = artist.trim();
  if (!trimmed) return '';
  const idx = trimmed.indexOf('(');
  return (idx >= 0 ? trimmed.slice(0, idx) : trimmed).trim();
}

function parseHexRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Normalized Euclidean RGB distance (`0..1`) between two hex colors for palette-aware room sequencing. */
export function hexColorDistance(a: string | undefined, b: string | undefined): number {
  if (!a || !b) return 0.5;
  const rgbA = parseHexRgb(a);
  const rgbB = parseHexRgb(b);
  if (!rgbA || !rgbB) return 0.5;
  const dr = rgbA[0] - rgbB[0];
  const dg = rgbA[1] - rgbB[1];
  const db = rgbA[2] - rgbB[2];
  return Math.sqrt(dr * dr + dg * dg + db * db) / 441.67;
}

/**
 * Heuristic couch-viewing quality score:
 * prioritizes attributed works, colorful oil/tempera paintings, and landscape compositions;
 * gently down-weights book leaves / manuscript pages, unattributed scans, and artists/styles
 * the viewer frequently hides or skips.
 */
export function artworkWeight(
  entry: CatalogueEntry,
  penalties?: PersonalizationPenalties
): number {
  let score = 1.0;
  if (entry.type === 'Painting') score *= 2.4;
  if (entry.technique && /\boil\b/i.test(entry.technique)) score *= 1.5;
  if (entry.width >= entry.height) score *= 1.45;
  if (entry.artist.trim().length === 0) score *= 0.35;
  if (BOOK_LEAF_RE.test(entry.title)) score *= 0.25;

  if (penalties?.artistPenalties) {
    const aKey = artistKey(entry.artist);
    const aCount = aKey ? penalties.artistPenalties[aKey] ?? 0 : 0;
    if (aCount > 0) {
      score *= Math.pow(0.76, Math.min(6, aCount));
    }
  }
  if (penalties?.stylePenalties && entry.style) {
    const sCount = penalties.stylePenalties[entry.style] ?? 0;
    if (sCount > 0) {
      score *= Math.pow(0.85, Math.min(5, sCount));
    }
  }

  return score;
}

/**
 * Picks up to `count` works from `pool` using weighted sampling without replacement,
 * spacing out works with identical title prefixes, alternating aspect ratios across room boundaries
 * so vertical frame edges don't stack on identical OLED pixel columns, and gently rewarding
 * harmonious color transitions when pixel palette data is available.
 */
function pickWeighted(
  pool: readonly CatalogueEntry[],
  count: number,
  random: () => number,
  weightsById?: ReadonlyMap<string, number>,
  seedLastAspectRatio: number | null = null,
  seedLastDominantHex?: string,
  penalties?: PersonalizationPenalties
): CatalogueEntry[] {
  const sampleLimit = 320;
  let remaining: CatalogueEntry[];
  if (pool.length <= sampleLimit) {
    remaining = [...pool];
  } else {
    remaining = [];
    const stride = pool.length / sampleLimit;
    const offset = random() * stride;
    for (let i = 0; i < sampleLimit; i++) {
      remaining.push(pool[Math.floor(offset + i * stride) % pool.length]);
    }
  }

  const chosen: CatalogueEntry[] = [];
  const usedTitlePrefixes = new Set<string>();
  let lastAspectRatio: number | null = seedLastAspectRatio;
  let lastHex: string | undefined = seedLastDominantHex;

  while (chosen.length < count && remaining.length > 0) {
    let totalWeight = 0;
    const weights = remaining.map((e) => {
      const prefix = e.title.slice(0, 18).toLowerCase();
      const seriesPenalty = prefix.length >= 8 && usedTitlePrefixes.has(prefix) ? 0.2 : 1;
      const ratio = e.width / Math.max(1, e.height);
      const sameAspectPenalty =
        lastAspectRatio !== null && Math.abs(ratio - lastAspectRatio) < 0.09 ? 0.42 : 1;

      let paletteBoost = 1;
      if (lastHex && e.palette?.[0]) {
        const dist = hexColorDistance(lastHex, e.palette[0]);
        // Gently favor smooth tonal transitions within a room (0.85..1.35x).
        paletteBoost = 1.35 - Math.min(0.5, dist * 0.7);
      }

      const baseWeight = weightsById?.get(e.id) ?? artworkWeight(e, penalties);
      const w = baseWeight * seriesPenalty * sameAspectPenalty * paletteBoost;
      totalWeight += w;
      return w;
    });

    let target = random() * totalWeight;
    let pickIdx = remaining.length - 1;
    for (let i = 0; i < weights.length; i++) {
      target -= weights[i];
      if (target <= 0) {
        pickIdx = i;
        break;
      }
    }

    const [picked] = remaining.splice(pickIdx, 1);
    chosen.push(picked);
    usedTitlePrefixes.add(picked.title.slice(0, 18).toLowerCase());
    lastAspectRatio = picked.width / Math.max(1, picked.height);
    lastHex = picked.palette?.[0] ?? lastHex;
  }

  return chosen;
}

const ROOM_SIZE = 7;

type RoomSpec = {
  title: string;
  match: (entry: CatalogueEntry) => boolean;
};

const THEMATIC_ROOMS: readonly RoomSpec[] = [
  {
    title: 'Impressionism & Early Modern',
    match: (e) => {
      const y = parseYear(e.date);
      return y !== null && y >= 1860 && y <= 1945 && e.artist.length > 0 && !BOOK_LEAF_RE.test(e.title);
    },
  },
  {
    title: '19th-Century Landscapes & Views',
    match: (e) => {
      const y = parseYear(e.date);
      return (
        y !== null &&
        y >= 1800 &&
        y <= 1899 &&
        e.width >= e.height &&
        e.artist.length > 0 &&
        !BOOK_LEAF_RE.test(e.title)
      );
    },
  },
  {
    title: 'Japanese Art & Woodblocks',
    match: (e) => /\bJapanese\b/i.test(e.artist) && !BOOK_LEAF_RE.test(e.title),
  },
  {
    title: 'Renaissance & Baroque Masters',
    match: (e) => {
      const y = parseYear(e.date);
      return y !== null && y >= 1450 && y <= 1699 && e.artist.length > 0 && !BOOK_LEAF_RE.test(e.title);
    },
  },
  {
    title: '18th-Century Works',
    match: (e) => {
      const y = parseYear(e.date);
      return y !== null && y >= 1700 && y <= 1799 && e.artist.length > 0 && !BOOK_LEAF_RE.test(e.title);
    },
  },
  {
    title: 'French Masters',
    match: (e) => /\bFrench\b/i.test(e.artist) && !BOOK_LEAF_RE.test(e.title),
  },
  {
    title: 'Dutch & Flemish Gallery',
    match: (e) => /\b(Dutch|Flemish)\b/i.test(e.artist) && !BOOK_LEAF_RE.test(e.title),
  },
];

const SPOTLIGHT_ARTISTS = [
  'Claude Monet',
  'Vincent van Gogh',
  'Camille Pissarro',
  'Winslow Homer',
  'Edgar Degas',
  'Katsushika Hokusai',
  'Utagawa Hiroshige',
  'Francisco de Goya',
  'Albrecht Dürer',
  'James McNeill Whistler',
  'Rembrandt van Rijn',
  'J. M. W. Turner',
];

/**
 * Generates an endless, curated stream of artworks grouped into quiet thematic "rooms"
 * (6–7 works per room) rather than jarring random jumps, respecting the active `CollectionFilter`,
 * prioritizing unseen works, weighting favorites gently, applying local personalization penalties,
 * and excluding hidden works.
 */
export class GalleryCurator {
  private readonly catalogue: readonly CatalogueEntry[];
  private readonly starterEntries: readonly CatalogueEntry[];
  private readonly random: () => number;
  private readonly weightsById: Map<string, number>;
  private favoriteIds: Set<string>;
  private hiddenIds: Set<string>;
  private seenIds: Set<string>;
  private artistPenalties: Record<string, number>;
  private stylePenalties: Record<string, number>;
  private collectionFilter: CollectionFilter;
  private galleryFilters: GalleryFilters;
  private queue: CuratedItem[] = [];
  private roomOrder: number[] = [];
  private roomsBuilt = 0;
  /** Tracks last picked aspect ratio & dominant hex across room boundaries for anti-stacking & palette flow. */
  private lastAspectRatio: number | null = null;
  private lastDominantHex: string | undefined;

  constructor(catalogue: readonly CatalogueEntry[], options: CuratorOptions = {}) {
    this.catalogue = catalogue;
    this.starterEntries = options.starterEntries ?? [];
    this.random = options.random ?? Math.random;
    this.artistPenalties = { ...(options.artistPenalties ?? {}) };
    this.stylePenalties = { ...(options.stylePenalties ?? {}) };
    this.weightsById = new Map();
    this.rebuildWeights();
    this.favoriteIds = new Set(options.favoriteIds ?? []);
    this.hiddenIds = new Set(options.hiddenIds ?? []);
    this.seenIds = new Set(options.seenIds ?? []);
    this.collectionFilter = options.collectionFilter ?? DEFAULT_COLLECTION_FILTER;
    this.galleryFilters = options.galleryFilters ?? { ...DEFAULT_GALLERY_FILTERS };

    // Open with a matching bundled starter masterpiece for instant cold launch (<150ms).
    const starters = this.starterEntries.filter(
      (e) =>
        !this.hiddenIds.has(e.id) &&
        matchesGalleryFilters(e, this.galleryFilters, this.favoriteIds, this.collectionFilter)
    );
    if (starters.length > 0) {
      const order = shuffledOrder(starters.length, this.random);
      const first = starters[order[0]];
      this.queue.push({ entry: first, roomTitle: 'Curated Highlights' });
      this.lastAspectRatio = first.width / Math.max(1, first.height);
      this.lastDominantHex = first.palette?.[0];
    }
  }

  private rebuildWeights(): void {
    const penalties: PersonalizationPenalties = {
      artistPenalties: this.artistPenalties,
      stylePenalties: this.stylePenalties,
    };
    this.weightsById.clear();
    for (const entry of this.catalogue) {
      this.weightsById.set(entry.id, artworkWeight(entry, penalties));
    }
  }

  updatePenalties(
    artistPenalties: Readonly<Record<string, number>>,
    stylePenalties: Readonly<Record<string, number>>
  ): void {
    this.artistPenalties = { ...artistPenalties };
    this.stylePenalties = { ...stylePenalties };
    this.rebuildWeights();
  }

  getCollectionFilter(): CollectionFilter {
    return this.collectionFilter;
  }

  getGalleryFilters(): GalleryFilters {
    return this.galleryFilters;
  }

  countByArtist(name: string): number {
    if (!name.trim()) return 0;
    const target = name.trim().toLowerCase();
    let count = 0;
    for (const e of this.catalogue) {
      if (!this.hiddenIds.has(e.id) && artistKey(e.artist).toLowerCase() === target) {
        count += 1;
      }
    }
    return count;
  }

  countMatching(
    filter: CollectionFilter = this.collectionFilter,
    galleryFilters: GalleryFilters = this.galleryFilters
  ): number {
    let count = 0;
    for (const e of this.catalogue) {
      if (
        !this.hiddenIds.has(e.id) &&
        matchesGalleryFilters(e, galleryFilters, this.favoriteIds, filter)
      ) {
        count += 1;
      }
    }
    return count;
  }

  setCollectionFilter(filter: CollectionFilter): void {
    if (this.collectionFilter === filter) return;
    this.collectionFilter = filter;
    this.queue = [];
    this.roomOrder = [];
  }

  setGalleryFilters(filters: GalleryFilters): void {
    this.galleryFilters = { ...filters };
    this.queue = [];
    this.roomOrder = [];
  }

  markSeen(id: string): void {
    this.seenIds.add(id);
  }

  setFavorite(id: string, isFavorite: boolean): void {
    if (isFavorite) {
      this.favoriteIds.add(id);
    } else {
      this.favoriteIds.delete(id);
    }
  }

  hide(id: string): void {
    this.hiddenIds.add(id);
    this.queue = this.queue.filter((item) => item.entry.id !== id);
  }

  isHidden(id: string): boolean {
    return this.hiddenIds.has(id);
  }

  /**
   * Finds a harmonious companion portrait painting for 2-up Gallery Diptych mode
   * so portrait pairs fill the 16:9 OLED canvas cleanly with zero vertical pillarbox bars.
   * Excludes `excludeIds` (e.g. previous slide's primary/companion) to prevent 2-portrait pools
   * from swapping sides indefinitely past the 5-minute OLED exposure ceiling.
   */
  pickCompanionPortrait(
    primary: CatalogueEntry,
    excludeIds?: ReadonlySet<string>
  ): CatalogueEntry | undefined {
    if (primary.height <= primary.width * 1.02) return undefined;
    const candidates = this.catalogue.filter(
      (e) =>
        e.id !== primary.id &&
        !this.hiddenIds.has(e.id) &&
        !(excludeIds?.has(e.id)) &&
        e.height > e.width * 1.02 &&
        matchesGalleryFilters(e, this.galleryFilters, this.favoriteIds, this.collectionFilter)
    );
    if (candidates.length === 0) return undefined;

    // Score a bounded slice for harmonious palette, similar era/style, and comparable aspect ratio.
    const sampleSize = Math.min(80, candidates.length);
    const stride = candidates.length / sampleSize;
    const offset = this.random() * stride;
    let best: CatalogueEntry | undefined;
    let bestScore = -1;
    const primaryAspect = primary.width / Math.max(1, primary.height);

    for (let i = 0; i < sampleSize; i++) {
      const c = candidates[Math.floor(offset + i * stride) % candidates.length];
      let score = this.weightsById.get(c.id) ?? 1;
      const aspectDiff = Math.abs(c.width / Math.max(1, c.height) - primaryAspect);
      if (aspectDiff < 0.15) score *= 1.5;
      if (primary.style && c.style === primary.style) score *= 1.35;
      if (primary.palette?.[0] && c.palette?.[0]) {
        const dist = hexColorDistance(primary.palette[0], c.palette[0]);
        score *= 1.4 - Math.min(0.6, dist * 0.8);
      }
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best;
  }

  peek(): CuratedItem | undefined {
    this.ensureQueue(2);
    return this.queue[0];
  }

  /** Returns up to `count` upcoming artworks without consuming them (for multi-slide disk prefetch). */
  peekMany(count: number): readonly CuratedItem[] {
    this.ensureQueue(Math.max(2, count));
    return this.queue.slice(0, count);
  }

  takeNext(): CuratedItem | undefined {
    this.ensureQueue(2);
    const item = this.queue.shift();
    if (item) {
      this.seenIds.add(item.entry.id);
    }
    return item;
  }

  private ensureQueue(minLength = 2): void {
    let attempts = 0;
    while (this.queue.length < minLength && attempts < 4) {
      const before = this.queue.length;
      this.enqueueNextRoom();
      if (this.queue.length === before) break;
      attempts += 1;
    }
  }

  private availablePool(): CatalogueEntry[] {
    const visible = this.catalogue.filter(
      (e) =>
        !this.hiddenIds.has(e.id) &&
        matchesGalleryFilters(e, this.galleryFilters, this.favoriteIds, this.collectionFilter)
    );
    // Graceful fallback if a custom test catalogue or overly narrow filter combo has no matches.
    const base = visible.length > 0 ? visible : this.catalogue.filter((e) => !this.hiddenIds.has(e.id));
    if (base.length === 0) return [];
    const unseen = base.filter((e) => !this.seenIds.has(e.id));
    // Once nearly the whole filtered archive has been viewed, reset the seen window so discovery continues cleanly.
    if (unseen.length < Math.min(ROOM_SIZE, base.length)) {
      for (const e of base) this.seenIds.delete(e.id);
      return base;
    }
    return unseen;
  }

  private enqueueNextRoom(): void {
    const pool = this.availablePool();
    if (pool.length === 0) return;

    this.roomsBuilt += 1;

    // When an artist focus or narrow exhibition is active, skip unrelated periodic Favorites injections.
    if (
      !this.galleryFilters.artist &&
      this.galleryFilters.exhibition === 'all' &&
      this.roomsBuilt % 4 === 0 &&
      this.favoriteIds.size >= 2
    ) {
      const favs = this.catalogue.filter(
        (e) =>
          this.favoriteIds.has(e.id) &&
          !this.hiddenIds.has(e.id) &&
          matchesGalleryFilters(e, this.galleryFilters, this.favoriteIds, this.collectionFilter)
      );
      if (favs.length > 0) {
        const picked = pickWeighted(
          favs,
          Math.min(4, favs.length),
          this.random,
          this.weightsById,
          this.lastAspectRatio,
          this.lastDominantHex
        );
        for (const entry of picked) {
          this.queue.push({ entry, roomTitle: 'Your Favorites' });
        }
        const last = picked[picked.length - 1];
        if (last) {
          this.lastAspectRatio = last.width / Math.max(1, last.height);
          this.lastDominantHex = last.palette?.[0] ?? this.lastDominantHex;
        }
        return;
      }
    }

    // Build dynamic list of all rooms (thematic + artist spotlights with enough works).
    const allRooms: { title: string; entries: CatalogueEntry[] }[] = [];

    if (!this.galleryFilters.artist) {
      for (const spec of THEMATIC_ROOMS) {
        const matched = pool.filter(spec.match);
        if (matched.length >= 4) {
          allRooms.push({ title: spec.title, entries: matched });
        }
      }

      for (const name of SPOTLIGHT_ARTISTS) {
        const matched = pool.filter((e) => artistKey(e.artist) === name && !BOOK_LEAF_RE.test(e.title));
        if (matched.length >= 4) {
          allRooms.push({ title: `Spotlight: ${name}`, entries: matched });
        }
      }
    }

    const defaultRoomTitle = this.galleryFilters.artist
      ? `Works by ${this.galleryFilters.artist}`
      : this.galleryFilters.exhibition !== 'all'
        ? EXHIBITION_LABELS[this.galleryFilters.exhibition]
        : COLLECTION_FILTER_LABELS[this.collectionFilter];
    allRooms.push({ title: defaultRoomTitle, entries: pool });

    if (this.roomOrder.length === 0 || this.roomOrder.some((i) => i >= allRooms.length)) {
      this.roomOrder = shuffledOrder(allRooms.length, this.random);
    }
    const chosenRoom = allRooms[this.roomOrder.pop()!];
    const picked = pickWeighted(
      chosenRoom.entries,
      Math.min(ROOM_SIZE, chosenRoom.entries.length),
      this.random,
      this.weightsById,
      this.lastAspectRatio,
      this.lastDominantHex
    );

    for (const entry of picked) {
      this.queue.push({ entry, roomTitle: chosenRoom.title });
    }
    const last = picked[picked.length - 1];
    if (last) {
      this.lastAspectRatio = last.width / Math.max(1, last.height);
      this.lastDominantHex = last.palette?.[0] ?? this.lastDominantHex;
    }
  }
}
