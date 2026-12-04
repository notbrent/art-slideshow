import type { CatalogueEntry } from './catalogue';

/**
 * Bundled CC0 Cleveland Museum of Art masterpieces for instant cold launch
 * and resilient offline fallback during temporary network outages.
 */
export const STARTER_ENTRIES: readonly CatalogueEntry[] = [
  {
    id: '1916.1044',
    source: 'cleveland',
    url: 'https://openaccess-cdn.clevelandart.org/1916.1044/1916.1044_print.jpg',
    localSource: require('../assets/starter/monet-antibes.jpg'),
    width: 2400,
    height: 1707,
    title: "Gardener's House at Antibes",
    artist: 'Claude Monet (French, 1840–1926)',
    date: '1888',
    rights: 'CC0',
    type: 'Painting',
    technique: 'oil on canvas',
  },
  {
    id: '1947.209',
    source: 'cleveland',
    url: 'https://openaccess-cdn.clevelandart.org/1947.209/1947.209_print.jpg',
    localSource: require('../assets/starter/vangogh-plane-trees.jpg'),
    width: 2400,
    height: 1915,
    title: 'The Large Plane Trees (Road Menders at Saint-Rémy)',
    artist: 'Vincent van Gogh (Dutch, 1853–1890)',
    date: '1889',
    rights: 'CC0',
    type: 'Painting',
    technique: 'oil on fabric',
  },
  {
    id: '2020.113',
    source: 'cleveland',
    url: 'https://openaccess-cdn.clevelandart.org/2020.113/2020.113_print.jpg',
    localSource: require('../assets/starter/pissarro-fishmarket.jpg'),
    width: 2400,
    height: 1923,
    title: 'Fishmarket',
    artist: 'Camille Pissarro (French, 1830–1903)',
    date: '1902',
    rights: 'CC0',
    type: 'Painting',
    technique: 'oil on canvas',
  },
  {
    id: '1916.939',
    source: 'cleveland',
    url: 'https://openaccess-cdn.clevelandart.org/1916.939/1916.939_print.jpg',
    localSource: require('../assets/starter/hiroshige-yahagi.jpg'),
    width: 2400,
    height: 1580,
    title: 'Yahagi Bridge at Okazaki (Fifty-Three Stations of the Tokaido)',
    artist: 'Utagawa Hiroshige (Japanese, 1797–1858)',
    date: '1833',
    rights: 'CC0',
    type: 'Print',
    technique: 'color woodblock print',
  },
];
