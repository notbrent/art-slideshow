import {
  aspectRatio,
  fitScale,
  hasValidSize,
  MAX_ASPECT_RATIO,
  type CatalogueEntry,
  type Size,
} from '../../src/catalogue';

/** The fields this importer reads from a record of the Cleveland Museum of Art open access dump. */
export type ClevelandRecord = {
  id: number;
  accession_number: string;
  share_license_status: string;
  title: string | null;
  creation_date: string | null;
  type: string;
  technique?: string | null;
  creators?: { description: string | null; role: string | null }[] | null;
  images?: Record<string, { url: string; width: string; height: string } | null> | null;
};

export type Rejection = 'rights' | 'type' | 'no image' | 'too small' | 'aspect ratio';

/** JPEG renditions, smallest first. The `full` rendition is an uncompressed TIFF and is not used. */
const RENDITIONS = ['web', 'print'];
const PREFERRED_CREATOR_ROLES = ['artist', 'painter', 'printmaker', 'draughtsman', 'maker'];

function pickCreator(creators: ClevelandRecord['creators']): string {
  if (!creators || creators.length === 0) return '';
  for (const role of PREFERRED_CREATOR_ROLES) {
    const match = creators.find((c) => c.role?.toLowerCase() === role && c.description?.trim());
    if (match?.description) return match.description.trim();
  }
  const fallback = creators.find((c) => c.description?.trim());
  return fallback?.description?.trim() ?? '';
}

function isValidImageUrl(url: string | undefined): url is string {
  return typeof url === 'string' && /^https:\/\/\S+$/i.test(url);
}

export function importRecord(
  record: ClevelandRecord,
  options: { output: Size; types: string[]; maxAspect?: number }
): CatalogueEntry | Rejection {
  if (record.share_license_status !== 'CC0') return 'rights';
  if (!options.types.includes(record.type)) return 'type';

  const renditions = RENDITIONS.map((name) => record.images?.[name]).filter((r) => r != null);
  if (renditions.length === 0) return 'no image';

  const maxAspect = options.maxAspect ?? MAX_ASPECT_RATIO;
  let sawValidRendition = false;
  let rejectedForAspect = false;

  for (const rendition of renditions) {
    if (!isValidImageUrl(rendition.url)) continue;
    const size = { width: Number(rendition.width), height: Number(rendition.height) };
    if (!hasValidSize(size)) continue;
    sawValidRendition = true;
    if (fitScale(size, options.output) <= 1) {
      if (aspectRatio(size) > maxAspect) {
        rejectedForAspect = true;
        continue;
      }
      return {
        id: record.accession_number || String(record.id),
        source: 'cleveland',
        url: rendition.url,
        ...size,
        title: record.title ?? '',
        artist: pickCreator(record.creators),
        date: record.creation_date ?? '',
        rights: 'CC0',
        type: record.type,
        ...(record.technique?.trim() ? { technique: record.technique.trim() } : {}),
      };
    }
  }
  if (!sawValidRendition) return 'no image';
  return rejectedForAspect ? 'aspect ratio' : 'too small';
}
