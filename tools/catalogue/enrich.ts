// Enriches assets/catalogue.json with `type` and `technique` from the Cleveland Museum of Art
// Open Access API so the app can accurately weight and filter paintings vs prints/drawings.
//
//   bun tools/catalogue/enrich.ts

import path from 'node:path';

import type { CatalogueEntry } from '../../src/catalogue';

type ApiArtwork = {
  id: number;
  accession_number: string;
  type?: string | null;
  technique?: string | null;
};

const API_BASE = 'https://openaccess-api.clevelandart.org/api/artworks/';
const PAGE_SIZE = 1000;
const TYPES = ['Painting', 'Drawing', 'Print', 'Photograph'] as const;

async function fetchAllForType(type: string): Promise<ApiArtwork[]> {
  const firstUrl = `${API_BASE}?cc0=1&has_image=1&type=${encodeURIComponent(type)}&limit=${PAGE_SIZE}&skip=0&fields=id,accession_number,type,technique`;
  const firstRes = await fetch(firstUrl);
  if (!firstRes.ok) throw new Error(`HTTP ${firstRes.status} for ${type}`);
  const firstJson = (await firstRes.json()) as { info: { total: number }; data: ApiArtwork[] };
  const total = firstJson.info.total;
  const results: ApiArtwork[] = [...firstJson.data];

  const skips: number[] = [];
  for (let skip = PAGE_SIZE; skip < total; skip += PAGE_SIZE) {
    skips.push(skip);
  }

  // Fetch remaining pages in small concurrent batches.
  for (let i = 0; i < skips.length; i += 4) {
    const batch = skips.slice(i, i + 4);
    const pages = await Promise.all(
      batch.map(async (skip) => {
        const url = `${API_BASE}?cc0=1&has_image=1&type=${encodeURIComponent(type)}&limit=${PAGE_SIZE}&skip=${skip}&fields=id,accession_number,type,technique`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${type} skip=${skip}`);
        const json = (await res.json()) as { data: ApiArtwork[] };
        return json.data;
      })
    );
    for (const page of pages) {
      results.push(...page);
    }
  }

  console.log(`Fetched ${results.length}/${total} records for type=${type}`);
  return results;
}

const cataloguePath = path.join(import.meta.dir, '../../assets/catalogue.json');
const entries: CatalogueEntry[] = await Bun.file(cataloguePath).json();

const byId = new Map<string, { type: string; technique?: string }>();
for (const type of TYPES) {
  const records = await fetchAllForType(type);
  for (const r of records) {
    const key = r.accession_number || String(r.id);
    const meta = {
      type: r.type ?? type,
      ...(r.technique?.trim() ? { technique: r.technique.trim() } : {}),
    };
    byId.set(key, meta);
    byId.set(String(r.id), meta);
  }
}

let matched = 0;
let unmatched = 0;
const typeCounts: Record<string, number> = {};

const enriched: CatalogueEntry[] = entries.map((entry) => {
  const meta = byId.get(entry.id);
  if (meta) {
    matched += 1;
    typeCounts[meta.type] = (typeCounts[meta.type] ?? 0) + 1;
    return {
      ...entry,
      type: meta.type,
      ...(meta.technique ? { technique: meta.technique } : {}),
    };
  }
  unmatched += 1;
  return entry;
});

await Bun.write(cataloguePath, JSON.stringify(enriched));
console.log(`Enriched ${matched}/${entries.length} entries (${unmatched} unmatched):`, typeCounts);
