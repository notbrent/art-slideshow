import { fitScale, type Size } from './catalogue';
import { placement, type Placement } from './session';

export type FrameMode =
  | 'dark-gallery'
  | 'gilded-museum'
  | 'warm-wood'
  | 'double-mat'
  | 'museum-wall'
  | 'floating'
  | 'floating-wood'
  | 'daytime-mat'
  | 'minimal';

export const FRAME_MODES: readonly FrameMode[] = [
  'dark-gallery',
  'gilded-museum',
  'warm-wood',
  'double-mat',
  'museum-wall',
  'floating',
  'floating-wood',
  'daytime-mat',
  'minimal',
];

export const FRAME_MODE_LABELS: Record<FrameMode, string> = {
  'dark-gallery': 'Dark Gallery',
  'gilded-museum': 'Gilded Museum',
  'warm-wood': 'Warm Hardwood',
  'double-mat': 'Double Mat',
  'museum-wall': 'Gallery Wall',
  floating: 'Floating Dark',
  'floating-wood': 'Floating Wood & Gold',
  'daytime-mat': 'Daytime Mat',
  minimal: 'Minimal Black',
};

export function nextFrameMode(current: FrameMode): FrameMode {
  const idx = FRAME_MODES.indexOf(current);
  return FRAME_MODES[(idx + 1) % FRAME_MODES.length];
}

export function previousFrameMode(current: FrameMode): FrameMode {
  const idx = FRAME_MODES.indexOf(current);
  const safeIdx = idx < 0 ? 0 : idx;
  return FRAME_MODES[(safeIdx - 1 + FRAME_MODES.length) % FRAME_MODES.length];
}

export type FrameStyle = {
  id: string;
  /** Outer 45° mitered molding colors (overhead gallery lighting: top brightest, bottom deepest). */
  frameTop: string;
  frameSides: string;
  frameBottom: string;
  /** Optional thin metallic/carved outer molding step highlight for gilded and hardwood frames. */
  outerLip?: string;
  /** Subtle inner rabbet / step between frame molding and mat board. */
  fillet: string;
  /** Archival passe-partout mat fill color. */
  mat: string;
  /** Optional contrasting inner accent mat (conservation double mat slip). */
  innerMat?: string;
  /** Optional gallery wall color behind floating framed works (defaults to pure `#000` black). */
  wallColor?: string;
  /** 45° beveled paper-core cutout colors around the artwork window. */
  bevelShadow: string;
  bevelHighlight: string;
};

/**
 * Low-luminance museum dark-gallery palettes (default for OLED TVs).
 * Keeps average picture level low, avoids bright perimeter lines, and shifts subtly across slides.
 */
export const DARK_FRAME_STYLES: readonly FrameStyle[] = [
  {
    id: 'obsidian-charcoal',
    frameTop: '#262523',
    frameSides: '#1c1b19',
    frameBottom: '#121110',
    fillet: '#312f2c',
    mat: '#22211f',
    bevelShadow: '#121110',
    bevelHighlight: '#3d3a36',
  },
  {
    id: 'bronze-umber',
    frameTop: '#332b24',
    frameSides: '#251f1a',
    frameBottom: '#181410',
    fillet: '#42382e',
    mat: '#26221e',
    bevelShadow: '#15120f',
    bevelHighlight: '#463f38',
  },
  {
    id: 'slate-midnight',
    frameTop: '#262b31',
    frameSides: '#1d2126',
    frameBottom: '#13161a',
    fillet: '#343a42',
    mat: '#1f2329',
    bevelShadow: '#111418',
    bevelHighlight: '#3a414b',
  },
  {
    id: 'smoked-olive',
    frameTop: '#292c27',
    frameSides: '#1f221d',
    frameBottom: '#141613',
    fillet: '#363a33',
    mat: '#222520',
    bevelShadow: '#121411',
    bevelHighlight: '#3d423a',
  },
];

/**
 * Burnished antique gold, aged brass, and Florentine gilt moldings over rich museum velvet mats.
 */
export const GILDED_FRAME_STYLES: readonly FrameStyle[] = [
  {
    id: 'antique-gold-charcoal',
    frameTop: '#a9894c',
    frameSides: '#7e6331',
    frameBottom: '#4b391a',
    outerLip: '#c7a96b',
    fillet: '#b69454',
    mat: '#22201e',
    bevelShadow: '#12100e',
    bevelHighlight: '#6e5c3b',
  },
  {
    id: 'burnished-brass-forest',
    frameTop: '#9c7d45',
    frameSides: '#71592d',
    frameBottom: '#423217',
    outerLip: '#ba9a5e',
    fillet: '#a6874d',
    mat: '#1b2620',
    bevelShadow: '#0f1612',
    bevelHighlight: '#5f563a',
  },
  {
    id: 'champagne-gilt-navy',
    frameTop: '#b09a6b',
    frameSides: '#84714a',
    frameBottom: '#4f4229',
    outerLip: '#cab687',
    fillet: '#b8a06e',
    mat: '#1a202c',
    bevelShadow: '#0f131b',
    bevelHighlight: '#69624e',
  },
  {
    id: 'florentine-bronze-espresso',
    frameTop: '#8f6c42',
    frameSides: '#674b2b',
    frameBottom: '#3c2916',
    outerLip: '#ab8556',
    fillet: '#9d794b',
    mat: '#261d18',
    bevelShadow: '#150f0c',
    bevelHighlight: '#68513c',
  },
];

/**
 * Natural gallery hardwood moldings (walnut, smoked oak, mahogany, teak) over soft warm linen mats.
 */
export const WARM_WOOD_FRAME_STYLES: readonly FrameStyle[] = [
  {
    id: 'american-walnut',
    frameTop: '#6b4d36',
    frameSides: '#4e3725',
    frameBottom: '#2f1f14',
    outerLip: '#826146',
    fillet: '#3b291c',
    mat: '#b8afa0',
    bevelShadow: '#887f72',
    bevelHighlight: '#d3cbbd',
  },
  {
    id: 'natural-oak',
    frameTop: '#8a6f4e',
    frameSides: '#6b5439',
    frameBottom: '#453522',
    outerLip: '#a18460',
    fillet: '#52402b',
    mat: '#c2bab0',
    bevelShadow: '#91897f',
    bevelHighlight: '#dad3ca',
  },
  {
    id: 'cherry-mahogany',
    frameTop: '#69392d',
    frameSides: '#4d271e',
    frameBottom: '#2e1610',
    outerLip: '#814a3b',
    fillet: '#7c5c3e',
    mat: '#b5ab9c',
    bevelShadow: '#857c6f',
    bevelHighlight: '#cfc6b8',
  },
  {
    id: 'smoked-teak',
    frameTop: '#59483b',
    frameSides: '#403329',
    frameBottom: '#261e17',
    outerLip: '#705c4c',
    fillet: '#8c7450',
    mat: '#aba498',
    bevelShadow: '#7d776d',
    bevelHighlight: '#c7c1b6',
  },
];

/**
 * Museum conservation double passe-partout mats with a contrasting inner accent slip.
 */
export const DOUBLE_MAT_FRAME_STYLES: readonly FrameStyle[] = [
  {
    id: 'walnut-ivory-gilt',
    frameTop: '#5c422f',
    frameSides: '#422e20',
    frameBottom: '#261a11',
    outerLip: '#74563f',
    fillet: '#8f7443',
    mat: '#beb5a5',
    innerMat: '#3a342c',
    bevelShadow: '#1e1b16',
    bevelHighlight: '#d8d0c2',
  },
  {
    id: 'ebony-charcoal-cream',
    frameTop: '#2e2e31',
    frameSides: '#1f1f22',
    frameBottom: '#121214',
    outerLip: '#424247',
    fillet: '#47474c',
    mat: '#29292c',
    innerMat: '#b8b0a1',
    bevelShadow: '#7b7469',
    bevelHighlight: '#d4cdc0',
  },
  {
    id: 'slate-stone-ochre',
    frameTop: '#313840',
    frameSides: '#22282e',
    frameBottom: '#14181c',
    outerLip: '#46505b',
    fillet: '#525d68',
    mat: '#9ea2a6',
    innerMat: '#2b3036',
    bevelShadow: '#171a1e',
    bevelHighlight: '#bcc0c4',
  },
  {
    id: 'mahogany-linen-sage',
    frameTop: '#5e3429',
    frameSides: '#44241c',
    frameBottom: '#29140f',
    outerLip: '#774538',
    fillet: '#765c3d',
    mat: '#b8b1a3',
    innerMat: '#4b5247',
    bevelShadow: '#2b3028',
    bevelHighlight: '#d1cabe',
  },
];

/**
 * Floating framed artwork hanging on a softly lit dark museum gallery wall.
 */
export const MUSEUM_WALL_FRAME_STYLES: readonly FrameStyle[] = [
  {
    id: 'charcoal-wall-walnut',
    wallColor: '#171615',
    frameTop: '#664a34',
    frameSides: '#4b3524',
    frameBottom: '#2e1f14',
    outerLip: '#7e5e44',
    fillet: '#8c7246',
    mat: '#c2b9a8',
    bevelShadow: '#8e8677',
    bevelHighlight: '#dad2c4',
  },
  {
    id: 'prussian-wall-gilt',
    wallColor: '#131921',
    frameTop: '#9c7f47',
    frameSides: '#735b30',
    frameBottom: '#45351a',
    outerLip: '#ba9b5d',
    fillet: '#a6874d',
    mat: '#23262b',
    bevelShadow: '#121417',
    bevelHighlight: '#5d5542',
  },
  {
    id: 'umber-wall-ebony',
    wallColor: '#1b1714',
    frameTop: '#32302e',
    frameSides: '#232120',
    frameBottom: '#141312',
    outerLip: '#454340',
    fillet: '#4d4a46',
    mat: '#bdb5a7',
    bevelShadow: '#8b8477',
    bevelHighlight: '#d6cfc2',
  },
  {
    id: 'sage-wall-oak',
    wallColor: '#161b18',
    frameTop: '#7d6447',
    frameSides: '#5e4a33',
    frameBottom: '#3b2d1e',
    outerLip: '#947858',
    fillet: '#4a3a27',
    mat: '#b9b2a4',
    bevelShadow: '#888276',
    bevelHighlight: '#d2cbbd',
  },
];

/**
 * Floating hardwood & gilded-brass frames on a pure `#000` OLED black surround.
 */
export const FLOATING_WOOD_FRAME_STYLES: readonly FrameStyle[] = [
  {
    id: 'floating-walnut-cream',
    frameTop: '#6b4d36',
    frameSides: '#4e3725',
    frameBottom: '#2f1f14',
    outerLip: '#826146',
    fillet: '#3b291c',
    mat: '#bfb6a6',
    bevelShadow: '#8c8476',
    bevelHighlight: '#d7cfc1',
  },
  {
    id: 'floating-antique-gold',
    frameTop: '#a6874a',
    frameSides: '#7b6130',
    frameBottom: '#493719',
    outerLip: '#c4a668',
    fillet: '#b29050',
    mat: '#23211e',
    bevelShadow: '#12110f',
    bevelHighlight: '#6b5a39',
  },
  {
    id: 'floating-natural-oak',
    frameTop: '#876c4c',
    frameSides: '#685237',
    frameBottom: '#423321',
    outerLip: '#9e815d',
    fillet: '#4f3e2a',
    mat: '#c4bcb0',
    bevelShadow: '#938b80',
    bevelHighlight: '#dcd5ca',
  },
  {
    id: 'floating-ebony-ivory',
    frameTop: '#333336',
    frameSides: '#232326',
    frameBottom: '#141417',
    outerLip: '#48484d',
    fillet: '#4f4f55',
    mat: '#c2bbb0',
    bevelShadow: '#908a80',
    bevelHighlight: '#dad4ca',
  },
];

/**
 * Opt-in lighter archival paper mat palettes for bright daytime rooms.
 */
export const DAYTIME_FRAME_STYLES: readonly FrameStyle[] = [
  {
    id: 'walnut-parchment',
    frameTop: '#4e3a2b',
    frameSides: '#3a2a1e',
    frameBottom: '#261b12',
    fillet: '#5e4c35',
    mat: '#c4bba9',
    bevelShadow: '#938a7a',
    bevelHighlight: '#ddd6c8',
  },
  {
    id: 'ebony-linen',
    frameTop: '#303033',
    frameSides: '#212124',
    frameBottom: '#141416',
    fillet: '#3f3f44',
    mat: '#bab4a8',
    bevelShadow: '#8c867c',
    bevelHighlight: '#d4cfc4',
  },
  {
    id: 'oak-stone',
    frameTop: '#544435',
    frameSides: '#403327',
    frameBottom: '#2c221a',
    fillet: '#2a2119',
    mat: '#aaa296',
    bevelShadow: '#7f786e',
    bevelHighlight: '#c6bfb4',
  },
  {
    id: 'espresso-sage',
    frameTop: '#402a23',
    frameSides: '#2f1e19',
    frameBottom: '#1e1310',
    fillet: '#574036',
    mat: '#969b90',
    bevelShadow: '#6c7067',
    bevelHighlight: '#b3b8ae',
  },
];

const MODE_STYLE_POOLS: Record<Exclude<FrameMode, 'minimal'>, readonly FrameStyle[]> = {
  'dark-gallery': DARK_FRAME_STYLES,
  'gilded-museum': GILDED_FRAME_STYLES,
  'warm-wood': WARM_WOOD_FRAME_STYLES,
  'double-mat': DOUBLE_MAT_FRAME_STYLES,
  'museum-wall': MUSEUM_WALL_FRAME_STYLES,
  floating: DARK_FRAME_STYLES,
  'floating-wood': FLOATING_WOOD_FRAME_STYLES,
  'daytime-mat': DAYTIME_FRAME_STYLES,
};

/**
 * Minimum fraction of the screen's aspect ratio an artwork must fill to be considered
 * full-bleed 16:9.
 */
export const FULL_SCREEN_FILL_THRESHOLD = 0.94;

export type FrameMetrics = {
  /** Outer molded picture-frame border thickness in screen units. */
  frameWidth: number;
  /** Thin inner fillet step thickness in screen units. */
  filletWidth: number;
  /** Optional contrasting inner mat slip thickness (double-mat mode). */
  innerMatWidth: number;
  /** 45° beveled mat-opening cut width around the artwork in screen units. */
  bevelWidth: number;
};

export type ArtworkLayout =
  | { kind: 'minimal'; placement: Placement }
  | { kind: 'full-frame'; placement: Placement; metrics: FrameMetrics; style: FrameStyle }
  | { kind: 'floating'; outerRect: Placement; artworkRect: Placement; metrics: FrameMetrics; style: FrameStyle };

/** Returns true when fitting `image` into `screen` leaves less than ~6% empty margin. */
export function isFullScreenArtwork(image: Size, screen: Size): boolean {
  const scale = Math.min(1, fitScale(image, screen));
  const widthRatio = (image.width * scale) / screen.width;
  const heightRatio = (image.height * scale) / screen.height;
  return widthRatio >= FULL_SCREEN_FILL_THRESHOLD && heightRatio >= FULL_SCREEN_FILL_THRESHOLD;
}

/** Picks a frame style from the mode's palette, avoiding repeating `previousId` when possible. */
export function pickFrameStyle(
  mode: FrameMode,
  previousId?: string,
  random: () => number = Math.random
): FrameStyle {
  const source = mode === 'minimal' ? DARK_FRAME_STYLES : MODE_STYLE_POOLS[mode];
  const candidates = previousId ? source.filter((s) => s.id !== previousId) : source;
  const pool = candidates.length > 0 ? candidates : source;
  const index = Math.min(pool.length - 1, Math.floor(random() * pool.length));
  return pool[index];
}

function isFloatingMode(mode: FrameMode): boolean {
  return mode === 'floating' || mode === 'floating-wood' || mode === 'museum-wall';
}

/**
 * Computes how an artwork is laid out on `screen` under the chosen `FrameMode`.
 *
 * - `minimal` shows edge-to-edge on pure black.
 * - Full-screen framed modes (`dark-gallery`, `gilded-museum`, `warm-wood`, `double-mat`, `daytime-mat`)
 *   fill the 16:9 screen with a museum frame + passe-partout mat, varying frame width subtly per slide so
 *   border seams do not wear identical OLED pixels.
 * - Floating modes (`floating`, `floating-wood`, `museum-wall`) draw a compact framed+matted object sized
 *   around the artwork (~88–90% screen height) on pure black or a soft dark museum wall, with ±3% OLED jitter.
 */
export function computeArtworkLayout(
  image: Size,
  screen: Size,
  options: { mode?: FrameMode; previousStyleId?: string; isPainting?: boolean; random?: () => number } = {}
): ArtworkLayout {
  const mode = options.mode ?? 'dark-gallery';
  const random = options.random ?? Math.random;
  const isPainting = options.isPainting ?? false;

  if (mode === 'minimal') {
    return {
      kind: 'minimal',
      placement: placement(image, screen, random),
    };
  }

  const shortSide = Math.min(screen.width, screen.height);
  const style = pickFrameStyle(mode, options.previousStyleId, random);

  if (isFloatingMode(mode)) {
    const frameWidth = Math.max(
      12,
      Math.round(shortSide * ((mode === 'floating-wood' || mode === 'museum-wall' ? 0.028 : 0.022) + random() * 0.006))
    );
    const filletWidth = Math.max(2, Math.round(shortSide * 0.004));
    const bevelWidth = isPainting && mode === 'floating' ? 0 : Math.max(2, Math.round(shortSide * 0.004));
    // Paintings in dark floating mode get a tight canvas liner; gallery-wall / wood frames get a generous mat.
    const matBand =
      mode === 'floating' && isPainting
        ? Math.max(6, Math.round(shortSide * 0.012))
        : isPainting
          ? Math.max(18, Math.round(shortSide * 0.036))
          : Math.max(24, Math.round(shortSide * 0.052));
    const surround = frameWidth + filletWidth + matBand + bevelWidth;

    const maxScale = mode === 'museum-wall' ? 0.86 : 0.9;
    const maxOuterWidth = Math.max(1, screen.width * maxScale);
    const maxOuterHeight = Math.max(1, screen.height * maxScale);
    const maxArtWidth = Math.max(1, maxOuterWidth - surround * 2);
    const maxArtHeight = Math.max(1, maxOuterHeight - surround * 2);

    const artFitted = Math.min(1, fitScale(image, { width: maxArtWidth, height: maxArtHeight }));
    const artScale = artFitted * (0.94 + random() * 0.06);
    const artWidth = image.width * artScale;
    const artHeight = image.height * artScale;

    const outerSize = { width: artWidth + surround * 2, height: artHeight + surround * 2 };
    // Place the entire floating frame near center with ±3% OLED jitter.
    const centerX = Math.max(0, (screen.width - outerSize.width) / 2);
    const centerY = Math.max(0, (screen.height - outerSize.height) / 2);
    const maxShiftX = Math.min(centerX, screen.width * 0.03);
    const maxShiftY = Math.min(centerY, screen.height * 0.03);
    const outerLeft = centerX + (random() * 2 - 1) * maxShiftX;
    const outerTop = centerY + (random() * 2 - 1) * maxShiftY;

    return {
      kind: 'floating',
      outerRect: {
        left: outerLeft,
        top: outerTop,
        width: outerSize.width,
        height: outerSize.height,
      },
      artworkRect: {
        left: surround,
        top: surround,
        width: artWidth,
        height: artHeight,
      },
      metrics: { frameWidth, filletWidth, innerMatWidth: 0, bevelWidth },
      style,
    };
  }

  // Full-screen museum frame with subtle per-slide frame-width variation
  // so frame/fillet seams shift across OLED pixels instead of sitting at one fixed perimeter.
  const baseFrameRatio = mode === 'gilded-museum' || mode === 'warm-wood' ? 0.03 : 0.022;
  const frameWidth = Math.max(10, Math.round(shortSide * (baseFrameRatio + random() * 0.012)));
  const filletWidth = Math.max(2, Math.round(shortSide * (mode === 'gilded-museum' ? 0.0055 : 0.0035)));
  const innerMatWidth = mode === 'double-mat' ? Math.max(10, Math.round(shortSide * 0.016)) : 0;
  const bevelWidth = isPainting ? Math.max(2, Math.round(shortSide * 0.003)) : Math.max(2, Math.round(shortSide * 0.004));
  const minMatMargin = isPainting
    ? Math.max(18, Math.round(shortSide * 0.038))
    : Math.max(22, Math.round(shortSide * 0.056));
  const totalInset = frameWidth + filletWidth + minMatMargin + innerMatWidth + bevelWidth;

  const apertureWidth = Math.max(1, screen.width - totalInset * 2);
  const apertureHeight = Math.max(1, screen.height - totalInset * 2);
  const inner = placement(image, { width: apertureWidth, height: apertureHeight }, random);

  return {
    kind: 'full-frame',
    placement: {
      left: totalInset + inner.left,
      top: totalInset + inner.top,
      width: inner.width,
      height: inner.height,
    },
    metrics: { frameWidth, filletWidth, innerMatWidth, bevelWidth },
    style,
  };
}
