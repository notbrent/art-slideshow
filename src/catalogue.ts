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
  /** Measured mean perceived luminance (0..100) from offline thumbnail analysis. */
  luma?: number;
  /** Measured 95th-percentile highlight luminance (0..100) from offline thumbnail analysis. */
  lumaP95?: number;
  /** Dominant, secondary, and accent hex colors `[dom, sec, acc]` from offline pixel analysis. */
  palette?: [string, string, string];
  /** Vertical focal-point anchor (0..1, 0 = top, 1 = bottom) so 16:9 Fill crops preserve faces/horizons. */
  focalY?: number;
};

export function museumDisplayName(source: string): string {
  return MUSEUM_FULL_NAMES[source] ?? 'Public Domain Collection';
}

/** Returns the official public museum webpage URL for an artwork (used for QR "Send to Phone"). */
export function getMuseumWebUrl(entry: CatalogueEntry): string {
  if (entry.source === 'cleveland') {
    return `https://www.clevelandart.org/art/${encodeURIComponent(entry.id)}`;
  }
  if (entry.source === 'nga') {
    const objectId = entry.id.replace(/^nga:/, '');
    return `https://www.nga.gov/collection/art-object-page.${encodeURIComponent(objectId)}.html`;
  }
  if (entry.source === 'smk') {
    const inv = entry.id.replace(/^smk:/, '');
    return `https://open.smk.dk/en/artwork/image/${encodeURIComponent(inv)}`;
  }
  if (entry.source === 'met') {
    const objectId = entry.id.replace(/^met:/, '');
    return `https://www.metmuseum.org/art/collection/search/${encodeURIComponent(objectId)}`;
  }
  return entry.url;
}

/** Returns a lightweight thumbnail URL suitable for low-overhead Ambient Glow or quick previews. */
export function getThumbnailUrl(entry: CatalogueEntry): string {
  if (entry.source === 'nga') {
    return entry.url.replace('/full/!3840,2160/', '/full/160,/');
  }
  if (entry.source === 'smk') {
    return entry.url.replace('/full/!3840,2160/', '/full/!240,240/');
  }
  if (entry.source === 'met') {
    return entry.url.replace('/original/', '/web-large/');
  }
  if (entry.source === 'cleveland') {
    return entry.url.replace(/_print\.jpg$/i, '_web.jpg');
  }
  return entry.url;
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
