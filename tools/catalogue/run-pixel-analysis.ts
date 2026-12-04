import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { CatalogueEntry } from '../../src/catalogue';
import { matchesCollectionFilter } from '../../src/curation';

const CATALOGUE_PATH = path.join(import.meta.dir, '../../assets/catalogue.json');
const SWIFT_SRC = path.join(import.meta.dir, 'analyze-pixels.swift');
const TMP_DIR = path.join(os.tmpdir(), 'art-slideshow-pixel-analysis');
fs.mkdirSync(TMP_DIR, { recursive: true });
const BIN_PATH = path.join(TMP_DIR, 'analyze-pixels');
const INPUT_PATH = path.join(TMP_DIR, 'input.json');
const OUTPUT_PATH = path.join(TMP_DIR, 'output.json');

function thumbnailUrlFor(entry: CatalogueEntry): string | null {
  if (entry.source === 'nga') {
    return entry.url.replace('/full/!3840,2160/', '/full/64,/');
  }
  if (entry.source === 'met') {
    return entry.url.replace('/original/', '/web-large/');
  }
  if (entry.source === 'cleveland') {
    return entry.url.replace(/_print\.jpg$/i, '_web.jpg');
  }
  if (entry.source === 'smk') {
    return entry.url.replace('/full/!3840,2160/', '/full/!160,160/');
  }
  return entry.url;
}

const catalogue = JSON.parse(fs.readFileSync(CATALOGUE_PATH, 'utf8')) as CatalogueEntry[];

// Analyze all color paintings (excluding SMK if its IIIF origin is down, though we can probe 1 first)
let smkReachable = false;
try {
  const smkSample = catalogue.find((e) => e.source === 'smk');
  if (smkSample) {
    const res = await fetch(thumbnailUrlFor(smkSample)!, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(4000),
    });
    smkReachable = res.status === 200;
  }
} catch {
  smkReachable = false;
}
console.log(`SMK IIIF reachable: ${smkReachable}`);

const targets = catalogue
  .filter((e) => {
    if (!matchesCollectionFilter(e, 'color-paintings')) return false;
    if (e.source === 'smk' && !smkReachable) return false;
    return true;
  })
  .map((e) => ({
    id: e.id,
    url: thumbnailUrlFor(e)!,
    isPortrait: e.height > e.width * 1.05,
  }));

console.log(`Compiling Swift pixel analyzer for ${targets.length} paintings...`);
const compile = spawnSync('swiftc', ['-O', SWIFT_SRC, '-o', BIN_PATH], { stdio: 'inherit' });
if (compile.status !== 0) {
  process.exit(compile.status ?? 1);
}

fs.writeFileSync(INPUT_PATH, JSON.stringify(targets));
console.log(`Running Swift pixel analyzer on ${targets.length} thumbnails...`);
const run = spawnSync(BIN_PATH, [INPUT_PATH, OUTPUT_PATH], { stdio: 'inherit' });
if (run.status !== 0) {
  process.exit(run.status ?? 1);
}

type PixelStat = {
  id: string;
  luma: number;
  lumaP95: number;
  palette: [string, string, string];
  focalY: number;
};

const stats = JSON.parse(fs.readFileSync(OUTPUT_PATH, 'utf8')) as PixelStat[];
const byId = new Map(stats.map((s) => [s.id, s]));

let updated = 0;
for (const entry of catalogue) {
  const s = byId.get(entry.id);
  if (!s) continue;
  entry.luma = s.luma;
  entry.lumaP95 = s.lumaP95;
  entry.palette = s.palette;
  entry.focalY = s.focalY;
  // Refine mood using measured pixel luminance when available
  if (s.luma <= 30 && s.lumaP95 <= 68) {
    entry.mood = 'dark';
  } else if (s.luma >= 66) {
    entry.mood = 'airy';
  }
  updated++;
}

fs.writeFileSync(CATALOGUE_PATH, JSON.stringify(catalogue));
console.log(`Merged pixel stats into ${updated}/${catalogue.length} catalogue entries.`);
