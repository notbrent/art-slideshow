import type { CatalogueEntry } from './catalogue';
import { artistKey, isDarkOledArtwork, matchesCollectionFilter, parseYear, type CuratedItem } from './curation';

export type AuthoredExhibitionId = 'water-after-dark' | 'light-and-atmosphere' | 'quiet-interiors';

export type AuthoredExhibition = {
  id: AuthoredExhibitionId;
  title: string;
  subtitle: string;
  /** Approximate finite runtime label (e.g. "20 min · 8 works"). */
  durationLabel: string;
  /** Exact interval per work in ms (always <= 5-minute OLED ceiling). */
  slideDurationMs: number;
  /** Brief opening curator's note shown as an intro toast / placard context. */
  openingNote: string;
  /** Ordered sequence of artworks resolved deterministically from the catalogue. */
  items: CuratedItem[];
};

const TARGET_WORK_COUNT = 8;

function pickDiverseOrdered(
  candidates: readonly CatalogueEntry[],
  count: number,
  sortFn: (a: CatalogueEntry, b: CatalogueEntry) => number
): CatalogueEntry[] {
  const sorted = [...candidates].sort(sortFn);
  const picked: CatalogueEntry[] = [];
  const usedArtists = new Set<string>();

  // Pass 1: unique artists, preferring cross-museum variety
  const byMuseum = new Map<string, CatalogueEntry[]>();
  for (const e of sorted) {
    const a = artistKey(e.artist) || e.id;
    if (usedArtists.has(a)) continue;
    usedArtists.add(a);
    const list = byMuseum.get(e.source) ?? [];
    list.push(e);
    byMuseum.set(e.source, list);
  }

  const museumQueues = Array.from(byMuseum.values());
  let round = 0;
  while (picked.length < count && museumQueues.some((q) => q.length > round)) {
    for (const q of museumQueues) {
      if (q[round] && picked.length < count) {
        picked.push(q[round]);
      }
    }
    round += 1;
  }

  // Pass 2: fill any remaining slots if a test catalogue is small
  if (picked.length < count) {
    const pickedIds = new Set(picked.map((p) => p.id));
    for (const e of sorted) {
      if (picked.length >= count) break;
      if (!pickedIds.has(e.id)) {
        picked.push(e);
        pickedIds.add(e.id);
      }
    }
  }

  return picked;
}

/**
 * Builds 3 curated, finite museum visits directly from the verified catalogue.
 * Each show has a deliberate arc, exact membership, a 2.5-minute slide rhythm (~20 min total),
 * and ends cleanly to pure black (releasing keep-awake) when finished.
 */
export function buildAuthoredExhibitions(
  catalogue: readonly CatalogueEntry[],
  hiddenIds: ReadonlySet<string> = new Set()
): AuthoredExhibition[] {
  const paintings = catalogue.filter(
    (e) => !hiddenIds.has(e.id) && matchesCollectionFilter(e, 'color-paintings')
  );

  // 1. Water After Dark — cross-museum nocturnal harbors, moonlit rivers, & quiet dusk seas
  const waterDarkCandidates = paintings.filter(
    (e) =>
      isDarkOledArtwork(e) &&
      (Boolean(e.subjects?.includes('seascape')) ||
        Boolean(e.subjects?.includes('night')) ||
        /\b(moon|night|harbor|harbour|sea|river|canal|venice|nocturne|twilight|evening)\b/i.test(e.title))
  );
  const waterDarkWorks = pickDiverseOrdered(
    waterDarkCandidates.length >= 4 ? waterDarkCandidates : paintings.filter(isDarkOledArtwork),
    TARGET_WORK_COUNT,
    // Progress gently from dusk (higher luma) into deep moonlight (lower luma)
    (a, b) => (b.luma ?? 35) - (a.luma ?? 35)
  );

  // 2. Light & Atmosphere — Impressionist & Nordic plein-air studies arranged across the arc of a day
  const lightCandidates = paintings.filter((e) => {
    const y = parseYear(e.date);
    const isPleinAir =
      /impressionis|nordic/i.test(e.style ?? '') ||
      /\b(Monet|Pissarro|Sisley|Turner|Homer|Krøyer|Hammershøi|Corot|Boudin|Renoir)\b/i.test(e.artist);
    return isPleinAir && (y === null || (y >= 1820 && y <= 1930)) && e.width >= e.height * 0.95;
  });
  const lightWorks = pickDiverseOrdered(
    lightCandidates.length >= 4 ? lightCandidates : paintings,
    TARGET_WORK_COUNT,
    (a, b) => (parseYear(a.date) ?? 1880) - (parseYear(b.date) ?? 1880)
  );

  // 3. Quiet Interiors — candlelit rooms, Dutch & Danish domestic stillness, and floral tables
  const interiorCandidates = paintings.filter(
    (e) =>
      Boolean(e.subjects?.includes('still-life')) ||
      /\b(interior|room|table|window|candle|still life|flowers|vase|studio|courtyard|interiør)\b/i.test(e.title)
  );
  const interiorWorks = pickDiverseOrdered(
    interiorCandidates.length >= 4 ? interiorCandidates : paintings,
    TARGET_WORK_COUNT,
    (a, b) => (a.luma ?? 45) - (b.luma ?? 45)
  );

  return [
    {
      id: 'water-after-dark',
      title: 'Water After Dark',
      subtitle: 'Moonlit harbors, dusk canals, and quiet nocturnal reflections',
      durationLabel: `${Math.round((waterDarkWorks.length * 2.5))} min · ${waterDarkWorks.length} works`,
      slideDurationMs: 2.5 * 60 * 1000,
      openingNote: 'A finite 20-minute twilight visit · fades cleanly to black at close',
      items: waterDarkWorks.map((entry, idx) => ({
        entry,
        roomTitle: `Water After Dark · ${idx + 1} of ${waterDarkWorks.length}`,
      })),
    },
    {
      id: 'light-and-atmosphere',
      title: 'Light & Atmosphere',
      subtitle: 'Plein-air skies and Impressionist color across the arc of the day',
      durationLabel: `${Math.round((lightWorks.length * 2.5))} min · ${lightWorks.length} works`,
      slideDurationMs: 2.5 * 60 * 1000,
      openingNote: 'A chronological plein-air sequence · fades cleanly to black at close',
      items: lightWorks.map((entry, idx) => ({
        entry,
        roomTitle: `Light & Atmosphere · ${idx + 1} of ${lightWorks.length}`,
      })),
    },
    {
      id: 'quiet-interiors',
      title: 'Quiet Interiors',
      subtitle: 'Domestic stillness, window light, and intimate museum still lifes',
      durationLabel: `${Math.round((interiorWorks.length * 2.5))} min · ${interiorWorks.length} works`,
      slideDurationMs: 2.5 * 60 * 1000,
      openingNote: 'A calm chamber exhibition · fades cleanly to black at close',
      items: interiorWorks.map((entry, idx) => ({
        entry,
        roomTitle: `Quiet Interiors · ${idx + 1} of ${interiorWorks.length}`,
      })),
    },
  ];
}
