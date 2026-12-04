import type { CatalogueEntry } from './catalogue';
import { shuffledOrder } from './session';

export type CollectionFilter = 'color-paintings' | 'oil-paintings' | 'color-art' | 'prints-drawings' | 'all';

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
};

type CuratorOptions = {
  starterEntries?: readonly CatalogueEntry[];
  favoriteIds?: ReadonlySet<string>;
  hiddenIds?: ReadonlySet<string>;
  seenIds?: ReadonlySet<string>;
  collectionFilter?: CollectionFilter;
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

/**
 * Heuristic couch-viewing quality score:
 * prioritizes attributed works, colorful oil/tempera paintings, and landscape compositions;
 * gently down-weights book leaves / manuscript pages and unattributed scans.
 */
export function artworkWeight(entry: CatalogueEntry): number {
  let score = 1.0;
  if (entry.type === 'Painting') score *= 2.4;
  if (entry.technique && /\boil\b/i.test(entry.technique)) score *= 1.5;
  if (entry.width >= entry.height) score *= 1.45;
  if (entry.artist.trim().length === 0) score *= 0.35;
  if (BOOK_LEAF_RE.test(entry.title)) score *= 0.25;
  return score;
}

/**
 * Picks up to `count` works from `pool` using weighted sampling without replacement,
 * spacing out works that share the exact same title prefix (e.g. multi-plate print series).
 */
function pickWeighted(pool: readonly CatalogueEntry[], count: number, random: () => number): CatalogueEntry[] {
  const remaining = [...pool];
  const chosen: CatalogueEntry[] = [];
  const usedTitlePrefixes = new Set<string>();

  while (chosen.length < count && remaining.length > 0) {
    let totalWeight = 0;
    const weights = remaining.map((e) => {
      const prefix = e.title.slice(0, 18).toLowerCase();
      const seriesPenalty = prefix.length >= 8 && usedTitlePrefixes.has(prefix) ? 0.2 : 1;
      const w = artworkWeight(e) * seriesPenalty;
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
 * prioritizing unseen works, weighting favorites gently, and excluding hidden works.
 */
export class GalleryCurator {
  private readonly catalogue: readonly CatalogueEntry[];
  private readonly starterEntries: readonly CatalogueEntry[];
  private readonly random: () => number;
  private favoriteIds: Set<string>;
  private hiddenIds: Set<string>;
  private seenIds: Set<string>;
  private collectionFilter: CollectionFilter;
  private queue: CuratedItem[] = [];
  private roomOrder: number[] = [];
  private roomsBuilt = 0;

  constructor(catalogue: readonly CatalogueEntry[], options: CuratorOptions = {}) {
    this.catalogue = catalogue;
    this.starterEntries = options.starterEntries ?? [];
    this.random = options.random ?? Math.random;
    this.favoriteIds = new Set(options.favoriteIds ?? []);
    this.hiddenIds = new Set(options.hiddenIds ?? []);
    this.seenIds = new Set(options.seenIds ?? []);
    this.collectionFilter = options.collectionFilter ?? DEFAULT_COLLECTION_FILTER;

    // Open with a matching bundled starter masterpiece for instant cold launch (<150ms).
    const starters = this.starterEntries.filter(
      (e) => !this.hiddenIds.has(e.id) && matchesCollectionFilter(e, this.collectionFilter)
    );
    if (starters.length > 0) {
      const order = shuffledOrder(starters.length, this.random);
      const first = starters[order[0]];
      this.queue.push({ entry: first, roomTitle: 'Curated Highlights' });
    }
  }

  getCollectionFilter(): CollectionFilter {
    return this.collectionFilter;
  }

  countMatching(filter: CollectionFilter = this.collectionFilter): number {
    let count = 0;
    for (const e of this.catalogue) {
      if (!this.hiddenIds.has(e.id) && matchesCollectionFilter(e, filter)) {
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
      (e) => !this.hiddenIds.has(e.id) && matchesCollectionFilter(e, this.collectionFilter)
    );
    // Graceful fallback if a custom test catalogue has no entries matching the filter (e.g. untyped fixtures).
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

    // Every 4th room, weave in a Favorites room if the user has starred works matching the filter.
    if (this.roomsBuilt % 4 === 0 && this.favoriteIds.size >= 2) {
      const favs = this.catalogue.filter(
        (e) =>
          this.favoriteIds.has(e.id) &&
          !this.hiddenIds.has(e.id) &&
          matchesCollectionFilter(e, this.collectionFilter)
      );
      if (favs.length > 0) {
        const picked = pickWeighted(favs, Math.min(4, favs.length), this.random);
        for (const entry of picked) {
          this.queue.push({ entry, roomTitle: 'Your Favorites' });
        }
        return;
      }
    }

    // Build dynamic list of all rooms (thematic + artist spotlights with enough works).
    const allRooms: { title: string; entries: CatalogueEntry[] }[] = [];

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

    // Always include an open-archive discovery room for the active filter.
    allRooms.push({ title: COLLECTION_FILTER_LABELS[this.collectionFilter], entries: pool });

    if (this.roomOrder.length === 0 || this.roomOrder.some((i) => i >= allRooms.length)) {
      this.roomOrder = shuffledOrder(allRooms.length, this.random);
    }
    const chosenRoom = allRooms[this.roomOrder.pop()!];
    const picked = pickWeighted(chosenRoom.entries, Math.min(ROOM_SIZE, chosenRoom.entries.length), this.random);

    for (const entry of picked) {
      this.queue.push({ entry, roomTitle: chosenRoom.title });
    }
  }
}
