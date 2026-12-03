import { fitScale, type Size } from './catalogue';
import { placement, type Placement } from './session';

export type FrameMode = 'dark-gallery' | 'floating' | 'minimal' | 'daytime-mat';

export const FRAME_MODES: readonly FrameMode[] = ['dark-gallery', 'floating', 'minimal', 'daytime-mat'];

export const FRAME_MODE_LABELS: Record<FrameMode, string> = {
  'dark-gallery': 'Dark Gallery',
  floating: 'Floating Frame',
  minimal: 'Minimal Black',
  'daytime-mat': 'Daytime Mat',
};

export function nextFrameMode(current: FrameMode): FrameMode {
  const idx = FRAME_MODES.indexOf(current);
  return FRAME_MODES[(idx + 1) % FRAME_MODES.length];
}

export type FrameStyle = {
  id: string;
  /** Outer 45° mitered molding colors (overhead gallery lighting: top brightest, bottom deepest). */
  frameTop: string;
  frameSides: string;
  frameBottom: string;
  /** Subtle inner rabbet / step between frame molding and mat board (low-contrast for OLED). */
  fillet: string;
  /** Archival passe-partout mat fill color. */
  mat: string;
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

/**
 * Minimum fraction of the screen's aspect ratio an artwork must fill to be shown
 * full-bleed without a frame.
 */
export const FULL_SCREEN_FILL_THRESHOLD = 0.94;

export type FrameMetrics = {
  /** Outer molded picture-frame border thickness in screen units. */
  frameWidth: number;
  /** Thin inner fillet step thickness in screen units. */
  filletWidth: number;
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
  const source = mode === 'daytime-mat' ? DAYTIME_FRAME_STYLES : DARK_FRAME_STYLES;
  const candidates = previousId ? source.filter((s) => s.id !== previousId) : source;
  const pool = candidates.length > 0 ? candidates : source;
  const index = Math.min(pool.length - 1, Math.floor(random() * pool.length));
  return pool[index];
}

/**
 * Computes how an artwork is laid out on `screen` under the chosen `FrameMode`.
 *
 * - Full-screen (near 16:9) works or `minimal` mode show edge-to-edge on pure black.
 * - `dark-gallery` / `daytime-mat` fill the 16:9 screen with a museum frame + passe-partout mat,
 *   varying frame width subtly (±22%) per slide so border seams do not wear identical OLED pixels.
 * - `floating` draws a compact framed+matted object sized tightly around the artwork (~88% screen height)
 *   on pure black, jittering the entire framed object each slide.
 */
export function computeArtworkLayout(
  image: Size,
  screen: Size,
  options: { mode?: FrameMode; previousStyleId?: string; isPainting?: boolean; random?: () => number } = {}
): ArtworkLayout {
  const mode = options.mode ?? 'dark-gallery';
  const random = options.random ?? Math.random;
  const isPainting = options.isPainting ?? false;

  if (mode === 'minimal' || isFullScreenArtwork(image, screen)) {
    return {
      kind: 'minimal',
      placement: placement(image, screen, random),
    };
  }

  const shortSide = Math.min(screen.width, screen.height);
  const style = pickFrameStyle(mode, options.previousStyleId, random);

  if (mode === 'floating') {
    const frameWidth = Math.max(10, Math.round(shortSide * (0.022 + random() * 0.006)));
    const filletWidth = Math.max(2, Math.round(shortSide * 0.0035));
    const bevelWidth = isPainting ? 0 : Math.max(2, Math.round(shortSide * 0.004));
    // Paintings get a tight canvas liner; prints & drawings get a wider paper mat band.
    const matBand = isPainting
      ? Math.max(6, Math.round(shortSide * 0.012))
      : Math.max(20, Math.round(shortSide * 0.048));
    const surround = frameWidth + filletWidth + matBand + bevelWidth;

    const maxOuterWidth = Math.max(1, screen.width * 0.9);
    const maxOuterHeight = Math.max(1, screen.height * 0.9);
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
      metrics: { frameWidth, filletWidth, bevelWidth },
      style,
    };
  }

  // Full-screen museum frame ('dark-gallery' or 'daytime-mat') with subtle per-slide frame-width variation
  // so frame/fillet seams shift across OLED pixels instead of sitting at one fixed perimeter.
  const frameWidth = Math.max(10, Math.round(shortSide * (0.022 + random() * 0.012)));
  const filletWidth = Math.max(2, Math.round(shortSide * 0.0035));
  const bevelWidth = isPainting ? Math.max(2, Math.round(shortSide * 0.003)) : Math.max(2, Math.round(shortSide * 0.004));
  const minMatMargin = isPainting
    ? Math.max(16, Math.round(shortSide * 0.036))
    : Math.max(20, Math.round(shortSide * 0.056));
  const totalInset = frameWidth + filletWidth + minMatMargin + bevelWidth;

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
    metrics: { frameWidth, filletWidth, bevelWidth },
    style,
  };
}
