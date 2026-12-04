import { getMuseumWebUrl, type CatalogueEntry } from './catalogue';

export type MuseumCuratorNote = {
  summary: string;
  provenance?: string;
  dimensions?: string;
  webUrl: string;
};

const noteCache = new Map<string, MuseumCuratorNote>();

function cleanText(raw: unknown, maxLen = 280): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return undefined;
  if (cleaned.length <= maxLen) return cleaned;
  const cut = cleaned.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${lastSpace > 120 ? cut.slice(0, lastSpace) : cut}…`;
}

/**
 * Lazily fetches official curator wall notes when the viewer opens the placard/info card,
 * keeping `assets/catalogue.json` compact while adding authentic museum context on demand.
 */
export async function fetchMuseumCuratorNote(
  entry: CatalogueEntry,
  signal?: AbortSignal
): Promise<MuseumCuratorNote> {
  const cached = noteCache.get(entry.id);
  if (cached) return cached;

  const webUrl = getMuseumWebUrl(entry);
  const fallbackSummary = [entry.technique, entry.style, entry.date].filter(Boolean).join(' · ');

  try {
    if (entry.source === 'cleveland') {
      const res = await fetch(
        `https://openaccess-api.clevelandart.org/api/artworks/${encodeURIComponent(entry.id)}`,
        { signal }
      );
      if (res.ok) {
        const json = (await res.json()) as { data?: Record<string, unknown> };
        const d = json.data;
        const summary =
          cleanText(d?.wall_description) ??
          cleanText(d?.did_you_know) ??
          cleanText(d?.description) ??
          fallbackSummary;
        const note: MuseumCuratorNote = {
          summary: summary || fallbackSummary,
          dimensions: cleanText(d?.measurements, 80),
          provenance: cleanText(d?.creditline, 110),
          webUrl,
        };
        noteCache.set(entry.id, note);
        return note;
      }
    } else if (entry.source === 'met') {
      const objectId = entry.id.replace(/^met:/, '');
      const res = await fetch(
        `https://collectionapi.metmuseum.org/public/collection/v1/objects/${encodeURIComponent(objectId)}`,
        { signal }
      );
      if (res.ok) {
        const d = (await res.json()) as Record<string, unknown>;
        const parts = [
          cleanText(d.department, 60),
          cleanText(d.medium, 90),
          cleanText(d.culture, 50),
          cleanText(d.creditLine, 110),
        ].filter(Boolean);
        const note: MuseumCuratorNote = {
          summary: parts.join(' · ') || fallbackSummary,
          dimensions: cleanText(d.dimensions, 80),
          webUrl: typeof d.objectURL === 'string' && d.objectURL ? d.objectURL : webUrl,
        };
        noteCache.set(entry.id, note);
        return note;
      }
    } else if (entry.source === 'smk') {
      const inv = entry.id.replace(/^smk:/, '');
      const res = await fetch(
        `https://api.smk.dk/api/v1/art/?object_number=${encodeURIComponent(inv)}`,
        { signal }
      );
      if (res.ok) {
        const json = (await res.json()) as { items?: Record<string, unknown>[] };
        const d = json.items?.[0];
        const notes = Array.isArray(d?.notes) ? d.notes : [];
        const summary = cleanText(notes[0]) ?? fallbackSummary;
        const note: MuseumCuratorNote = {
          summary: summary || fallbackSummary,
          webUrl,
        };
        noteCache.set(entry.id, note);
        return note;
      }
    }
  } catch {
    // Graceful offline / timeout fallback
  }

  const fallback: MuseumCuratorNote = {
    summary: fallbackSummary || 'Public domain museum masterpiece',
    webUrl,
  };
  noteCache.set(entry.id, fallback);
  return fallback;
}
