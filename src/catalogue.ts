/** One artwork image the app can show. The app reads nothing else about a museum. */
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
};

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
