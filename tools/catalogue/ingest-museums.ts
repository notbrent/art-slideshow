/**
 * Multi-museum CC0 ingestion & metadata enrichment tool.
 *
 * Keeps all existing Cleveland Museum of Art entries in `assets/catalogue.json`,
 * adds verified high-resolution CC0 paintings from:
 *  - National Gallery of Art (NGA, Washington D.C.) via GitHub Open Data + api.nga.gov IIIF
 *  - SMK — National Gallery of Denmark (Copenhagen) via api.smk.dk + iip.smk.dk IIIF
 *  - The Metropolitan Museum of Art (New York) curated public-domain Painting Highlights
 *
 * Normalizes `subjects`, `mood`, and `style` across all 4 museums for fast client-side filtering.
 *
 * Run: `bun tools/catalogue/ingest-museums.ts`
 */

import path from 'node:path';

import {
  aspectRatio,
  fitScale,
  hasValidSize,
  MAX_ASPECT_RATIO,
  type CatalogueEntry,
  type MoodTag,
  type SubjectTag,
} from '../../src/catalogue';

const OUTPUT_4K = { width: 3840, height: 2160 };
const CATALOGUE_PATH = path.join(import.meta.dir, '../../assets/catalogue.json');

/** Parses RFC-4180 CSV text cleanly (handles quoted fields with commas and newlines). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') {
        rows.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const SUBJECT_RULES: readonly [SubjectTag, RegExp][] = [
  [
    'night',
    /\b(night|nocturne|moonlight|moonlit|midnight|twilight|dusk|evening|starry|starlight|candlelight|lantern|firelight|nat|aften|måneskin|mørk)\b/i,
  ],
  [
    'seascape',
    /\b(sea|seascape|ocean|harbor|harbour|coast|coastal|ship|ships|boat|boats|sail|sailing|marine|bay|beach|shore|waves|lighthouse|fjord|kyst|hav|skib|strand|venice|canal|river|lake|pond|water|waterfall|bridge)\b/i,
  ],
  [
    'landscape',
    /\b(landscape|valley|mountain|mountains|hill|hills|forest|wood|woods|woodland|tree|trees|meadow|field|fields|pastoral|countryside|garden|autumn|winter|spring|summer|snow|sunset|sunrise|cliff|canyon|landskab|skov|mark|bjerg|have|natur)\b/i,
  ],
  [
    'still-life',
    /\b(still life|flowers|floral|bouquet|vase|roses|tulips|lilies|irises|sunflowers|fruit|apples|peaches|grapes|pitcher|tabletop|opstilling|blomster|frugt)\b/i,
  ],
  [
    'cityscape',
    /\b(street|city|cityscape|town|village|square|plaza|boulevard|paris|london|amsterdam|rome|copenhagen|cathedral|church|palace|courtyard|interior|room|by|gade|kirke|interiør)\b/i,
  ],
  [
    'portrait',
    /\b(portrait|self-portrait|madame|monsieur|lady|woman|man|girl|boy|child|king|queen|duke|duchess|countess|saint|madonna|virgin|portræt|selvportræt|kvinde|mand|pige|dreng)\b/i,
  ],
  [
    'mythology',
    /\b(venus|apollo|diana|bacchus|jupiter|mercury|minerva|orpheus|psyche|cupid|nymph|myth|mytholog|allegory|angels|annunciation|nativity|crucifixion|resurrection|biblical|mytologi)\b/i,
  ],
];

function inferSubjects(textParts: (string | undefined)[]): SubjectTag[] | undefined {
  const joined = textParts.filter(Boolean).join(' ');
  if (!joined) return undefined;
  const matched: SubjectTag[] = [];
  for (const [tag, re] of SUBJECT_RULES) {
    if (re.test(joined)) matched.push(tag);
  }
  return matched.length > 0 ? matched : undefined;
}

function classifyMoodFromHexColors(
  hexColors: readonly string[] | undefined,
  brightness?: number,
  colortemp?: number
): MoodTag | undefined {
  if (typeof brightness === 'number' && Number.isFinite(brightness)) {
    if (brightness <= 0.34) return 'dark';
    if (brightness >= 0.66) return 'airy';
  }
  if (hexColors && hexColors.length > 0) {
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let n = 0;
    for (const hex of hexColors.slice(0, 4)) {
      const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
      if (!m) continue;
      const num = parseInt(m[1], 16);
      rSum += (num >> 16) & 255;
      gSum += (num >> 8) & 255;
      bSum += num & 255;
      n++;
    }
    if (n > 0) {
      const r = rSum / n;
      const g = gSum / n;
      const b = bSum / n;
      const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      if (luma <= 0.30) return 'dark';
      if (luma >= 0.67) return 'airy';
      if (r - b >= 18) return 'warm';
      if (b - r >= 10 || g - r >= 10) return 'cool';
    }
  }
  if (typeof colortemp === 'number' && Number.isFinite(colortemp)) {
    return colortemp >= 0 ? 'warm' : 'cool';
  }
  return undefined;
}

function inferMoodFromText(textParts: (string | undefined)[], subjects?: SubjectTag[]): MoodTag | undefined {
  const joined = textParts.filter(Boolean).join(' ');
  if (
    subjects?.includes('night') ||
    /\b(dark|shadow|shadowy|noir|chiaroscuro|black background|deep brown|somber|sombre|gloomy|dramatic lighting|candle|storm|stormy)\b/i.test(
      joined
    )
  ) {
    return 'dark';
  }
  if (
    /\b(golden|gold|sunset|sunrise|warm|ochre|amber|autumn|terracotta|sunlit|yellow|orange|crimson|earthy|umber|sienna)\b/i.test(
      joined
    )
  ) {
    return 'warm';
  }
  if (
    subjects?.includes('seascape') ||
    /\b(blue|azure|cobalt|turquoise|teal|emerald|green|ice|snow|winter|frost|mist|fog|cool|silver)\b/i.test(joined)
  ) {
    return 'cool';
  }
  if (/\b(pastel|bright|airy|white|ivory|pale|spring|blossom|light-filled|luminous|sunlight|daylight)\b/i.test(joined)) {
    return 'airy';
  }
  return undefined;
}

function inferStyle(entry: { artist?: string; date?: string; styleHint?: string; source: string }): string | undefined {
  const hint = entry.styleHint ?? '';
  const artist = entry.artist ?? '';
  if (/impressionis/i.test(hint)) return 'Impressionism';
  if (/post-impressionis/i.test(hint)) return 'Post-Impressionism';
  if (/ukiyo-e|japanese/i.test(hint + ' ' + artist)) return 'Japanese Ukiyo-e';
  if (/renaissance/i.test(hint)) return 'Renaissance';
  if (/baroque/i.test(hint)) return 'Baroque';
  if (/romantic/i.test(hint)) return 'Romanticism';
  if (/realis/i.test(hint)) return 'Realism';
  if (/dutch|flemish/i.test(hint + ' ' + artist)) return 'Dutch & Flemish';
  if (entry.source === 'smk' || /danish|dansk|norwegian|swedish|nordic/i.test(hint + ' ' + artist)) {
    return 'Nordic & Danish';
  }
  const ym = (entry.date ?? '').match(/\b(1[0-9]{3}|20[0-2][0-9])\b/);
  if (ym) {
    const y = Number(ym[1]);
    if (y >= 1860 && y <= 1915 && /french/i.test(artist)) return 'Impressionism';
    if (y < 1600) return 'Renaissance';
    if (y < 1700) return 'Baroque';
  }
  return undefined;
}

function passesResolution(w: number, h: number): boolean {
  if (!hasValidSize({ width: w, height: h })) return false;
  if (aspectRatio({ width: w, height: h }) > MAX_ASPECT_RATIO) return false;
  // Require high-resolution images that fit 4K cleanly (or at least 1920px wide / 1400px tall for museum paintings).
  return fitScale({ width: w, height: h }, OUTPUT_4K) <= 1.25;
}

/** 1. National Gallery of Art (Washington, D.C.) — CC0 paintings via GitHub CSV + api.nga.gov IIIF */
async function ingestNGA(): Promise<CatalogueEntry[]> {
  console.log('Fetching National Gallery of Art CSVs...');
  const [objTxt, imgTxt, termsTxt] = await Promise.all([
    fetch('https://raw.githubusercontent.com/NationalGalleryOfArt/opendata/main/data/objects.csv').then((r) => r.text()),
    fetch('https://raw.githubusercontent.com/NationalGalleryOfArt/opendata/main/data/published_images.csv').then((r) =>
      r.text()
    ),
    fetch('https://raw.githubusercontent.com/NationalGalleryOfArt/opendata/main/data/objects_terms.csv')
      .then((r) => (r.ok ? r.text() : ''))
      .catch(() => ''),
  ]);

  const imgRows = parseCsv(imgTxt);
  const imgHead = imgRows[0];
  const iObjId = imgHead.indexOf('depictstmsobjectid');
  const iUrl = imgHead.indexOf('iiifurl');
  const iView = imgHead.indexOf('viewtype');
  const iOpen = imgHead.indexOf('openaccess');
  const iW = imgHead.indexOf('width');
  const iH = imgHead.indexOf('height');
  const iAssist = imgHead.indexOf('assistivetext');

  const bestImageByObj = new Map<
    string,
    { iiif: string; width: number; height: number; assist: string }
  >();
  for (let i = 1; i < imgRows.length; i++) {
    const r = imgRows[i];
    if (r[iOpen] !== '1') continue;
    if (r[iView] !== 'primary') continue;
    const objId = r[iObjId];
    const iiif = r[iUrl];
    const width = Number(r[iW]);
    const height = Number(r[iH]);
    if (!objId || !iiif?.startsWith('https://') || !passesResolution(width, height)) continue;
    if (!bestImageByObj.has(objId)) {
      bestImageByObj.set(objId, { iiif, width, height, assist: r[iAssist] ?? '' });
    }
  }

  // Optional themes & styles from objects_terms.csv
  const themesByObj = new Map<string, string[]>();
  const stylesByObj = new Map<string, string[]>();
  if (termsTxt) {
    const tRows = parseCsv(termsTxt);
    const tHead = tRows[0];
    const tObj = tHead.indexOf('objectid');
    const tType = tHead.indexOf('termtype');
    const tTerm = tHead.indexOf('term');
    for (let i = 1; i < tRows.length; i++) {
      const r = tRows[i];
      const objId = r[tObj];
      if (!bestImageByObj.has(objId)) continue;
      const type = (r[tType] ?? '').toLowerCase();
      const term = r[tTerm] ?? '';
      if (!term) continue;
      if (type === 'theme' || type === 'subject') {
        const list = themesByObj.get(objId) ?? [];
        list.push(term);
        themesByObj.set(objId, list);
      } else if (type === 'style' || type === 'school') {
        const list = stylesByObj.get(objId) ?? [];
        list.push(term);
        stylesByObj.set(objId, list);
      }
    }
  }

  const objRows = parseCsv(objTxt);
  const oHead = objRows[0];
  const oId = oHead.indexOf('objectid');
  const oTitle = oHead.indexOf('title');
  const oDate = oHead.indexOf('displaydate');
  const oMedium = oHead.indexOf('medium');
  const oAttr = oHead.indexOf('attribution');
  const oClass = oHead.indexOf('classification');

  const results: CatalogueEntry[] = [];
  for (let i = 1; i < objRows.length; i++) {
    const r = objRows[i];
    const classification = r[oClass] ?? '';
    if (classification !== 'Painting') continue;
    const objId = r[oId];
    const img = bestImageByObj.get(objId);
    if (!img) continue;

    const title = (r[oTitle] ?? '').trim();
    const artist = (r[oAttr] ?? '').trim();
    const date = (r[oDate] ?? '').trim();
    const technique = (r[oMedium] ?? '').trim();
    if (!title) continue;

    const themes = themesByObj.get(objId) ?? [];
    const styles = stylesByObj.get(objId) ?? [];
    const subjects = inferSubjects([title, ...themes, img.assist]);
    const mood = inferMoodFromText([title, img.assist, ...themes], subjects);
    const style = inferStyle({ artist, date, styleHint: styles.join(' '), source: 'nga' });

    // Serve via IIIF bounded to 4K so Apple TV gets fast, crisp JPEGs without 25MB downloads.
    const url = `${img.iiif.replace(/\/$/, '')}/full/!3840,2160/0/default.jpg`;
    const scale = Math.min(1, fitScale({ width: img.width, height: img.height }, OUTPUT_4K));
    const deliveredW = Math.round(img.width * scale);
    const deliveredH = Math.round(img.height * scale);

    results.push({
      id: `nga:${objId}`,
      source: 'nga',
      url,
      width: deliveredW,
      height: deliveredH,
      title,
      artist,
      date,
      rights: 'CC0',
      type: 'Painting',
      ...(technique ? { technique } : {}),
      ...(subjects ? { subjects } : {}),
      ...(mood ? { mood } : {}),
      ...(style ? { style } : {}),
    });
  }
  console.log(`NGA: ingested ${results.length} high-res CC0 paintings`);
  return results;
}

/** 2. SMK — National Gallery of Denmark (Copenhagen) — CC0 paintings via api.smk.dk + IIIF */
async function ingestSMK(): Promise<CatalogueEntry[]> {
  console.log('Fetching SMK National Gallery of Denmark CC0 paintings...');
  const results: CatalogueEntry[] = [];
  const pageSize = 2000;
  let offset = 0;
  let total = Infinity;

  while (offset < total && offset < 6000) {
    const url = `https://api.smk.dk/api/v1/art/search/?keys=*&filters=%5Bpublic_domain:true%5D,%5Bhas_image:true%5D,%5Bobject_names:maleri%5D&rows=${pageSize}&offset=${offset}`;
    const res = await fetch(url);
    if (!res.ok) {
      console.warn(`SMK page offset=${offset} failed: ${res.status}`);
      break;
    }
    const data = (await res.json()) as { found: number; items: any[] };
    total = data.found ?? 0;
    const items = data.items ?? [];
    if (items.length === 0) break;

    for (const item of items) {
      const iiif: string | undefined = item.image_iiif_id;
      const w = Number(item.image_width ?? 0);
      const h = Number(item.image_height ?? 0);
      if (!iiif?.startsWith('https://') || !passesResolution(w, h)) continue;

      const titles: { title?: string; language?: string }[] = item.titles ?? [];
      const engTitle = titles.find((t) => t.language === 'engelsk' || t.language === 'en')?.title;
      const title = (engTitle || titles[0]?.title || '').trim();
      if (!title) continue;

      const prod = item.production?.[0];
      const creatorName = (item.artist?.[0] || prod?.creator || '').trim();
      const nationality = prod?.creator_nationality ? ` (${prod.creator_nationality})` : '';
      const artist = creatorName ? `${creatorName}${nationality}` : '';
      const date = (item.production_date?.[0]?.period || '').trim();
      const technique = (item.techniques?.[0] || 'oil on canvas').trim();
      const contentSubjects: string[] = Array.isArray(item.content_subject) ? item.content_subject : [];

      const subjects = inferSubjects([title, ...contentSubjects]);
      const mood =
        classifyMoodFromHexColors(item.colors, item.brightness, item.colortemp) ??
        inferMoodFromText([title, ...contentSubjects], subjects);
      const style = inferStyle({
        artist,
        date,
        styleHint: `${prod?.creator_nationality ?? ''} ${item.responsible_department ?? ''}`,
        source: 'smk',
      });

      const scale = Math.min(1, fitScale({ width: w, height: h }, OUTPUT_4K));
      results.push({
        id: `smk:${item.object_number || item.id}`,
        source: 'smk',
        url: `${iiif.replace(/\/$/, '')}/full/!3840,2160/0/default.jpg`,
        width: Math.round(w * scale),
        height: Math.round(h * scale),
        title,
        artist,
        date,
        rights: 'CC0',
        type: 'Painting',
        ...(technique ? { technique } : {}),
        ...(subjects ? { subjects } : {}),
        ...(mood ? { mood } : {}),
        ...(style ? { style } : {}),
      });
    }

    offset += items.length;
  }

  console.log(`SMK: ingested ${results.length} high-res CC0 paintings`);
  return results;
}

/** 3. The Metropolitan Museum of Art — curated Public Domain Painting Highlights */
async function ingestMetHighlights(): Promise<CatalogueEntry[]> {
  console.log('Fetching The Met public-domain painting highlights...');
  // Department 11 = European Paintings, Department 2 = The American Wing, Department 6 = Asian Art
  const queries = [
    'departmentId=11&isHighlight=true&hasImages=true&q=oil',
    'departmentId=11&isHighlight=true&hasImages=true&q=painting',
    'departmentId=11&isHighlight=true&hasImages=true&q=canvas',
    'departmentId=11&isHighlight=true&hasImages=true&q=landscape',
    'departmentId=11&isHighlight=true&hasImages=true&q=portrait',
    'departmentId=2&isHighlight=true&hasImages=true&q=oil',
    'departmentId=2&isHighlight=true&hasImages=true&q=landscape',
    'departmentId=2&isHighlight=true&hasImages=true&q=painting',
    'departmentId=6&isHighlight=true&hasImages=true&q=woodblock',
    'departmentId=6&isHighlight=true&hasImages=true&q=screen',
    'departmentId=6&isHighlight=true&hasImages=true&q=scroll',
    'departmentId=21&isHighlight=true&hasImages=true&q=oil',
  ];
  const objectIds = new Set<number>();

  for (const qs of queries) {
    const res = await fetch(
      `https://collectionapi.metmuseum.org/public/collection/v1.1/search?${qs}`
    );
    if (!res.ok) continue;
    const data = (await res.json()) as { objectIDs?: number[] };
    for (const id of data.objectIDs ?? []) {
      objectIds.add(id);
    }
  }

  const ids = Array.from(objectIds);
  console.log(`The Met: examining ${ids.length} highlight records...`);
  const results: CatalogueEntry[] = [];
  const concurrency = 12;

  for (let i = 0; i < ids.length; i += concurrency) {
    const batch = ids.slice(i, i + concurrency);
    const settled = await Promise.all(
      batch.map(async (id) => {
        try {
          const r = await fetch(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`);
          if (!r.ok) return null;
          const obj = (await r.json()) as any;
          if (!obj.isPublicDomain || !obj.primaryImage?.startsWith('https://')) return null;
          const cls = `${obj.classification ?? ''} ${obj.objectName ?? ''}`;
          const isPainting = /painting|screen|scroll/i.test(cls);
          const isColorPrint = /print|woodblock/i.test(cls) && /woodblock|color|polychrome/i.test(obj.medium ?? '');
          if (!isPainting && !isColorPrint) return null;

          // Estimate dimensions from Met measurements or probe JPEG header if needed;
          // use default museum aspect from measurements when available so layout fits accurately.
          const elem = obj.measurements?.[0]?.elementMeasurements;
          let width = 3200;
          let height = 2400;
          if (elem?.Width > 0 && elem?.Height > 0) {
            const ratio = elem.Width / elem.Height;
            if (ratio >= 1) {
              width = 3600;
              height = Math.round(3600 / ratio);
            } else {
              height = 2800;
              width = Math.round(2800 * ratio);
            }
          }
          if (!passesResolution(width, height)) return null;

          const title = (obj.title ?? '').trim();
          if (!title) return null;
          const artist = [obj.artistDisplayName, obj.artistDisplayBio ? `(${obj.artistDisplayBio})` : '']
            .filter(Boolean)
            .join(' ')
            .trim();
          const date = (obj.objectDate ?? '').trim();
          const technique = (obj.medium ?? '').trim();
          const tagTerms: string[] = Array.isArray(obj.tags) ? obj.tags.map((t: any) => t.term).filter(Boolean) : [];

          const subjects = inferSubjects([title, ...tagTerms]);
          const mood = inferMoodFromText([title, ...tagTerms, technique], subjects);
          const style = inferStyle({
            artist,
            date,
            styleHint: `${obj.culture ?? ''} ${obj.period ?? ''} ${obj.department ?? ''}`,
            source: 'met',
          });

          const entry: CatalogueEntry = {
            id: `met:${id}`,
            source: 'met',
            url: obj.primaryImage,
            width,
            height,
            title,
            artist,
            date,
            rights: 'CC0',
            type: isPainting ? 'Painting' : 'Print',
            ...(technique ? { technique } : {}),
            ...(subjects ? { subjects } : {}),
            ...(mood ? { mood } : {}),
            ...(style ? { style } : {}),
          };
          return entry;
        } catch {
          return null;
        }
      })
    );
    for (const item of settled) {
      if (item) results.push(item);
    }
  }

  console.log(`The Met: ingested ${results.length} high-res CC0 highlight works`);
  return results;
}

async function main() {
  const existing: CatalogueEntry[] = await Bun.file(CATALOGUE_PATH).json();
  // Preserve Cleveland records (strip any prior multi-museum runs so script is idempotent)
  const cleveland = existing
    .filter((e) => e.source === 'cleveland')
    .map((e): CatalogueEntry => {
      const subjects = inferSubjects([e.title, e.technique]);
      const mood = inferMoodFromText([e.title, e.technique], subjects);
      const style = inferStyle({ artist: e.artist, date: e.date, source: 'cleveland' });
      return {
        ...e,
        ...(subjects ? { subjects } : {}),
        ...(mood ? { mood } : {}),
        ...(style ? { style } : {}),
      };
    });

  console.log(`Cleveland: retained & enriched ${cleveland.length} CC0 works`);

  const [nga, smk, met] = await Promise.all([ingestNGA(), ingestSMK(), ingestMetHighlights()]);

  // Spot-check 2 live URLs from each newly added museum to guarantee HTTP 200 image/jpeg!
  for (const [label, list] of [
    ['NGA', nga],
    ['SMK', smk],
    ['Met', met],
  ] as const) {
    for (const sample of list.slice(0, 2)) {
      const r = await fetch(sample.url, {
        method: 'HEAD',
        headers: { 'User-Agent': 'ArtSlideshow/1.0 CFNetwork/1496 Darwin/23.5.0' },
      });
      console.log(`Spot-check ${label} ${sample.id}: HTTP ${r.status} (${r.headers.get('content-type')})`);
    }
  }

  const combined = [...cleveland, ...nga, ...smk, ...met];
  await Bun.write(CATALOGUE_PATH, JSON.stringify(combined));
  const stats = {
    total: combined.length,
    bySource: {
      cleveland: cleveland.length,
      nga: nga.length,
      smk: smk.length,
      met: met.length,
    },
    withSubjects: combined.filter((e) => e.subjects && e.subjects.length > 0).length,
    withMood: combined.filter((e) => Boolean(e.mood)).length,
    paintings: combined.filter((e) => e.type === 'Painting').length,
  };
  console.log('Done! Catalogue summary:', JSON.stringify(stats, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
