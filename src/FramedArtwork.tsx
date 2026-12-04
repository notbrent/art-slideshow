import { Image } from 'expo-image';
import { Image as RNImage, StyleSheet, View } from 'react-native';

import type { MatStyle, RailMaterial } from './frame';
import type { Shown } from './sessionController';

const PAPER_GRAIN = require('../assets/textures/paper-grain.png');
const LINEN_WEAVE = require('../assets/textures/linen-weave.png');
const GALLERY_VIGNETTE = require('../assets/textures/gallery-vignette.png');
const SALON_SPOTLIGHT = require('../assets/textures/salon-spotlight.png');

const RAIL_TEXTURES: Record<RailMaterial, { h: number; v: number; edgeHighlight: string }> = {
  walnut: {
    h: require('../assets/textures/walnut-h.png'),
    v: require('../assets/textures/walnut-v.png'),
    edgeHighlight: 'rgba(255, 232, 200, 0.14)',
  },
  oak: {
    h: require('../assets/textures/oak-h.png'),
    v: require('../assets/textures/oak-v.png'),
    edgeHighlight: 'rgba(255, 248, 234, 0.22)',
  },
  brass: {
    h: require('../assets/textures/brass-h.png'),
    v: require('../assets/textures/brass-v.png'),
    edgeHighlight: 'rgba(255, 246, 214, 0.34)',
  },
};

type Props = {
  shown: Shown;
  eveningScrimOpacity?: number;
  onDisplay: (requestId: number) => void;
  onError: (requestId: number) => void;
};

function SurfaceTexture({ style, eveningScrimOpacity }: { style: MatStyle; eveningScrimOpacity: number }) {
  const textureSource = style.surfaceKind === 'linen' ? LINEN_WEAVE : PAPER_GRAIN;
  const lightSource = style.useSalonSpotlight ? SALON_SPOTLIGHT : GALLERY_VIGNETTE;

  return (
    <>
      {style.grainOpacity > 0 && (
        <RNImage
          source={textureSource}
          resizeMode="repeat"
          pointerEvents="none"
          style={[styles.fullTexture, { opacity: style.grainOpacity }]}
        />
      )}
      {style.vignetteOpacity > 0 && (
        <Image
          source={lightSource}
          contentFit="fill"
          pointerEvents="none"
          style={[styles.fullTexture, { opacity: style.vignetteOpacity }]}
        />
      )}
      {eveningScrimOpacity > 0 && (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(0, 0, 0, ${eveningScrimOpacity})` }]}
        />
      )}
    </>
  );
}

/**
 * Renders 4 directional hardwood or brushed-metal frame rails around `outerRect`:
 * horizontal grain along top/bottom rails and vertical grain along left/right stiles,
 * with crisp outer edge light catch and inner rabbet depth (zero fake 45° CSS borders).
 */
function TexturedFrameRails({ material, railWidth }: { material: RailMaterial; railWidth: number }) {
  const tex = RAIL_TEXTURES[material];
  return (
    <>
      {/* Top horizontal rail */}
      <View
        pointerEvents="none"
        style={[styles.rail, { top: 0, left: 0, right: 0, height: railWidth }]}
      >
        <Image source={tex.h} contentFit="cover" style={styles.fullTexture} />
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              borderTopWidth: 1,
              borderTopColor: tex.edgeHighlight,
              borderBottomWidth: 1,
              borderBottomColor: 'rgba(0, 0, 0, 0.45)',
            },
          ]}
        />
      </View>

      {/* Bottom horizontal rail */}
      <View
        pointerEvents="none"
        style={[styles.rail, { bottom: 0, left: 0, right: 0, height: railWidth }]}
      >
        <Image source={tex.h} contentFit="cover" style={styles.fullTexture} />
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              borderTopWidth: 1,
              borderTopColor: tex.edgeHighlight,
              borderBottomWidth: 1,
              borderBottomColor: 'rgba(0, 0, 0, 0.55)',
            },
          ]}
        />
      </View>

      {/* Left vertical stile */}
      <View
        pointerEvents="none"
        style={[styles.rail, { top: railWidth, bottom: railWidth, left: 0, width: railWidth }]}
      >
        <Image source={tex.v} contentFit="cover" style={styles.fullTexture} />
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              borderLeftWidth: 1,
              borderLeftColor: tex.edgeHighlight,
              borderRightWidth: 1,
              borderRightColor: 'rgba(0, 0, 0, 0.42)',
            },
          ]}
        />
      </View>

      {/* Right vertical stile */}
      <View
        pointerEvents="none"
        style={[styles.rail, { top: railWidth, bottom: railWidth, right: 0, width: railWidth }]}
      >
        <Image source={tex.v} contentFit="cover" style={styles.fullTexture} />
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              borderLeftWidth: 1,
              borderLeftColor: 'rgba(0, 0, 0, 0.36)',
              borderRightWidth: 1,
              borderRightColor: 'rgba(0, 0, 0, 0.52)',
            },
          ]}
        />
      </View>
    </>
  );
}

/**
 * Renders the recessed museum mat window with an optional realistic 8-ply cream conservation
 * bevel cut (lower/right bevel catches overhead light while upper/left bevel falls into shadow).
 */
function MatArtworkWindow({
  rect,
  style,
  children,
}: {
  rect: { left: number; top: number; width: number; height: number };
  style: MatStyle;
  children: React.ReactNode;
}) {
  const hasBevelCore = Boolean(style.bevelCoreLight && style.bevelCoreShadow);
  const recessShadow =
    style.recessDepth === 'deep'
      ? 'inset 0px 9px 20px rgba(0, 0, 0, 0.46), inset 0px 2px 5px rgba(0, 0, 0, 0.34), inset 4px 0px 12px rgba(0, 0, 0, 0.22)'
      : 'inset 0px 5px 12px rgba(0, 0, 0, 0.36), inset 0px 1px 4px rgba(0, 0, 0, 0.26)';

  const bevelStyle = hasBevelCore
    ? {
        borderTopWidth: 2.5,
        borderLeftWidth: 2.5,
        borderBottomWidth: 2.5,
        borderRightWidth: 2.5,
        borderTopColor: style.bevelCoreShadow,
        borderLeftColor: style.bevelCoreShadow,
        borderBottomColor: style.bevelCoreLight,
        borderRightColor: style.bevelCoreLight,
      }
    : {
        borderWidth: 1,
        borderColor: style.cutLineColor,
      };

  return (
    <View
      style={[
        styles.artwork,
        rect,
        { backgroundColor: '#111' },
        bevelStyle,
      ]}
    >
      {children}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { boxShadow: recessShadow }]} />
    </View>
  );
}

/**
 * Renders an artwork with tactile, museum-authentic framing:
 * - `full-bleed`: pure OLED black, maximum artwork size
 * - `mat`: full-screen archival cotton-rag or Belgian linen mat (`obsidian-mat`, `linen-mat`)
 * - `floater`: American Walnut hardwood floater frame with real recessed black shadow gap (`walnut-floater`)
 * - `framed-mat`: directional White Oak or Brushed Brass frame + textured archival mat (`oak-linen`, `brushed-brass`)
 * - `wall-canvas`: frameless canvas on a heritage museum plaster salon wall with overhead spotlight (`salon-wall`)
 * - `ambient-glow`: subtle blurred color wash derived from the artwork itself on OLED black (`ambient-glow`)
 */
export function FramedArtwork({ shown, eveningScrimOpacity = 0, onDisplay, onError }: Props) {
  const { entry, layout, requestId } = shown;
  const source = entry.localSource ?? entry.url;

  const image = (
    <Image
      key={`${requestId}:${entry.id}`}
      style={StyleSheet.absoluteFill}
      source={source}
      contentFit={layout.contentFit}
      contentPosition={layout.focalPoint === 'upper' ? { top: '26%', left: '50%' } : 'center'}
      enforceEarlyResizing
      cachePolicy="disk"
      onDisplay={() => onDisplay(requestId)}
      onError={() => onError(requestId)}
    />
  );

  if (layout.kind === 'full-bleed') {
    return (
      <View style={[StyleSheet.absoluteFill, styles.blackWall]}>
        <View style={[styles.artwork, layout.placement]}>{image}</View>
      </View>
    );
  }

  if (layout.kind === 'ambient-glow') {
    const { style, canvasRect } = layout;
    return (
      <View style={[StyleSheet.absoluteFill, styles.blackWall]}>
        <Image
          source={source}
          contentFit="cover"
          blurRadius={90}
          cachePolicy="disk"
          pointerEvents="none"
          style={[styles.fullTexture, { opacity: 0.58 }]}
        />
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: `rgba(0, 0, 0, ${0.30 + eveningScrimOpacity * 0.45})` },
          ]}
        />
        <Image
          source={GALLERY_VIGNETTE}
          contentFit="fill"
          pointerEvents="none"
          style={[styles.fullTexture, { opacity: style.vignetteOpacity }]}
        />
        <View
          style={[
            styles.positioned,
            canvasRect,
            {
              boxShadow: '0px 30px 80px rgba(0, 0, 0, 0.85), 0px 8px 24px rgba(0, 0, 0, 0.60)',
            },
          ]}
        >
          <View
            style={[
              StyleSheet.absoluteFill,
              styles.clipped,
              {
                backgroundColor: '#111',
                borderWidth: 1,
                borderColor: style.cutLineColor,
              },
            ]}
          >
            {image}
          </View>
        </View>
      </View>
    );
  }

  if (layout.kind === 'wall-canvas') {
    const { style, canvasRect } = layout;
    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: style.wallColor ?? '#16241d' }]}>
        <SurfaceTexture style={style} eveningScrimOpacity={eveningScrimOpacity} />
        <View
          style={[
            styles.positioned,
            canvasRect,
            {
              boxShadow: '0px 32px 72px rgba(0, 0, 0, 0.82), 0px 10px 24px rgba(0, 0, 0, 0.56)',
            },
          ]}
        >
          <View
            style={[
              StyleSheet.absoluteFill,
              styles.clipped,
              {
                backgroundColor: '#111',
                borderWidth: 1,
                borderColor: style.cutLineColor,
              },
            ]}
          >
            {image}
          </View>
        </View>
      </View>
    );
  }

  if (layout.kind === 'floater') {
    const { style, outerRect, artworkRect, railWidth } = layout;
    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: style.wallColor ?? '#1e1c1a' }]}>
        <SurfaceTexture
          style={{ ...style, grainOpacity: 0.28, vignetteOpacity: style.vignetteOpacity }}
          eveningScrimOpacity={eveningScrimOpacity}
        />
        {/* Outer floating frame shadow cast onto the gallery wall */}
        <View
          style={[
            styles.positioned,
            outerRect,
            {
              backgroundColor: style.matColor,
              boxShadow: '0px 30px 68px rgba(0, 0, 0, 0.84), 0px 10px 22px rgba(0, 0, 0, 0.58)',
            },
          ]}
        >
          {/* Deep dark recessed shadow channel inside the walnut moulding */}
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                top: railWidth,
                bottom: railWidth,
                left: railWidth,
                right: railWidth,
                backgroundColor: style.matColor,
                boxShadow: 'inset 0px 6px 16px rgba(0, 0, 0, 0.90), inset 0px 0px 8px rgba(0, 0, 0, 0.80)',
              },
            ]}
          />

          {/* Directional real walnut hardwood rails */}
          <TexturedFrameRails material={style.railMaterial ?? 'walnut'} railWidth={railWidth} />

          {/* Canvas suspended inside the black shadow gap */}
          <View
            style={[
              styles.positioned,
              artworkRect,
              {
                boxShadow: '0px 6px 16px rgba(0, 0, 0, 0.85)',
              },
            ]}
          >
            <View
              style={[
                StyleSheet.absoluteFill,
                styles.clipped,
                {
                  backgroundColor: '#111',
                  borderWidth: 1,
                  borderColor: style.cutLineColor,
                },
              ]}
            >
              {image}
            </View>
          </View>
        </View>
      </View>
    );
  }

  if (layout.kind === 'framed-mat') {
    const { style, outerRect, artworkRect, railWidth } = layout;
    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: style.wallColor ?? '#1a1917' }]}>
        <SurfaceTexture
          style={{
            ...style,
            surfaceKind: 'paper',
            grainOpacity: 0.24,
            vignetteOpacity: style.vignetteOpacity,
          }}
          eveningScrimOpacity={eveningScrimOpacity}
        />
        {/* Outer frame casting depth onto the wall */}
        <View
          style={[
            styles.positioned,
            outerRect,
            {
              backgroundColor: style.matColor,
              boxShadow: '0px 30px 68px rgba(0, 0, 0, 0.84), 0px 10px 22px rgba(0, 0, 0, 0.58)',
            },
          ]}
        >
          {/* Textured linen/paper mat interior inside the wood or brass moulding */}
          <View
            style={[
              styles.positioned,
              styles.clipped,
              {
                top: railWidth,
                bottom: railWidth,
                left: railWidth,
                right: railWidth,
                backgroundColor: style.matColor,
              },
            ]}
          >
            <SurfaceTexture
              style={{ ...style, useSalonSpotlight: false, vignetteOpacity: 0.26 }}
              eveningScrimOpacity={eveningScrimOpacity}
            />
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                { boxShadow: 'inset 0px 6px 16px rgba(0, 0, 0, 0.30), inset 2px 0px 8px rgba(0, 0, 0, 0.16)' },
              ]}
            />
            <MatArtworkWindow
              rect={{
                left: artworkRect.left - railWidth,
                top: artworkRect.top - railWidth,
                width: artworkRect.width,
                height: artworkRect.height,
              }}
              style={style}
            >
              {image}
            </MatArtworkWindow>
          </View>

          {/* Directional White Oak or Brushed Brass rails */}
          <TexturedFrameRails material={style.railMaterial ?? 'oak'} railWidth={railWidth} />
        </View>
      </View>
    );
  }

  // Full-screen archival mat (`kind === 'mat'`: Obsidian Mat or Belgian Linen Mat)
  const { style, placement: artRect } = layout;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: style.matColor }]}>
      <SurfaceTexture style={style} eveningScrimOpacity={eveningScrimOpacity} />
      <MatArtworkWindow rect={artRect} style={style}>
        {image}
      </MatArtworkWindow>
    </View>
  );
}

const styles = StyleSheet.create({
  blackWall: {
    backgroundColor: '#000',
  },
  fullTexture: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  positioned: {
    position: 'absolute',
  },
  rail: {
    position: 'absolute',
    overflow: 'hidden',
  },
  clipped: {
    overflow: 'hidden',
  },
  artwork: {
    position: 'absolute',
    overflow: 'hidden',
  },
});
