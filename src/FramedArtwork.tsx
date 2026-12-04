import { Image } from 'expo-image';
import { Image as RNImage, StyleSheet, View } from 'react-native';

import type { MatStyle } from './frame';
import type { Shown } from './sessionController';

const PAPER_GRAIN = require('../assets/textures/paper-grain.png');
const GALLERY_VIGNETTE = require('../assets/textures/gallery-vignette.png');

type Props = {
  shown: Shown;
  eveningScrimOpacity?: number;
  onDisplay: (requestId: number) => void;
  onError: (requestId: number) => void;
};

function SurfaceTexture({ style, eveningScrimOpacity }: { style: MatStyle; eveningScrimOpacity: number }) {
  return (
    <>
      {style.grainOpacity > 0 && (
        <RNImage
          source={PAPER_GRAIN}
          resizeMode="repeat"
          pointerEvents="none"
          style={[styles.fullTexture, { opacity: style.grainOpacity }]}
        />
      )}
      {style.vignetteOpacity > 0 && (
        <Image
          source={GALLERY_VIGNETTE}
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
 * Renders an artwork with architectural, museum-authentic framing (zero fake 3D CSS borders):
 * - `full-bleed`: edge-to-edge on pure OLED black
 * - `mat`: full-screen archival cotton-rag mat (Obsidian, Warm Museum, Shadow Box, Double Mat)
 * - `wall-canvas`: frameless stretched canvas floating on a spotlighted museum wall or pure black
 * - `slim-frame`: MoMA-style flat slim gallery rail + textured warm archival mat on a dark wall
 */
export function FramedArtwork({ shown, eveningScrimOpacity = 0, onDisplay, onError }: Props) {
  const { entry, layout, requestId } = shown;

  const image = (
    <Image
      key={`${requestId}:${entry.id}`}
      style={StyleSheet.absoluteFill}
      source={entry.localSource ?? entry.url}
      contentFit="contain"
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

  if (layout.kind === 'wall-canvas') {
    const { style, canvasRect } = layout;
    const isPureBlack = (style.wallColor ?? '#000000') === '#000000';
    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: style.wallColor ?? '#000000' }]}>
        {!isPureBlack && <SurfaceTexture style={style} eveningScrimOpacity={eveningScrimOpacity} />}
        <View
          style={[
            styles.positioned,
            canvasRect,
            {
              boxShadow: isPureBlack
                ? '0px 12px 32px rgba(0, 0, 0, 0.7)'
                : '0px 30px 68px rgba(0, 0, 0, 0.78), 0px 10px 22px rgba(0, 0, 0, 0.52)',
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

  if (layout.kind === 'slim-frame') {
    const { style, outerRect, artworkRect, railWidth } = layout;
    const recessShadow =
      style.recessDepth === 'deep'
        ? 'inset 0px 7px 18px rgba(0, 0, 0, 0.44), inset 0px 2px 5px rgba(0, 0, 0, 0.34), inset 4px 0px 12px rgba(0, 0, 0, 0.22)'
        : 'inset 0px 4px 10px rgba(0, 0, 0, 0.36), inset 2px 0px 6px rgba(0, 0, 0, 0.20)';

    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: style.wallColor ?? '#141312' }]}>
        <SurfaceTexture
          style={{ ...style, grainOpacity: 0.24, vignetteOpacity: style.vignetteOpacity }}
          eveningScrimOpacity={eveningScrimOpacity}
        />
        <View
          style={[
            styles.positioned,
            outerRect,
            {
              backgroundColor: style.matColor,
              borderWidth: railWidth,
              borderColor: style.railColor ?? '#181819',
              boxShadow: '0px 28px 64px rgba(0, 0, 0, 0.80), 0px 8px 20px rgba(0, 0, 0, 0.55)',
            },
          ]}
        >
          <View style={[StyleSheet.absoluteFill, styles.clipped]}>
            <SurfaceTexture
              style={{ ...style, vignetteOpacity: 0.28 }}
              eveningScrimOpacity={eveningScrimOpacity}
            />
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                { boxShadow: 'inset 0px 4px 14px rgba(0, 0, 0, 0.28)' },
              ]}
            />
            <View
              style={[
                styles.artwork,
                {
                  left: artworkRect.left - railWidth,
                  top: artworkRect.top - railWidth,
                  width: artworkRect.width,
                  height: artworkRect.height,
                  backgroundColor: '#111',
                  borderWidth: 1,
                  borderColor: style.cutLineColor,
                },
              ]}
            >
              {image}
              <View pointerEvents="none" style={[StyleSheet.absoluteFill, { boxShadow: recessShadow }]} />
            </View>
          </View>
        </View>
      </View>
    );
  }

  // Full-screen archival mat (`kind === 'mat'`)
  const { style, placement: artRect, innerMatWidth } = layout;
  const innerSlipRect =
    innerMatWidth > 0 && style.innerMatColor
      ? {
          left: artRect.left - innerMatWidth,
          top: artRect.top - innerMatWidth,
          width: artRect.width + innerMatWidth * 2,
          height: artRect.height + innerMatWidth * 2,
        }
      : null;

  const recessShadow =
    style.recessDepth === 'deep'
      ? 'inset 0px 9px 22px rgba(0, 0, 0, 0.48), inset 0px 2px 6px rgba(0, 0, 0, 0.36), inset 5px 0px 14px rgba(0, 0, 0, 0.24), inset -3px 0px 10px rgba(0, 0, 0, 0.14)'
      : 'inset 0px 5px 14px rgba(0, 0, 0, 0.38), inset 0px 1px 4px rgba(0, 0, 0, 0.28), inset 3px 0px 8px rgba(0, 0, 0, 0.18)';

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: style.matColor }]}>
      <SurfaceTexture style={style} eveningScrimOpacity={eveningScrimOpacity} />

      {/* Optional flat modern conservation double-mat accent slip */}
      {innerSlipRect && style.innerMatColor && (
        <View
          pointerEvents="none"
          style={[
            styles.artwork,
            innerSlipRect,
            {
              backgroundColor: style.innerMatColor,
              borderWidth: 1,
              borderColor: style.innerMatLineColor ?? 'rgba(0, 0, 0, 0.22)',
              boxShadow: 'inset 0px 4px 10px rgba(0, 0, 0, 0.28)',
            },
          ]}
        />
      )}

      {/* Recessed museum artwork window */}
      <View
        style={[
          styles.artwork,
          artRect,
          {
            backgroundColor: '#111',
            borderWidth: 1,
            borderColor: style.cutLineColor,
          },
        ]}
      >
        {image}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { boxShadow: recessShadow }]} />
      </View>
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
  clipped: {
    overflow: 'hidden',
  },
  artwork: {
    position: 'absolute',
    overflow: 'hidden',
  },
});
