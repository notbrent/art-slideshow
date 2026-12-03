import { expect, test } from 'bun:test';

import { importRecord, type ClevelandRecord } from './cleveland';

const options = { output: { width: 3840, height: 2160 }, types: ['Painting'] };

// Field values copied from record 2020.113 of the dump.
const fishmarket: ClevelandRecord = {
  id: 74228,
  accession_number: '2020.113',
  share_license_status: 'CC0',
  title: 'Fishmarket',
  creation_date: '1902',
  type: 'Painting',
  creators: [{ description: 'Camille Pissarro (French, 1830–1903)', role: 'artist' }],
  images: {
    annotation: null,
    web: { url: 'https://openaccess-cdn.clevelandart.org/2020.113/2020.113_web.jpg', width: '900', height: '721' },
    print: { url: 'https://openaccess-cdn.clevelandart.org/2020.113/2020.113_print.jpg', width: '3400', height: '2725' },
    full: { url: 'https://openaccess-cdn.clevelandart.org/2020.113/2020.113_full.tif', width: '12504', height: '10020' },
  },
};

function withPrint(width: string, height: string): ClevelandRecord {
  return {
    ...fishmarket,
    images: { ...fishmarket.images, print: { url: 'https://example.com/print.jpg', width, height } },
  };
}

test('accepts the print JPEG of a CC0 painting', () => {
  expect(importRecord(fishmarket, options)).toEqual({
    id: '2020.113',
    source: 'cleveland',
    url: 'https://openaccess-cdn.clevelandart.org/2020.113/2020.113_print.jpg',
    width: 3400,
    height: 2725,
    title: 'Fishmarket',
    artist: 'Camille Pissarro (French, 1830–1903)',
    date: '1902',
    rights: 'CC0',
    type: 'Painting',
  });
});

test('falls back to non-artist creator roles and rejects non-https URLs', () => {
  const printmakerRecord: ClevelandRecord = {
    ...fishmarket,
    creators: [{ description: 'Albrecht Dürer (German, 1471–1528)', role: 'printmaker' }],
  };
  expect(importRecord(printmakerRecord, options)).toMatchObject({
    artist: 'Albrecht Dürer (German, 1471–1528)',
  });

  const badUrl: ClevelandRecord = {
    ...fishmarket,
    images: { print: { url: 'http://insecure.example/a.jpg', width: '3400', height: '2725' } },
  };
  expect(importRecord(badUrl, options)).toBe('no image');
});

test('accepts an image narrower than the output when its height fills the screen', () => {
  expect(importRecord(withPrint('3400', '2235'), options)).toMatchObject({ width: 3400, height: 2235 });
  expect(importRecord(withPrint('2200', '3400'), options)).toMatchObject({ width: 2200, height: 3400 });
});

test('rejects a wide image that the screen would enlarge', () => {
  expect(importRecord(withPrint('3400', '1912'), options)).toBe('too small');
});

test('rejects by rights, type and missing image', () => {
  expect(importRecord({ ...fishmarket, share_license_status: 'Copyrighted' }, options)).toBe('rights');
  expect(importRecord({ ...fishmarket, type: 'Coins' }, options)).toBe('type');
  expect(importRecord({ ...fishmarket, images: null }, options)).toBe('no image');
});

test('rejects zero/invalid dimensions and extreme aspect ratios', () => {
  const zeroDims: ClevelandRecord = {
    ...fishmarket,
    images: { print: { url: 'print.jpg', width: '0', height: '3400' } },
  };
  expect(importRecord(zeroDims, options)).toBe('no image');
  expect(importRecord(withPrint('689', '3400'), options)).toBe('aspect ratio');
});
