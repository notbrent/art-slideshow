import { fitScale, type Size } from './catalogue';
import { placement, type Placement } from './session';

export type FrameMode =
  | 'obsidian-mat'
  | 'warm-museum-mat'
  | 'shadow-box'
  | 'double-mat'
  | 'gallery-wall'
  | 'slim-gallery'
  | 'floating-canvas'
  | 'full-bleed';

export const FRAME_MODES: readonly FrameMode[] = [
  'obsidian-mat',
  'warm-museum-mat',
  'shadow-box',
  'double-mat',
  'gallery-wall',
  'slim-gallery',
  'floating-canvas',
  'full-bleed',
];

export const FRAME_MODE_LABELS: Record<FrameMode, string> = {
  'obsidian-mat': 'Obsidian Mat',
  'warm-museum-mat': 'Warm Museum Mat',
  'shadow-box': 'Shadow Box',
  'double-mat': 'Double Mat',
  'gallery-wall': 'Gallery Wall',
  'slim-gallery': 'Slim Gallery Frame',
  'floating-canvas': 'Floating on Black',
  'full-bleed': 'Full Bleed',
};

/** Maps legacy saved frame mode IDs cleanly onto the modern architectural styles. */
export const LEGACY_FRAME_MODE_MAP: Record<string, FrameMode> = {
  'dark-gallery': 'obsidian-mat',
  'gilded-museum': 'double-mat',
  'warm-wood': 'warm-museum-mat',
  'museum-wall': 'gallery-wall',
  floating: 'floating-canvas',
  'floating-wood': 'slim-gallery',
  'daytime-mat': 'warm-museum-mat',
  minimal: 'full-bleed',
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

export type MatStyle = {
  id: string;
  /** Primary archival cotton-rag mat or gallery wall fill color. */
  matColor: string;
  /** Subtle tactile paper-grain overlay opacity (0..1). */
  grainOpacity: number;
  /** Subtle overhead gallery spotlight vignette opacity (0..1). */
  vignetteOpacity: number;
  /** Crisp 1px architectural inner cut line around the artwork opening. */
  cutLineColor: string;
  /** Recessed shadow depth cast by the mat onto the artwork. */
  recessDepth: 'subtle' | 'deep';
  /** Optional contrasting flat inner mat slip color (double-mat mode). */
  innerMatColor?: string;
  /** Optional thin hairline divider between outer mat and inner mat slip. */
  innerMatLineColor?: string;
  /** Optional flat architectural gallery rail color (slim-gallery mode — uniform, zero fake 45° miters). */
  railColor?: string;
  /** Optional surrounding gallery wall color for floating/wall layouts (defaults to pure `#000` black). */
  wallColor?: string;
};

/** Deep matte OLED-friendly archival charcoal & museum dark mats. */
export const OBSIDIAN_MAT_STYLES: readonly MatStyle[] = [
  {
    id: 'obsidian-charcoal',
    matColor: '#1b1a19',
    grainOpacity: 0.34,
    vignetteOpacity: 0.72,
    cutLineColor: 'rgba(255, 255, 255, 0.08)',
    recessDepth: 'subtle',
  },
  {
    id: 'warm-graphite',
    matColor: '#211f1d',
    grainOpacity: 0.34,
    vignetteOpacity: 0.72,
    cutLineColor: 'rgba(255, 248, 236, 0.08)',
    recessDepth: 'subtle',
  },
  {
    id: 'midnight-slate',
    matColor: '#191d22',
    grainOpacity: 0.32,
    vignetteOpacity: 0.74,
    cutLineColor: 'rgba(230, 240, 255, 0.08)',
    recessDepth: 'subtle',
  },
  {
    id: 'deep-umber',
    matColor: '#1f1b18',
    grainOpacity: 0.34,
    vignetteOpacity: 0.74,
    cutLineColor: 'rgba(255, 244, 228, 0.08)',
    recessDepth: 'subtle',
  },
];

/** Samsung-The-Frame-inspired archival cotton-rag museum paper mats (zero fake outer border). */
export const WARM_MUSEUM_MAT_STYLES: readonly MatStyle[] = [
  {
    id: 'antique-ivory',
    matColor: '#d6cfc2',
    grainOpacity: 0.52,
    vignetteOpacity: 0.55,
    cutLineColor: 'rgba(52, 46, 38, 0.24)',
    recessDepth: 'subtle',
  },
  {
    id: 'warm-linen',
    matColor: '#cbc3b4',
    grainOpacity: 0.55,
    vignetteOpacity: 0.58,
    cutLineColor: 'rgba(48, 42, 35, 0.24)',
    recessDepth: 'subtle',
  },
  {
    id: 'gallery-stone',
    matColor: '#c2bdb4',
    grainOpacity: 0.5,
    vignetteOpacity: 0.58,
    cutLineColor: 'rgba(42, 40, 38, 0.24)',
    recessDepth: 'subtle',
  },
  {
    id: 'soft-parchment',
    matColor: '#dfd8cb',
    grainOpacity: 0.48,
    vignetteOpacity: 0.52,
    cutLineColor: 'rgba(56, 50, 42, 0.22)',
    recessDepth: 'subtle',
  },
];

/** Deep sculptural shadow-box mats — real depth from architectural recess shadow, zero cartoon borders. */
export const SHADOW_BOX_STYLES: readonly MatStyle[] = [
  {
    id: 'shadow-warm-stone',
    matColor: '#bcb6aa',
    grainOpacity: 0.52,
    vignetteOpacity: 0.68,
    cutLineColor: 'rgba(35, 32, 28, 0.32)',
    recessDepth: 'deep',
  },
  {
    id: 'shadow-gallery-charcoal',
    matColor: '#252423',
    grainOpacity: 0.38,
    vignetteOpacity: 0.82,
    cutLineColor: 'rgba(255, 255, 255, 0.10)',
    recessDepth: 'deep',
  },
  {
    id: 'shadow-oatmeal',
    matColor: '#cec7ba',
    grainOpacity: 0.5,
    vignetteOpacity: 0.65,
    cutLineColor: 'rgba(40, 36, 30, 0.28)',
    recessDepth: 'deep',
  },
  {
    id: 'shadow-slate',
    matColor: '#292e34',
    grainOpacity: 0.36,
    vignetteOpacity: 0.82,
    cutLineColor: 'rgba(235, 242, 255, 0.10)',
    recessDepth: 'deep',
  },
];

/** Contemporary conservation double passe-partout mats (flat crisp inner slip, zero 90s bevels). */
export const DOUBLE_MAT_STYLES: readonly MatStyle[] = [
  {
    id: 'ivory-charcoal-slip',
    matColor: '#cfc8ba',
    innerMatColor: '#2c2a27',
    innerMatLineColor: 'rgba(0, 0, 0, 0.22)',
    grainOpacity: 0.5,
    vignetteOpacity: 0.58,
    cutLineColor: 'rgba(255, 255, 255, 0.10)',
    recessDepth: 'deep',
  },
  {
    id: 'obsidian-parchment-slip',
    matColor: '#1f1e1d',
    innerMatColor: '#c9c1b2',
    innerMatLineColor: 'rgba(255, 255, 255, 0.14)',
    grainOpacity: 0.35,
    vignetteOpacity: 0.72,
    cutLineColor: 'rgba(38, 34, 28, 0.28)',
    recessDepth: 'deep',
  },
  {
    id: 'stone-sage-slip',
    matColor: '#c4beb3',
    innerMatColor: '#3f463d',
    innerMatLineColor: 'rgba(0, 0, 0, 0.20)',
    grainOpacity: 0.5,
    vignetteOpacity: 0.58,
    cutLineColor: 'rgba(255, 255, 255, 0.08)',
    recessDepth: 'deep',
  },
  {
    id: 'slate-cream-slip',
    matColor: '#23282e',
    innerMatColor: '#bfb8aa',
    innerMatLineColor: 'rgba(255, 255, 255, 0.12)',
    grainOpacity: 0.34,
    vignetteOpacity: 0.74,
    cutLineColor: 'rgba(38, 36, 32, 0.26)',
    recessDepth: 'deep',
  },
];

/** Frameless stretched canvas hanging directly on a softly spotlighted dark architectural gallery wall. */
export const GALLERY_WALL_STYLES: readonly MatStyle[] = [
  {
    id: 'matte-charcoal-wall',
    wallColor: '#171615',
    matColor: '#171615',
    grainOpacity: 0.28,
    vignetteOpacity: 0.88,
    cutLineColor: 'rgba(255, 255, 255, 0.09)',
    recessDepth: 'subtle',
  },
  {
    id: 'prussian-gallery-wall',
    wallColor: '#131921',
    matColor: '#131921',
    grainOpacity: 0.26,
    vignetteOpacity: 0.9,
    cutLineColor: 'rgba(235, 242, 255, 0.09)',
    recessDepth: 'subtle',
  },
  {
    id: 'warm-umber-wall',
    wallColor: '#1c1815',
    matColor: '#1c1815',
    grainOpacity: 0.28,
    vignetteOpacity: 0.88,
    cutLineColor: 'rgba(255, 246, 232, 0.09)',
    recessDepth: 'subtle',
  },
  {
    id: 'museum-sage-wall',
    wallColor: '#161b18',
    matColor: '#161b18',
    grainOpacity: 0.26,
    vignetteOpacity: 0.88,
    cutLineColor: 'rgba(235, 245, 238, 0.09)',
    recessDepth: 'subtle',
  },
];

/** Modern MoMA-style ultra-slim flat matte gallery rail framing a textured warm archival mat on a dark wall. */
export const SLIM_GALLERY_STYLES: readonly MatStyle[] = [
  {
    id: 'matte-ebony-ivory',
    wallColor: '#141312',
    railColor: '#181819',
    matColor: '#d2cabd',
    grainOpacity: 0.48,
    vignetteOpacity: 0.78,
    cutLineColor: 'rgba(42, 38, 32, 0.24)',
    recessDepth: 'deep',
  },
  {
    id: 'matte-walnut-linen',
    wallColor: '#161412',
    railColor: '#3d2c20',
    matColor: '#cbc3b4',
    grainOpacity: 0.48,
    vignetteOpacity: 0.78,
    cutLineColor: 'rgba(42, 38, 32, 0.24)',
    recessDepth: 'deep',
  },
  {
    id: 'brushed-bronze-charcoal',
    wallColor: '#121213',
    railColor: '#5c4b32',
    matColor: '#21201e',
    grainOpacity: 0.34,
    vignetteOpacity: 0.82,
    cutLineColor: 'rgba(255, 246, 228, 0.09)',
    recessDepth: 'deep',
  },
  {
    id: 'matte-black-stone',
    wallColor: '#13161a',
    railColor: '#161718',
    matColor: '#c2bdb5',
    grainOpacity: 0.48,
    vignetteOpacity: 0.8,
    cutLineColor: 'rgba(40, 38, 36, 0.24)',
    recessDepth: 'deep',
  },
];

/** Frameless canvas floating cleanly on pure `#000` OLED black. */
export const FLOATING_CANVAS_STYLES: readonly MatStyle[] = [
  {
    id: 'pure-black-float',
    wallColor: '#000000',
    matColor: '#000000',
    grainOpacity: 0,
    vignetteOpacity: 0,
    cutLineColor: 'rgba(255, 255, 255, 0.08)',
    recessDepth: 'subtle',
  },
];

const MODE_STYLE_POOLS: Record<Exclude<FrameMode, 'full-bleed'>, readonly MatStyle[]> = {
  'obsidian-mat': OBSIDIAN_MAT_STYLES,
  'warm-museum-mat': WARM_MUSEUM_MAT_STYLES,
  'shadow-box': SHADOW_BOX_STYLES,
  'double-mat': DOUBLE_MAT_STYLES,
  'gallery-wall': GALLERY_WALL_STYLES,
  'slim-gallery': SLIM_GALLERY_STYLES,
  'floating-canvas': FLOATING_CANVAS_STYLES,
};

/**
 * Minimum fraction of the screen's aspect ratio an artwork must fill to be considered full-bleed 16:9.
 */
export const FULL_SCREEN_FILL_THRESHOLD = 0.94;

export type ArtworkLayout =
  | { kind: 'full-bleed'; placement: Placement }
  | {
      kind: 'mat';
      placement: Placement;
      innerMatWidth: number;
      style: MatStyle;
    }
  | {
      kind: 'wall-canvas';
      canvasRect: Placement;
      style: MatStyle;
    }
  | {
      kind: 'slim-frame';
      outerRect: Placement;
      artworkRect: Placement;
      railWidth: number;
      style: MatStyle;
    };

/** Returns true when fitting `image` into `screen` leaves less than ~6% empty margin. */
export function isFullScreenArtwork(image: Size, screen: Size): boolean {
  const scale = Math.min(1, fitScale(image, screen));
  const widthRatio = (image.width * scale) / screen.width;
  const heightRatio = (image.height * scale) / screen.height;
  return widthRatio >= FULL_SCREEN_FILL_THRESHOLD && heightRatio >= FULL_SCREEN_FILL_THRESHOLD;
}

/** Picks a style from the mode's palette, avoiding repeating `previousId` when possible. */
export function pickFrameStyle(
  mode: FrameMode,
  previousId?: string,
  random: () => number = Math.random
): MatStyle {
  const source = mode === 'full-bleed' ? OBSIDIAN_MAT_STYLES : MODE_STYLE_POOLS[mode];
  const candidates = previousId ? source.filter((s) => s.id !== previousId) : source;
  const pool = candidates.length > 0 ? candidates : source;
  const index = Math.min(pool.length - 1, Math.floor(random() * pool.length));
  return pool[index];
}

/**
 * Computes an architectural, museum-authentic layout for `image` on `screen`.
 * Avoids fake 3D beveled borders in favor of real mat proportions, paper grain,
 * overhead gallery light falloff, and physical recess/drop shadows.
 */
export function computeArtworkLayout(
  image: Size,
  screen: Size,
  options: { mode?: FrameMode; previousStyleId?: string; isPainting?: boolean; random?: () => number } = {}
): ArtworkLayout {
  const mode = options.mode ?? 'obsidian-mat';
  const random = options.random ?? Math.random;
  const isPainting = options.isPainting ?? false;

  if (mode === 'full-bleed') {
    return {
      kind: 'full-bleed',
      placement: placement(image, screen, random),
    };
  }

  const shortSide = Math.min(screen.width, screen.height);
  const style = pickFrameStyle(mode, options.previousStyleId, random);

  if (mode === 'gallery-wall' || mode === 'floating-canvas') {
    const maxFraction = mode === 'gallery-wall' ? 0.82 : 0.88;
    const maxW = Math.max(1, screen.width * maxFraction);
    const maxH = Math.max(1, screen.height * maxFraction);
    const fitted = Math.min(1, fitScale(image, { width: maxW, height: maxH }));
    const scale = fitted * (0.95 + random() * 0.05);
    const artW = image.width * scale;
    const artH = image.height * scale;
    const centerX = Math.max(0, (screen.width - artW) / 2);
    const centerY = Math.max(0, (screen.height - artH) / 2);
    const maxShiftX = Math.min(centerX, screen.width * 0.025);
    const maxShiftY = Math.min(centerY, screen.height * 0.025);
    return {
      kind: 'wall-canvas',
      canvasRect: {
        left: centerX + (random() * 2 - 1) * maxShiftX,
        top: centerY + (random() * 2 - 1) * maxShiftY,
        width: artW,
        height: artH,
      },
      style,
    };
  }

  if (mode === 'slim-gallery') {
    const railWidth = Math.max(6, Math.round(shortSide * 0.0085));
    const matBand = isPainting
      ? Math.max(24, Math.round(shortSide * 0.044))
      : Math.max(30, Math.round(shortSide * 0.058));
    const surround = railWidth + matBand;

    const maxOuterW = Math.max(1, screen.width * 0.86);
    const maxOuterH = Math.max(1, screen.height * 0.86);
    const maxArtW = Math.max(1, maxOuterW - surround * 2);
    const maxArtH = Math.max(1, maxOuterH - surround * 2);

    const fitted = Math.min(1, fitScale(image, { width: maxArtW, height: maxArtH }));
    const scale = fitted * (0.95 + random() * 0.05);
    const artW = image.width * scale;
    const artH = image.height * scale;

    const outerW = artW + surround * 2;
    const outerH = artH + surround * 2;
    const centerX = Math.max(0, (screen.width - outerW) / 2);
    const centerY = Math.max(0, (screen.height - outerH) / 2);
    const maxShiftX = Math.min(centerX, screen.width * 0.025);
    const maxShiftY = Math.min(centerY, screen.height * 0.025);

    return {
      kind: 'slim-frame',
      outerRect: {
        left: centerX + (random() * 2 - 1) * maxShiftX,
        top: centerY + (random() * 2 - 1) * maxShiftY,
        width: outerW,
        height: outerH,
      },
      artworkRect: {
        left: surround,
        top: surround,
        width: artW,
        height: artH,
      },
      railWidth,
      style,
    };
  }

  // Full-bleed archival mat modes ('obsidian-mat', 'warm-museum-mat', 'shadow-box', 'double-mat')
  // Vary mat inset gently per slide so aperture seams shift subtly across OLED pixels.
  const baseMarginRatio = mode === 'shadow-box' ? 0.088 : isPainting ? 0.068 : 0.082;
  const matMargin = Math.max(36, Math.round(shortSide * (baseMarginRatio + random() * 0.014)));
  const innerMatWidth = mode === 'double-mat' ? Math.max(10, Math.round(shortSide * 0.015)) : 0;
  const totalInset = matMargin + innerMatWidth;

  const apertureWidth = Math.max(1, screen.width - totalInset * 2);
  const apertureHeight = Math.max(1, screen.height - totalInset * 2);
  const inner = placement(image, { width: apertureWidth, height: apertureHeight }, random);

  return {
    kind: 'mat',
    placement: {
      left: totalInset + inner.left,
      top: totalInset + inner.top,
      width: inner.width,
      height: inner.height,
    },
    innerMatWidth,
    style,
  };
}
