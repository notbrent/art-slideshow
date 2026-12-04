import { fitScale, type Size } from './catalogue';
import { MAX_CENTER_JITTER, MIN_PLACEMENT_SCALE, placement, type Placement } from './session';

export type FrameMode =
  | 'ambient-glow'
  | 'walnut-floater'
  | 'oak-linen'
  | 'brushed-brass'
  | 'salon-wall'
  | 'obsidian-mat'
  | 'full-bleed';

export const FRAME_MODES: readonly FrameMode[] = [
  'ambient-glow',
  'walnut-floater',
  'oak-linen',
  'brushed-brass',
  'salon-wall',
  'obsidian-mat',
  'full-bleed',
];

export const FRAME_MODE_LABELS: Record<FrameMode, string> = {
  'ambient-glow': 'Ambient Glow',
  'walnut-floater': 'Walnut Floater',
  'oak-linen': 'White Oak & Linen',
  'brushed-brass': 'Brushed Brass',
  'salon-wall': 'Museum Salon Wall',
  'obsidian-mat': 'Obsidian Mat',
  'full-bleed': 'Full Screen',
};

export type ResizeMode = 'contain' | 'smart-cover' | 'cover' | 'stretch';

export const RESIZE_MODES: readonly ResizeMode[] = ['contain', 'smart-cover', 'cover', 'stretch'];

export const DEFAULT_RESIZE_MODE: ResizeMode = 'contain';

export const RESIZE_MODE_LABELS: Record<ResizeMode, string> = {
  contain: 'Fit',
  'smart-cover': 'Smart Fill',
  cover: 'Cover',
  stretch: 'Stretch',
};

export function nextResizeMode(current: ResizeMode): ResizeMode {
  const idx = RESIZE_MODES.indexOf(current);
  return RESIZE_MODES[(idx + 1) % RESIZE_MODES.length];
}

export type ImageContentFit = 'contain' | 'cover' | 'fill';
export type ImageFocalPoint = 'center' | 'upper';

/** Minimum aspect ratio (width/height) for Smart Fill to crop edge-to-edge instead of fitting whole. */
export const SMART_COVER_MIN_ASPECT = 1.15;

export function resolveResizeBehavior(
  image: Size,
  resizeMode: ResizeMode
): { contentFit: ImageContentFit; focalPoint: ImageFocalPoint; fillsAperture: boolean } {
  const aspect = image.height > 0 ? image.width / image.height : 1;
  const isPortrait = aspect < 0.95;

  if (resizeMode === 'contain') {
    return { contentFit: 'contain', focalPoint: 'center', fillsAperture: false };
  }
  if (resizeMode === 'stretch') {
    return { contentFit: 'fill', focalPoint: 'center', fillsAperture: true };
  }
  if (resizeMode === 'smart-cover') {
    if (aspect >= SMART_COVER_MIN_ASPECT) {
      return { contentFit: 'cover', focalPoint: 'center', fillsAperture: true };
    }
    return { contentFit: 'contain', focalPoint: 'center', fillsAperture: false };
  }
  // 'cover': fill edge-to-edge; bias portrait crops toward the upper third so faces stay framed.
  return {
    contentFit: 'cover',
    focalPoint: isPortrait ? 'upper' : 'center',
    fillsAperture: true,
  };
}

/** Maps legacy saved frame mode IDs cleanly onto the current curated frame collection. */
export const LEGACY_FRAME_MODE_MAP: Record<string, FrameMode> = {
  'dark-gallery': 'obsidian-mat',
  'linen-mat': 'oak-linen',
  'warm-museum-mat': 'oak-linen',
  'shadow-box': 'walnut-floater',
  'double-mat': 'oak-linen',
  'gallery-wall': 'salon-wall',
  'slim-gallery': 'brushed-brass',
  'floating-canvas': 'ambient-glow',
  'gilded-museum': 'brushed-brass',
  'warm-wood': 'walnut-floater',
  'museum-wall': 'salon-wall',
  floating: 'walnut-floater',
  'floating-wood': 'oak-linen',
  'daytime-mat': 'oak-linen',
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

export type SurfaceKind = 'paper' | 'linen';
export type RailMaterial = 'walnut' | 'oak' | 'brass';

export type MatStyle = {
  id: string;
  /** Primary archival mat or gallery wall fill color. */
  matColor: string;
  /** Surface texture family: subtle cotton-rag paper or woven Belgian linen. */
  surfaceKind: SurfaceKind;
  /** Tactile texture overlay opacity (0..1). */
  grainOpacity: number;
  /** Overhead gallery spotlight/vignette opacity (0..1). */
  vignetteOpacity: number;
  /** Whether to use the warm 3000K museum salon track spotlight cone. */
  useSalonSpotlight?: boolean;
  /** Crisp inner cut line color around the artwork opening. */
  cutLineColor: string;
  /** Optional 8-ply conservation bevel core colors (light lower/right catch + shaded upper/left cut). */
  bevelCoreLight?: string;
  bevelCoreShadow?: string;
  /** Recessed shadow depth cast by the mat onto the artwork. */
  recessDepth: 'subtle' | 'deep';
  /** Textured moulding rail material (walnut hardwood, oiled white oak, or brushed satin brass). */
  railMaterial?: RailMaterial;
  /** Surrounding gallery wall color for framed or wall-hung layouts. */
  wallColor?: string;
};

/** Deep matte OLED-friendly archival charcoal & museum dark mats. */
export const OBSIDIAN_MAT_STYLES: readonly MatStyle[] = [
  {
    id: 'obsidian-charcoal',
    matColor: '#1a1918',
    surfaceKind: 'paper',
    grainOpacity: 0.34,
    vignetteOpacity: 0.72,
    cutLineColor: 'rgba(255, 255, 255, 0.09)',
    recessDepth: 'deep',
  },
  {
    id: 'warm-graphite',
    matColor: '#211f1d',
    surfaceKind: 'paper',
    grainOpacity: 0.34,
    vignetteOpacity: 0.72,
    cutLineColor: 'rgba(255, 248, 236, 0.09)',
    recessDepth: 'deep',
  },
  {
    id: 'midnight-slate',
    matColor: '#181c22',
    surfaceKind: 'paper',
    grainOpacity: 0.32,
    vignetteOpacity: 0.74,
    cutLineColor: 'rgba(230, 240, 255, 0.09)',
    recessDepth: 'deep',
  },
  {
    id: 'deep-umber',
    matColor: '#1f1b18',
    surfaceKind: 'paper',
    grainOpacity: 0.34,
    vignetteOpacity: 0.74,
    cutLineColor: 'rgba(255, 244, 228, 0.09)',
    recessDepth: 'deep',
  },
];

/** Contemporary gallery American Walnut floater frames with a genuine recessed black shadow gap. */
export const WALNUT_FLOATER_STYLES: readonly MatStyle[] = [
  {
    id: 'walnut-on-warm-plaster',
    wallColor: '#1e1c1a',
    matColor: '#090807',
    railMaterial: 'walnut',
    surfaceKind: 'paper',
    grainOpacity: 0.28,
    vignetteOpacity: 0.85,
    useSalonSpotlight: true,
    cutLineColor: 'rgba(255, 246, 230, 0.10)',
    recessDepth: 'deep',
  },
  {
    id: 'walnut-on-gallery-stone',
    wallColor: '#262421',
    matColor: '#080807',
    railMaterial: 'walnut',
    surfaceKind: 'paper',
    grainOpacity: 0.30,
    vignetteOpacity: 0.82,
    useSalonSpotlight: true,
    cutLineColor: 'rgba(255, 246, 230, 0.10)',
    recessDepth: 'deep',
  },
  {
    id: 'walnut-on-deep-charcoal',
    wallColor: '#151413',
    matColor: '#060606',
    railMaterial: 'walnut',
    surfaceKind: 'paper',
    grainOpacity: 0.24,
    vignetteOpacity: 0.82,
    useSalonSpotlight: true,
    cutLineColor: 'rgba(255, 246, 230, 0.10)',
    recessDepth: 'deep',
  },
];

/** Scandinavian oiled White Oak hardwood frames paired with woven Belgian linen mats & 8-ply bevel cuts. */
export const OAK_LINEN_STYLES: readonly MatStyle[] = [
  {
    id: 'oak-warm-linen',
    wallColor: '#1d1b19',
    matColor: '#d7cfc1',
    railMaterial: 'oak',
    surfaceKind: 'linen',
    grainOpacity: 0.56,
    vignetteOpacity: 0.78,
    useSalonSpotlight: true,
    cutLineColor: 'rgba(48, 42, 34, 0.28)',
    bevelCoreLight: '#efeae0',
    bevelCoreShadow: '#9e9586',
    recessDepth: 'deep',
  },
  {
    id: 'oak-antique-ivory',
    wallColor: '#21201e',
    matColor: '#e0d9cc',
    railMaterial: 'oak',
    surfaceKind: 'linen',
    grainOpacity: 0.52,
    vignetteOpacity: 0.76,
    useSalonSpotlight: true,
    cutLineColor: 'rgba(52, 46, 38, 0.26)',
    bevelCoreLight: '#f4efe6',
    bevelCoreShadow: '#a8a092',
    recessDepth: 'deep',
  },
  {
    id: 'oak-flax-oatmeal',
    wallColor: '#191a1c',
    matColor: '#ccc3b3',
    railMaterial: 'oak',
    surfaceKind: 'linen',
    grainOpacity: 0.58,
    vignetteOpacity: 0.80,
    useSalonSpotlight: true,
    cutLineColor: 'rgba(44, 38, 30, 0.28)',
    bevelCoreLight: '#e9e2d6',
    bevelCoreShadow: '#92897a',
    recessDepth: 'deep',
  },
];

/** Architectural slim Brushed Satin Brass gallery mouldings with archival conservation mats. */
export const BRUSHED_BRASS_STYLES: readonly MatStyle[] = [
  {
    id: 'brass-obsidian-mat',
    wallColor: '#131314',
    matColor: '#1d1c1b',
    railMaterial: 'brass',
    surfaceKind: 'paper',
    grainOpacity: 0.36,
    vignetteOpacity: 0.82,
    useSalonSpotlight: true,
    cutLineColor: 'rgba(220, 198, 152, 0.24)',
    bevelCoreLight: '#4e483d',
    bevelCoreShadow: '#0d0c0b',
    recessDepth: 'deep',
  },
  {
    id: 'brass-ivory-linen',
    wallColor: '#171615',
    matColor: '#d9d2c4',
    railMaterial: 'brass',
    surfaceKind: 'linen',
    grainOpacity: 0.50,
    vignetteOpacity: 0.80,
    useSalonSpotlight: true,
    cutLineColor: 'rgba(54, 46, 34, 0.26)',
    bevelCoreLight: '#f1ece2',
    bevelCoreShadow: '#a19889',
    recessDepth: 'deep',
  },
  {
    id: 'brass-prussian-mat',
    wallColor: '#11151b',
    matColor: '#1a212b',
    railMaterial: 'brass',
    surfaceKind: 'paper',
    grainOpacity: 0.34,
    vignetteOpacity: 0.84,
    useSalonSpotlight: true,
    cutLineColor: 'rgba(218, 198, 158, 0.22)',
    bevelCoreLight: '#3c4552',
    bevelCoreShadow: '#0b0e12',
    recessDepth: 'deep',
  },
];

/** National Gallery / Met heritage museum plaster walls lit by a warm overhead gallery track spotlight. */
export const SALON_WALL_STYLES: readonly MatStyle[] = [
  {
    id: 'heritage-hunter-green',
    wallColor: '#16241d',
    matColor: '#16241d',
    surfaceKind: 'paper',
    grainOpacity: 0.34,
    vignetteOpacity: 0.92,
    useSalonSpotlight: true,
    cutLineColor: 'rgba(235, 244, 238, 0.12)',
    recessDepth: 'subtle',
  },
  {
    id: 'prussian-salon-blue',
    wallColor: '#131d2a',
    matColor: '#131d2a',
    surfaceKind: 'paper',
    grainOpacity: 0.32,
    vignetteOpacity: 0.92,
    useSalonSpotlight: true,
    cutLineColor: 'rgba(232, 240, 255, 0.12)',
    recessDepth: 'subtle',
  },
  {
    id: 'venetian-oxblood',
    wallColor: '#2a1518',
    matColor: '#2a1518',
    surfaceKind: 'paper',
    grainOpacity: 0.34,
    vignetteOpacity: 0.92,
    useSalonSpotlight: true,
    cutLineColor: 'rgba(255, 236, 232, 0.12)',
    recessDepth: 'subtle',
  },
  {
    id: 'museum-warm-umber',
    wallColor: '#201b17',
    matColor: '#201b17',
    surfaceKind: 'paper',
    grainOpacity: 0.34,
    vignetteOpacity: 0.90,
    useSalonSpotlight: true,
    cutLineColor: 'rgba(255, 245, 230, 0.12)',
    recessDepth: 'subtle',
  },
];

/** Soft atmospheric ambient wash derived from the artwork's own palette on OLED black. */
export const AMBIENT_GLOW_STYLES: readonly MatStyle[] = [
  {
    id: 'ambient-color-wash',
    wallColor: '#000000',
    matColor: '#000000',
    surfaceKind: 'paper',
    grainOpacity: 0,
    vignetteOpacity: 0.85,
    cutLineColor: 'rgba(255, 255, 255, 0.14)',
    recessDepth: 'subtle',
  },
];

const MODE_STYLE_POOLS: Record<Exclude<FrameMode, 'full-bleed'>, readonly MatStyle[]> = {
  'ambient-glow': AMBIENT_GLOW_STYLES,
  'walnut-floater': WALNUT_FLOATER_STYLES,
  'oak-linen': OAK_LINEN_STYLES,
  'brushed-brass': BRUSHED_BRASS_STYLES,
  'salon-wall': SALON_WALL_STYLES,
  'obsidian-mat': OBSIDIAN_MAT_STYLES,
};

/**
 * Minimum fraction of the screen's aspect ratio an artwork must fill to be considered full-bleed 16:9.
 */
export const FULL_SCREEN_FILL_THRESHOLD = 0.94;

export type LayoutImageFit = {
  contentFit: ImageContentFit;
  focalPoint: ImageFocalPoint;
};

export type ArtworkLayout =
  | ({ kind: 'full-bleed'; placement: Placement } & LayoutImageFit)
  | ({
      kind: 'mat';
      placement: Placement;
      style: MatStyle;
    } & LayoutImageFit)
  | ({
      kind: 'floater';
      outerRect: Placement;
      artworkRect: Placement;
      railWidth: number;
      gapWidth: number;
      style: MatStyle;
    } & LayoutImageFit)
  | ({
      kind: 'framed-mat';
      outerRect: Placement;
      artworkRect: Placement;
      railWidth: number;
      style: MatStyle;
    } & LayoutImageFit)
  | ({
      kind: 'wall-canvas';
      canvasRect: Placement;
      style: MatStyle;
    } & LayoutImageFit)
  | ({
      kind: 'ambient-glow';
      canvasRect: Placement;
      style: MatStyle;
    } & LayoutImageFit);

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

function centeredRectWithSubtleOledShift(
  width: number,
  height: number,
  screen: Size,
  random: () => number
): Placement {
  const centerX = Math.max(0, (screen.width - width) / 2);
  const centerY = Math.max(0, (screen.height - height) / 2);
  const maxShiftX = Math.min(centerX, screen.width * MAX_CENTER_JITTER);
  const maxShiftY = Math.min(centerY, screen.height * MAX_CENTER_JITTER);
  return {
    left: centerX + (random() * 2 - 1) * maxShiftX,
    top: centerY + (random() * 2 - 1) * maxShiftY,
    width,
    height,
  };
}

/**
 * Computes an architectural, museum-authentic layout for `image` on `screen`.
 * Uses real directional wood/brass textures, tactile linen mats, physical shadow gaps,
 * 8-ply conservation bevel cuts, and imperceptible OLED pixel shift (±0.5%) so every work
 * hangs visually dead-center.
 */
export function computeArtworkLayout(
  image: Size,
  screen: Size,
  options: {
    mode?: FrameMode;
    resizeMode?: ResizeMode;
    previousStyleId?: string;
    isPainting?: boolean;
    random?: () => number;
  } = {}
): ArtworkLayout {
  const mode = options.mode ?? 'ambient-glow';
  const resizeMode = options.resizeMode ?? DEFAULT_RESIZE_MODE;
  const random = options.random ?? Math.random;
  const isPainting = options.isPainting ?? false;
  const { contentFit, focalPoint, fillsAperture } = resolveResizeBehavior(image, resizeMode);
  const fitInfo: LayoutImageFit = { contentFit, focalPoint };

  if (mode === 'full-bleed') {
    if (fillsAperture) {
      return {
        kind: 'full-bleed',
        placement: { left: 0, top: 0, width: screen.width, height: screen.height },
        ...fitInfo,
      };
    }
    return {
      kind: 'full-bleed',
      placement: placement(image, screen, random),
      ...fitInfo,
    };
  }

  const shortSide = Math.min(screen.width, screen.height);
  const style = pickFrameStyle(mode, options.previousStyleId, random);

  if (mode === 'salon-wall' || mode === 'ambient-glow') {
    const maxFraction = mode === 'salon-wall' ? 0.80 : 0.84;
    const maxW = Math.max(1, screen.width * maxFraction);
    const maxH = Math.max(1, screen.height * maxFraction);
    let artW: number;
    let artH: number;
    if (fillsAperture) {
      const scale = MIN_PLACEMENT_SCALE + random() * (1 - MIN_PLACEMENT_SCALE);
      artW = maxW * scale;
      artH = maxH * scale;
    } else {
      const fitted = Math.min(1, fitScale(image, { width: maxW, height: maxH }));
      const scale = fitted * (MIN_PLACEMENT_SCALE + random() * (1 - MIN_PLACEMENT_SCALE));
      artW = image.width * scale;
      artH = image.height * scale;
    }
    const canvasRect = centeredRectWithSubtleOledShift(artW, artH, screen, random);
    return {
      kind: mode === 'ambient-glow' ? 'ambient-glow' : 'wall-canvas',
      canvasRect,
      style,
      ...fitInfo,
    };
  }

  if (mode === 'walnut-floater') {
    const railWidth = Math.max(12, Math.round(shortSide * 0.017));
    const gapWidth = Math.max(8, Math.round(shortSide * 0.0105));
    const surround = railWidth + gapWidth;

    const maxOuterW = Math.max(1, screen.width * 0.86);
    const maxOuterH = Math.max(1, screen.height * 0.86);
    const maxArtW = Math.max(1, maxOuterW - surround * 2);
    const maxArtH = Math.max(1, maxOuterH - surround * 2);

    let artW: number;
    let artH: number;
    if (fillsAperture) {
      const scale = MIN_PLACEMENT_SCALE + random() * (1 - MIN_PLACEMENT_SCALE);
      artW = maxArtW * scale;
      artH = maxArtH * scale;
    } else {
      const fitted = Math.min(1, fitScale(image, { width: maxArtW, height: maxArtH }));
      const scale = fitted * (MIN_PLACEMENT_SCALE + random() * (1 - MIN_PLACEMENT_SCALE));
      artW = image.width * scale;
      artH = image.height * scale;
    }
    const outerW = artW + surround * 2;
    const outerH = artH + surround * 2;

    return {
      kind: 'floater',
      outerRect: centeredRectWithSubtleOledShift(outerW, outerH, screen, random),
      artworkRect: {
        left: surround,
        top: surround,
        width: artW,
        height: artH,
      },
      railWidth,
      gapWidth,
      style,
      ...fitInfo,
    };
  }

  if (mode === 'oak-linen' || mode === 'brushed-brass') {
    const railWidth =
      mode === 'brushed-brass'
        ? Math.max(9, Math.round(shortSide * 0.011))
        : Math.max(15, Math.round(shortSide * 0.019));
    const matBand = isPainting
      ? Math.max(28, Math.round(shortSide * 0.052))
      : Math.max(34, Math.round(shortSide * 0.064));
    const surround = railWidth + matBand;

    const maxOuterW = Math.max(1, screen.width * 0.88);
    const maxOuterH = Math.max(1, screen.height * 0.88);
    const maxArtW = Math.max(1, maxOuterW - surround * 2);
    const maxArtH = Math.max(1, maxOuterH - surround * 2);

    let artW: number;
    let artH: number;
    if (fillsAperture) {
      const scale = MIN_PLACEMENT_SCALE + random() * (1 - MIN_PLACEMENT_SCALE);
      artW = maxArtW * scale;
      artH = maxArtH * scale;
    } else {
      const fitted = Math.min(1, fitScale(image, { width: maxArtW, height: maxArtH }));
      const scale = fitted * (MIN_PLACEMENT_SCALE + random() * (1 - MIN_PLACEMENT_SCALE));
      artW = image.width * scale;
      artH = image.height * scale;
    }
    const outerW = artW + surround * 2;
    const outerH = artH + surround * 2;

    return {
      kind: 'framed-mat',
      outerRect: centeredRectWithSubtleOledShift(outerW, outerH, screen, random),
      artworkRect: {
        left: surround,
        top: surround,
        width: artW,
        height: artH,
      },
      railWidth,
      style,
      ...fitInfo,
    };
  }

  // Full-screen archival mat modes ('obsidian-mat', 'linen-mat')
  const baseMarginRatio = isPainting ? 0.072 : 0.086;
  const matMargin = Math.max(38, Math.round(shortSide * (baseMarginRatio + random() * 0.008)));
  const apertureWidth = Math.max(1, screen.width - matMargin * 2);
  const apertureHeight = Math.max(1, screen.height - matMargin * 2);
  if (fillsAperture) {
    return {
      kind: 'mat',
      placement: {
        left: matMargin,
        top: matMargin,
        width: apertureWidth,
        height: apertureHeight,
      },
      style,
      ...fitInfo,
    };
  }
  const inner = placement(image, { width: apertureWidth, height: apertureHeight }, random);

  return {
    kind: 'mat',
    placement: {
      left: matMargin + inner.left,
      top: matMargin + inner.top,
      width: inner.width,
      height: inner.height,
    },
    style,
    ...fitInfo,
  };
}
