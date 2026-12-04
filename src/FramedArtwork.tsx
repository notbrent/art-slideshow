import { Image, type ImageErrorEventData, type ImageLoadEventData } from 'expo-image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image as RNImage, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import type { ArtworkLayout, MatStyle, RailMaterial } from './frame';
import { PIXEL_SHIFT_OVERSCAN_PT } from './pixelShift';
import type { Shown } from './sessionController';

const FRAME_CROSSFADE_MS = 420;
const FRAME_READY_FALLBACK_MS = 220;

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
  /** Matte OLED brightness ceiling overlay applied across the entire stage (artwork + frame). */
  oledDimmerOpacity?: number;
  onDisplay: (requestId: number) => void;
  onError: (requestId: number, message?: string) => void;
};

/**
 * Waits for Fabric to assign non-zero native bounds before passing `source` to `expo-image`.
 * Prevents a tvOS Fabric race where `OnViewDidUpdateProps` triggers `reload()` at `bounds == .zero`,
 * causing cached images to hit `processImage -> nil -> onDisplay()` and crossfade an empty frame.
 */
function SafeArtworkImage({
  source,
  contentFit = 'contain',
  onReady,
  onError,
}: {
  source: string | number;
  contentFit?: 'contain' | 'cover';
  onReady: () => void;
  onError: (message?: string) => void;
}) {
  const [layoutReady, setLayoutReady] = useState(false);
  const loadedRef = useRef(false);
  const notifiedReadyRef = useRef(false);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const isLocalAsset = typeof source === 'number';

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setLayoutReady(true);
    }
  }, []);

  const handleLoad = useCallback((event: ImageLoadEventData) => {
    const w = event.source?.width ?? 0;
    const h = event.source?.height ?? 0;
    if (w > 0 && h > 0) {
      loadedRef.current = true;
    }
  }, []);

  const handleDisplay = useCallback(() => {
    if (!layoutReady || notifiedReadyRef.current) return;
    if (!isLocalAsset && !loadedRef.current) return;
    notifiedReadyRef.current = true;
    onReadyRef.current();
  }, [isLocalAsset, layoutReady]);

  const handleError = useCallback((event: ImageErrorEventData) => {
    if (!layoutReady) return;
    onErrorRef.current(event.error);
  }, [layoutReady]);

  return (
    <Image
      style={StyleSheet.absoluteFill}
      source={layoutReady ? source : undefined}
      contentFit={contentFit}
      cachePolicy="disk"
      onLayout={handleLayout}
      onLoad={handleLoad}
      onDisplay={handleDisplay}
      onError={handleError}
    />
  );
}

/** Ambient Glow blurred backdrop that waits for non-zero layout bounds before blurring. */
function SafeAmbientBlur({ source }: { source: string | number }) {
  const [layoutReady, setLayoutReady] = useState(false);
  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setLayoutReady(true);
    }
  }, []);

  return (
    <Image
      source={layoutReady ? source : undefined}
      contentFit="cover"
      blurRadius={90}
      cachePolicy="disk"
      pointerEvents="none"
      onLayout={handleLayout}
      style={[styles.fullTexture, { opacity: 0.74 }]}
    />
  );
}

/**
 * Edge-to-edge 16:9 Fill with an imperceptible slow Ken Burns drift (`scale 1.0 -> 1.06`)
 * so zero vertical pillarbox bars or static edges ever exist on an OLED panel.
 */
function FillScreenCanvas({
  source,
  onReady,
  onError,
}: {
  source: string | number;
  onReady: () => void;
  onError: (message?: string) => void;
}) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(progress, {
          toValue: 1,
          duration: 180_000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(progress, {
          toValue: 0,
          duration: 180_000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [progress]);

  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [1.0, 1.06] });
  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [-14, 14] });

  return (
    <View style={[StyleSheet.absoluteFill, styles.blackWall]}>
      <Animated.View
        style={[
          styles.overscanBackdrop,
          { transform: [{ scale }, { translateX }] },
        ]}
      >
        <SafeArtworkImage
          source={source}
          contentFit="cover"
          onReady={onReady}
          onError={onError}
        />
      </Animated.View>
    </View>
  );
}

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

type FrameLayerProps = {
  layout: ArtworkLayout;
  source: string | number;
  eveningScrimOpacity: number;
  onReady: () => void;
  onError: (message?: string) => void;
};

function FramedArtworkLayer({
  layout,
  source,
  eveningScrimOpacity,
  onReady,
  onError,
}: FrameLayerProps) {
  const image = (
    <SafeArtworkImage source={source} onReady={onReady} onError={onError} />
  );

  if (layout.kind === 'fill-screen') {
    return <FillScreenCanvas source={source} onReady={onReady} onError={onError} />;
  }

  if (layout.kind === 'full-bleed') {
    return (
      <View style={StyleSheet.absoluteFill}>
        <View pointerEvents="none" style={[styles.overscanBackdrop, styles.blackWall]} />
        <View style={[styles.artwork, layout.placement]}>{image}</View>
      </View>
    );
  }

  if (layout.kind === 'ambient-glow') {
    const { style, canvasRect } = layout;
    return (
      <View style={StyleSheet.absoluteFill}>
        <View pointerEvents="none" style={[styles.overscanBackdrop, styles.blackWall]}>
          <SafeAmbientBlur source={source} />
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: `rgba(0, 0, 0, ${0.18 + eveningScrimOpacity * 0.45})` },
            ]}
          />
          <Image
            source={GALLERY_VIGNETTE}
            contentFit="fill"
            pointerEvents="none"
            style={[styles.fullTexture, { opacity: style.vignetteOpacity }]}
          />
        </View>
        <View
          style={[
            styles.positioned,
            canvasRect,
            {
              boxShadow: '0px 22px 60px rgba(0, 0, 0, 0.65), 0px 6px 18px rgba(0, 0, 0, 0.44)',
            },
          ]}
        >
          <View
            style={[
              StyleSheet.absoluteFill,
              styles.clipped,
              {
                backgroundColor: '#111',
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
      <View style={StyleSheet.absoluteFill}>
        <View
          pointerEvents="none"
          style={[styles.overscanBackdrop, { backgroundColor: style.wallColor ?? '#16241d' }]}
        >
          <SurfaceTexture style={style} eveningScrimOpacity={eveningScrimOpacity} />
        </View>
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
      <View style={StyleSheet.absoluteFill}>
        <View
          pointerEvents="none"
          style={[styles.overscanBackdrop, { backgroundColor: style.wallColor ?? '#1e1c1a' }]}
        >
          <SurfaceTexture
            style={{ ...style, grainOpacity: 0.28, vignetteOpacity: style.vignetteOpacity }}
            eveningScrimOpacity={eveningScrimOpacity}
          />
        </View>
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
      <View style={StyleSheet.absoluteFill}>
        <View
          pointerEvents="none"
          style={[styles.overscanBackdrop, { backgroundColor: style.wallColor ?? '#1a1917' }]}
        >
          <SurfaceTexture
            style={{
              ...style,
              surfaceKind: 'paper',
              grainOpacity: 0.24,
              vignetteOpacity: style.vignetteOpacity,
            }}
            eveningScrimOpacity={eveningScrimOpacity}
          />
        </View>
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

  // Full-screen archival mat (`kind === 'mat'`: Obsidian Mat)
  const { style, placement: artRect } = layout;
  return (
    <View style={StyleSheet.absoluteFill}>
      <View pointerEvents="none" style={[styles.overscanBackdrop, { backgroundColor: style.matColor }]}>
        <SurfaceTexture style={style} eveningScrimOpacity={eveningScrimOpacity} />
      </View>
      <MatArtworkWindow rect={artRect} style={style}>
        {image}
      </MatArtworkWindow>
    </View>
  );
}

type LayerEntry = {
  id: number;
  layout: ArtworkLayout;
  opacity: Animated.Value;
};

/**
 * Renders an artwork with tactile, museum-authentic framing and smoothly crossfades
 * whenever the user switches frame styles on the currently displayed piece.
 */
export function FramedArtwork({
  shown,
  eveningScrimOpacity = 0,
  oledDimmerOpacity = 0,
  onDisplay,
  onError,
}: Props) {
  const { entry, layout, requestId } = shown;
  const source = entry.localSource ?? entry.url;

  const [layers, setLayers] = useState<LayerEntry[]>(() => [
    { id: 0, layout, opacity: new Animated.Value(1) },
  ]);

  const latestLayoutRef = useRef<ArtworkLayout>(layout);
  const nextLayerIdRef = useRef(1);
  const activeLayerIdRef = useRef(0);
  const readyLayersRef = useRef<Set<number>>(new Set());
  const fadingLayersRef = useRef<Set<number>>(new Set());
  const notifiedParentRef = useRef(false);
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const onDisplayRef = useRef(onDisplay);
  onDisplayRef.current = onDisplay;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const startLayerFadeIn = useCallback((layerId: number, opacity: Animated.Value) => {
    if (fadingLayersRef.current.has(layerId)) return;
    fadingLayersRef.current.add(layerId);
    clearTimeout(fallbackTimerRef.current);

    Animated.timing(opacity, {
      toValue: 1,
      duration: FRAME_CROSSFADE_MS,
      easing: Easing.inOut(Easing.ease),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (!finished) return;
      if (activeLayerIdRef.current !== layerId) return;
      setLayers((prev) => {
        const latest = prev.find((l) => l.id === layerId);
        return latest ? [latest] : prev;
      });
    });
  }, []);

  useEffect(() => {
    if (layout === latestLayoutRef.current) return;
    latestLayoutRef.current = layout;

    const newId = nextLayerIdRef.current++;
    activeLayerIdRef.current = newId;
    const newOpacity = new Animated.Value(0);

    setLayers((prev) => {
      // Keep the most recent already-rendered layer solidly opaque underneath so rapid frame
      // cycling never blinks through to black while the new frame loads from cache.
      const base =
        [...prev].reverse().find((l) => readyLayersRef.current.has(l.id)) ?? prev[0];
      if (!base) {
        newOpacity.setValue(1);
        return [{ id: newId, layout, opacity: newOpacity }];
      }
      base.opacity.stopAnimation();
      base.opacity.setValue(1);
      return [base, { id: newId, layout, opacity: newOpacity }];
    });

    clearTimeout(fallbackTimerRef.current);
    fallbackTimerRef.current = setTimeout(() => {
      if (activeLayerIdRef.current === newId) {
        startLayerFadeIn(newId, newOpacity);
      }
    }, FRAME_READY_FALLBACK_MS);
  }, [layout, startLayerFadeIn]);

  useEffect(() => {
    return () => {
      clearTimeout(fallbackTimerRef.current);
    };
  }, []);

  const handleLayerReady = useCallback(
    (layerId: number, opacity: Animated.Value) => {
      readyLayersRef.current.add(layerId);
      if (!notifiedParentRef.current) {
        notifiedParentRef.current = true;
        onDisplayRef.current(requestId);
      }
      if (layerId === activeLayerIdRef.current && layerId > 0) {
        startLayerFadeIn(layerId, opacity);
      }
    },
    [requestId, startLayerFadeIn]
  );

  const handleLayerError = useCallback(
    (layerId: number, message?: string) => {
      if (!notifiedParentRef.current && layerId === activeLayerIdRef.current) {
        onErrorRef.current(requestId, message);
      }
    },
    [requestId]
  );

  return (
    <View style={StyleSheet.absoluteFill}>
      {layers.map((layer, index) => (
        <Animated.View
          key={layer.id}
          style={[
            StyleSheet.absoluteFill,
            {
              opacity: layer.opacity,
              zIndex: index + 1,
            },
          ]}
        >
          <FramedArtworkLayer
            layout={layer.layout}
            source={source}
            eveningScrimOpacity={eveningScrimOpacity}
            onReady={() => handleLayerReady(layer.id, layer.opacity)}
            onError={(msg) => handleLayerError(layer.id, msg)}
          />
        </Animated.View>
      ))}
      {oledDimmerOpacity > 0 && (
        <View
          pointerEvents="none"
          style={[
            styles.overscanBackdrop,
            {
              backgroundColor: `rgba(0, 0, 0, ${oledDimmerOpacity})`,
              zIndex: 10,
            },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  blackWall: {
    backgroundColor: '#000',
  },
  overscanBackdrop: {
    position: 'absolute',
    top: -PIXEL_SHIFT_OVERSCAN_PT,
    bottom: -PIXEL_SHIFT_OVERSCAN_PT,
    left: -PIXEL_SHIFT_OVERSCAN_PT,
    right: -PIXEL_SHIFT_OVERSCAN_PT,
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
