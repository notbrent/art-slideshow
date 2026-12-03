// Builds assets/catalogue.json from the Cleveland Museum of Art open access dump.
//
//   bun tools/catalogue/build.ts <data.json> [--dry-run] [--output 3840x2160] [--types Painting,Drawing,Print]
//
// Get data.json from https://github.com/ClevelandMuseumArt/openaccess (git LFS).

import { parseArgs } from 'node:util';
import path from 'node:path';

import { MAX_ASPECT_RATIO, type CatalogueEntry } from '../../src/catalogue';
import { importRecord, type ClevelandRecord } from './cleveland';

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  allowPositionals: true,
  options: {
    'dry-run': { type: 'boolean', default: false },
    output: { type: 'string', default: '3840x2160' },
    types: { type: 'string', default: 'Painting,Drawing,Print' },
    'max-aspect': { type: 'string', default: String(MAX_ASPECT_RATIO) },
  },
});

const dumpPath = positionals[0];
const [width, height] = values.output.split('x').map(Number);
const maxAspect = Number(values['max-aspect']);
if (!dumpPath || !width || !height || !Number.isFinite(maxAspect) || maxAspect <= 1) {
  console.error(
    'Usage: bun tools/catalogue/build.ts <data.json> [--dry-run] [--output WxH] [--types A,B] [--max-aspect N]'
  );
  process.exit(1);
}
const options = { output: { width, height }, types: values.types.split(','), maxAspect };

console.log(`Reading ${dumpPath}`);
const records: ClevelandRecord[] = await Bun.file(dumpPath).json();

const entries: CatalogueEntry[] = [];
const rejected: Record<string, number> = {};
const acceptedByType: Record<string, number> = {};
for (const record of records) {
  const result = importRecord(record, options);
  if (typeof result === 'string') {
    rejected[result] = (rejected[result] ?? 0) + 1;
  } else {
    entries.push(result);
    acceptedByType[record.type] = (acceptedByType[record.type] ?? 0) + 1;
  }
}

console.log(`Output ${width}x${height}, types ${options.types.join(', ')}`);
console.log(`Examined ${records.length}`);
console.log('Rejected', rejected);
console.log(`Accepted ${entries.length}`, acceptedByType);

if (values['dry-run']) {
  console.log('Dry run: no file written.');
} else {
  const target = path.join(import.meta.dir, '../../assets/catalogue.json');
  await Bun.write(target, JSON.stringify(entries));
  console.log(`Wrote ${target}`);
}
