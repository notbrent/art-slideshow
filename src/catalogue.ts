export type MuseumSource = 'cleveland' | 'nga' | 'smk' | 'met';

export const MUSEUM_SOURCES: readonly MuseumSource[] = ['cleveland', 'nga', 'smk', 'met'];

export const MUSEUM_FULL_NAMES: Record<string, string> = {
  cleveland: 'Cleveland Museum of Art',
  nga: 'National Gallery of Art',
  smk: 'SMK · National Gallery of Denmark',
  met: 'The Metropolitan Museum of Art',
};

export const MUSEUM_SHORT_NAMES: Record<MuseumSource, string> = {
  cleveland: 'Cleveland',
  nga: 'National Gallery',
  smk: 'SMK Denmark',
  met: 'The Met',
};

export type SubjectTag =
  | 'landscape'
  | 'seascape'
  | 'portrait'
  | 'still-life'
  | 'cityscape'
  | 'night'
  | 'mythology';

export type MoodTag = 'dark' | 'warm' | 'cool' | 'airy';

/** One artwork image the app can show. */
export type CatalogueEntry = {
  id: string;
  source: string;
  url: string;
  /** Optional bundled local asset module ID (from `require(...)`) for instant cold start & offline fallback. */
  localSource?: number;
  /** Pixel size of the file at `url` (or `localSource`). */
  width: number;
  height: number;
  title: string;
  artist: string;
  date: string;
  rights: string;
  /** Medium category when available (e.g. 'Painting', 'Drawing', 'Print'). */
  type?: string;
  /** Specific medium/technique when available (e.g. 'oil on canvas', 'color woodblock print'). */
  technique?: string;
  /** Normalized subject/theme tags across museums. */
  subjects?: SubjectTag[];
  /** Dominant palette/luminance mood ('dark' | 'warm' | 'cool' | 'airy'). */
  mood?: MoodTag;
  /** Normalized art movement / regional school (e.g. 'Impressionism', 'Nordic', 'Dutch Golden Age'). */
  style?: string;
};

export function museumDisplayName(source: string): string {
  return MUSEUM_FULL_NAMES[source] ?? 'Public Domain Collection';
}

export type Size = { width: number; height: number };

/** Extreme strips/scrolls beyond this aspect ratio render as thin bars on a 16:9 TV. */
export const MAX_ASPECT_RATIO = 3;

export function hasValidSize(size: Size): boolean {
  return Number.isFinite(size.width) && Number.isFinite(size.height) && size.width > 0 && size.height > 0;
}

export function aspectRatio(size: Size): number {
  return Math.max(size.width / size.height, size.height / size.width);
}

/**
 * Scale that fits the whole image inside `output`. A value above 1 means the
 * image would be enlarged.
 */
export function fitScale(image: Size, output: Size): number {
  return Math.min(output.width / image.width, output.height / image.height);
}

export function filterCatalogue(entries: readonly CatalogueEntry[], maxAspect = MAX_ASPECT_RATIO): CatalogueEntry[] {
  return entries.filter((entry) => hasValidSize(entry) && aspectRatio(entry) <= maxAspect);
}
