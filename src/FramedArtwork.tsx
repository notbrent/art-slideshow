import { Image, type ImageContentPosition, type ImageErrorEventData, type ImageLoadEventData } from 'expo-image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image as RNImage, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { getThumbnailUrl, type CatalogueEntry } from './catalogue';
import type { ArtworkLayout, MatStyle, RailMaterial, VignetteOffset } from './frame';
import { FILL_KEN_BURNS_PAN_PT, FILL_OVERSCAN_PT, PIXEL_SHIFT_OVERSCAN_PT } from './pixelShift';
import type { Shown } from './sessionController';

const FRAME_CROSSFADE_MS = 420;
const DIPTYCH_COMPANION_TIMEOUT_MS = 6000;

const PAPER_GRAIN = require('../assets/textures/paper-grain.png');
const LINEN_WEAVE = require('../assets/textures/linen-weave.png');
const GALLERY_VIGNETTE = require('../assets/textures/gallery-vignette.png');
const SALON_SPOTLIGHT = require('../assets/textures/salon-spotlight.png');
const AMBIENT_RADIAL = require('../assets/textures/ambient-radial.png');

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
  /** When true (e.g. tvOS `.serious` thermal state), simplifies continuous motion & blur effects. */
  reducedEffects?: boolean;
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
  contentPosition,
  onReady,
  onError,
}: {
  source: string | number;
  contentFit?: 'contain' | 'cover';
  contentPosition?: ImageContentPosition;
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
      contentPosition={contentPosition}
      cachePolicy="disk"
      onLayout={handleLayout}
      onLoad={handleLoad}
      onDisplay={handleDisplay}
      onError={handleError}
    />
  );
}

/**
 * Low-heat, GPU-friendly Ambient Glow backdrop:
 * - When offline pixel `palette` (`[dominant, secondary, accent]`) is available, renders an instant
 *   zero-decode atmospheric palette wash (zero duplicate 3400px JPEG decode or 90px blur overhead!).
 * - Falls back to a lightweight museum thumbnail (`getThumbnailUrl`) with mild blur only for unmeasured works.
 */
function FastAmbientBackdrop({
  entry,
  reducedEffects,
}: {
  entry: CatalogueEntry;
  reducedEffects?: boolean;
}) {
  const [layoutReady, setLayoutReady] = useState(false);
  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setLayoutReady(true);
    }
  }, []);

  const hasPalette = Boolean(entry.palette && entry.palette.length === 3);
  const [dom, sec, acc] = hasPalette ? entry.palette! : ['#1a1918', '#24211e', '#2c2722'];
  const thumbSource = entry.localSource ?? getThumbnailUrl(entry);

  return (
    <View
      pointerEvents="none"
      onLayout={handleLayout}
      style={[StyleSheet.absoluteFill, { backgroundColor: '#070709' }]}
    >
      {/* Instant smooth Gaussian palette wash (always present immediately & serves as low-heat fallback) */}
      <RNImage
        source={AMBIENT_RADIAL}
        resizeMode="stretch"
        style={{
          position: 'absolute',
          top: '-22%',
          left: '-14%',
          width: '128%',
          height: '144%',
          tintColor: dom,
          opacity: 0.78,
        }}
      />
      <RNImage
        source={AMBIENT_RADIAL}
        resizeMode="stretch"
        style={{
          position: 'absolute',
          top: '-28%',
          left: '-24%',
          width: '104%',
          height: '116%',
          tintColor: sec,
          opacity: 0.56,
        }}
      />
      <RNImage
        source={AMBIENT_RADIAL}
        resizeMode="stretch"
        style={{
          position: 'absolute',
          bottom: '-30%',
          right: '-22%',
          width: '96%',
          height: '108%',
          tintColor: acc,
          opacity: 0.42,
        }}
      />
      {/* Real spatial color glow from lightweight 160px thumbnail (tiny RAM/heat, vivid painting-matched halo) */}
      {!reducedEffects && layoutReady && (
        <Image
          source={thumbSource}
          contentFit="cover"
          blurRadius={44}
          cachePolicy="disk"
          pointerEvents="none"
          style={[styles.fullTexture, { opacity: 0.78 }]}
        />
      )}
    </View>
  );
}

/**
 * Edge-to-edge 16:9 Fill with gap-free overscan (`FILL_OVERSCAN_PT = 40pt`), smart `focalY`
 * cropping so portraits never slice off heads, and a slow Ken Burns drift (`scale 1.02 -> 1.07`)
 * so zero vertical pillarbox bars or black edge slivers ever appear on an OLED panel.
 */
function FillScreenCanvas({
  source,
  focalY,
  reducedEffects,
  onReady,
  onError,
}: {
  source: string | number;
  focalY?: number;
  reducedEffects?: boolean;
  onReady: () => void;
  onError: (message?: string) => void;
}) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reducedEffects) {
      progress.setValue(0.35);
      return;
    }
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(progress, {
          toValue: 1,
          duration: 160_000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(progress, {
          toValue: 0,
          duration: 160_000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [progress, reducedEffects]);

  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [1.02, 1.07] });
  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-FILL_KEN_BURNS_PAN_PT, FILL_KEN_BURNS_PAN_PT],
  });
  const topPercent = `${Math.round((focalY ?? 0.44) * 100)}%` as `${number}%`;

  return (
    <View style={[StyleSheet.absoluteFill, styles.blackWall]}>
      <Animated.View
        style={[
          styles.fillOverscanBackdrop,
          { transform: [{ scale }, { translateX }] },
        ]}
      >
        <SafeArtworkImage
          source={source}
          contentFit="cover"
          contentPosition={{ top: topPercent, left: '50%' }}
          onReady={onReady}
          onError={onError}
        />
      </Animated.View>
    </View>
  );
}

/**
 * 16:9 Pan: displays the artwork at exact 16:9 edge-to-edge cover scale (no extra zoom) and
 * serenely pans across the overflow axis to reveal 100% of the portions otherwise cropped by 16:9.
 */
function FillPanCanvas({
  source,
  layout,
  reducedEffects,
  onReady,
  onError,
}: {
  source: string | number;
  layout: Extract<ArtworkLayout, { kind: 'fill-pan' }>;
  reducedEffects?: boolean;
  onReady: () => void;
  onError: (message?: string) => void;
}) {
  const { canvasRect, maxPanX, maxPanY } = layout;
  const hasSignificantPan = maxPanX >= 12 || maxPanY >= 12;
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reducedEffects) {
      // Calmly anchor near upper-center (preserves faces/horizons) under thermal throttling.
      progress.setValue(0.25);
      return;
    }
    const travelPt = Math.max(maxPanX, maxPanY) * 2;
    const legDurationMs = hasSignificantPan
      ? Math.round(Math.max(22_000, Math.min(68_000, (travelPt / 14) * 1000)))
      : 140_000;

    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(progress, {
          toValue: 1,
          duration: legDurationMs,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(progress, {
          toValue: 0,
          duration: legDurationMs,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [hasSignificantPan, maxPanX, maxPanY, progress, reducedEffects]);

  // Start at +maxPanY (top of image, so portraits open on the face) and pan cleanly to -maxPanY (bottom).
  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [maxPanX, -maxPanX],
  });
  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [maxPanY, -maxPanY],
  });
  const fallbackScale = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [1.0, hasSignificantPan ? 1.0 : 1.05],
  });

  return (
    <View style={[StyleSheet.absoluteFill, styles.blackWall]}>
      <Animated.View
        style={[
          styles.positioned,
          canvasRect,
          {
            transform: hasSignificantPan
              ? [{ translateX }, { translateY }]
              : [{ scale: fallbackScale }],
          },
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

/**
 * Detail Pan: 4K brushwork detail tour gliding slowly at ~1.9× magnification across
 * 4 regions of the high-resolution museum scan. Every OLED pixel stays continuously in motion.
 */
function DetailPanCanvas({
  source,
  reducedEffects,
  onReady,
  onError,
}: {
  source: string | number;
  reducedEffects?: boolean;
  onReady: () => void;
  onError: (message?: string) => void;
}) {
  const tx = useRef(new Animated.Value(-180)).current;
  const ty = useRef(new Animated.Value(-95)).current;
  const sc = useRef(new Animated.Value(1.88)).current;

  useEffect(() => {
    if (reducedEffects) {
      tx.setValue(0);
      ty.setValue(0);
      sc.setValue(1.5);
      return;
    }
    const glide = (toX: number, toY: number, toScale: number, duration: number) =>
      Animated.parallel([
        Animated.timing(tx, { toValue: toX, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(ty, { toValue: toY, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(sc, { toValue: toScale, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]);

    const loop = Animated.loop(
      Animated.sequence([
        glide(190, -80, 1.98, 22_000),
        glide(160, 110, 2.08, 22_000),
        glide(-170, 95, 1.94, 22_000),
        glide(-180, -95, 1.88, 22_000),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [reducedEffects, sc, tx, ty]);

  return (
    <View style={[StyleSheet.absoluteFill, styles.blackWall]}>
      <Animated.View
        style={[
          styles.fillOverscanBackdrop,
          { transform: [{ scale: sc }, { translateX: tx }, { translateY: ty }] },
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

function SurfaceTexture({
  style,
  eveningScrimOpacity,
  vignetteOffset,
}: {
  style: MatStyle;
  eveningScrimOpacity: number;
  vignetteOffset?: VignetteOffset;
}) {
  const textureSource = style.surfaceKind === 'linen' ? LINEN_WEAVE : PAPER_GRAIN;
  const lightSource = style.useSalonSpotlight ? SALON_SPOTLIGHT : GALLERY_VIGNETTE;
  const vx = vignetteOffset?.x ?? 0;
  const vy = vignetteOffset?.y ?? 0;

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
          style={[
            styles.anchoredVignette,
            {
              opacity: style.vignetteOpacity,
              transform: [{ translateX: vx }, { translateY: vy }],
            },
          ]}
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

function TexturedFrameRails({ material, railWidth }: { material: RailMaterial; railWidth: number }) {
  const tex = RAIL_TEXTURES[material];
  return (
    <>
      <View pointerEvents="none" style={[styles.rail, { top: 0, left: 0, right: 0, height: railWidth }]}>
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

      <View pointerEvents="none" style={[styles.rail, { bottom: 0, left: 0, right: 0, height: railWidth }]}>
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
    <View style={[styles.artwork, rect, { backgroundColor: '#111' }, bevelStyle]}>
      {children}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { boxShadow: recessShadow }]} />
    </View>
  );
}

type FrameLayerProps = {
  entry: CatalogueEntry;
  companion?: CatalogueEntry;
  layout: ArtworkLayout;
  source: string | number;
  eveningScrimOpacity: number;
  reducedEffects?: boolean;
  onReady: () => void;
  onError: (message?: string) => void;
};

/**
 * Renders a 2-up portrait Gallery Diptych, waiting for BOTH images (up to 6s) before
 * announcing readiness, and falling back cleanly to a single centered frame if the companion fails.
 */
function DiptychCanvas({
  primarySource,
  companionSource,
  layout,
  eveningScrimOpacity,
  onReady,
  onError,
}: {
  primarySource: string | number;
  companionSource: string | number;
  layout: Extract<ArtworkLayout, { kind: 'diptych' }>;
  eveningScrimOpacity: number;
  onReady: () => void;
  onError: (message?: string) => void;
}) {
  const [companionFailed, setCompanionFailed] = useState(false);
  const primaryReadyRef = useRef(false);
  const companionReadyRef = useRef(false);
  const notifiedRef = useRef(false);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  const notifyIfReady = useCallback(() => {
    if (notifiedRef.current) return;
    if (primaryReadyRef.current && companionReadyRef.current) {
      notifiedRef.current = true;
      onReadyRef.current();
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (primaryReadyRef.current && !companionReadyRef.current) {
        setCompanionFailed(true);
        companionReadyRef.current = true;
        notifyIfReady();
      }
    }, DIPTYCH_COMPANION_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [notifyIfReady]);

  const { style, leftRect, rightRect, vignetteOffset } = layout;
  const singleRect = {
    left: (leftRect.left + rightRect.left + rightRect.width - leftRect.width) / 2,
    top: leftRect.top,
    width: leftRect.width,
    height: leftRect.height,
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      <View
        pointerEvents="none"
        style={[styles.overscanBackdrop, { backgroundColor: style.wallColor ?? '#18191b' }]}
      >
        <SurfaceTexture
          style={style}
          eveningScrimOpacity={eveningScrimOpacity}
          vignetteOffset={vignetteOffset}
        />
      </View>
      <View
        style={[
          styles.positioned,
          companionFailed ? singleRect : leftRect,
          { boxShadow: '0px 26px 64px rgba(0, 0, 0, 0.78), 0px 8px 20px rgba(0, 0, 0, 0.48)' },
        ]}
      >
        <View
          style={[
            StyleSheet.absoluteFill,
            styles.clipped,
            { backgroundColor: '#111', borderWidth: 1, borderColor: style.cutLineColor },
          ]}
        >
          <SafeArtworkImage
            source={primarySource}
            onReady={() => {
              primaryReadyRef.current = true;
              notifyIfReady();
            }}
            onError={onError}
          />
        </View>
      </View>
      {!companionFailed && (
        <View
          style={[
            styles.positioned,
            rightRect,
            { boxShadow: '0px 26px 64px rgba(0, 0, 0, 0.78), 0px 8px 20px rgba(0, 0, 0, 0.48)' },
          ]}
        >
          <View
            style={[
              StyleSheet.absoluteFill,
              styles.clipped,
              { backgroundColor: '#111', borderWidth: 1, borderColor: style.cutLineColor },
            ]}
          >
            <SafeArtworkImage
              source={companionSource}
              onReady={() => {
                companionReadyRef.current = true;
                notifyIfReady();
              }}
              onError={() => {
                setCompanionFailed(true);
                companionReadyRef.current = true;
                notifyIfReady();
              }}
            />
          </View>
        </View>
      )}
    </View>
  );
}

function FramedArtworkLayer({
  entry,
  companion,
  layout,
  source,
  eveningScrimOpacity,
  reducedEffects,
  onReady,
  onError,
}: FrameLayerProps) {
  const image = <SafeArtworkImage source={source} onReady={onReady} onError={onError} />;

  if (layout.kind === 'fill-screen') {
    return (
      <FillScreenCanvas
        source={source}
        focalY={entry.focalY}
        reducedEffects={reducedEffects}
        onReady={onReady}
        onError={onError}
      />
    );
  }

  if (layout.kind === 'fill-pan') {
    return (
      <FillPanCanvas
        source={source}
        layout={layout}
        reducedEffects={reducedEffects}
        onReady={onReady}
        onError={onError}
      />
    );
  }

  if (layout.kind === 'detail-pan') {
    return (
      <DetailPanCanvas
        source={source}
        reducedEffects={reducedEffects}
        onReady={onReady}
        onError={onError}
      />
    );
  }

  if (layout.kind === 'full-bleed') {
    return (
      <View style={StyleSheet.absoluteFill}>
        <View pointerEvents="none" style={[styles.overscanBackdrop, styles.blackWall]} />
        <View style={[styles.artwork, layout.placement]}>{image}</View>
      </View>
    );
  }

  if (layout.kind === 'diptych') {
    const companionSource = companion?.localSource ?? companion?.url ?? source;
    return (
      <DiptychCanvas
        primarySource={source}
        companionSource={companionSource}
        layout={layout}
        eveningScrimOpacity={eveningScrimOpacity}
        onReady={onReady}
        onError={onError}
      />
    );
  }

  if (layout.kind === 'ambient-glow') {
    const { style, canvasRect, vignetteOffset } = layout;
    return (
      <View style={StyleSheet.absoluteFill}>
        <View pointerEvents="none" style={[styles.overscanBackdrop, styles.blackWall]}>
          <FastAmbientBackdrop entry={entry} reducedEffects={reducedEffects} />
          {eveningScrimOpacity > 0 && (
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: `rgba(0, 0, 0, ${eveningScrimOpacity * 0.4})` },
              ]}
            />
          )}
          <Image
            source={GALLERY_VIGNETTE}
            contentFit="fill"
            pointerEvents="none"
            style={[
              styles.anchoredVignette,
              {
                opacity: Math.min(0.46, style.vignetteOpacity),
                transform: [{ translateX: vignetteOffset.x }, { translateY: vignetteOffset.y }],
              },
            ]}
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
          <View style={[StyleSheet.absoluteFill, styles.clipped, { backgroundColor: '#111' }]}>
            {image}
          </View>
        </View>
      </View>
    );
  }

  if (layout.kind === 'wall-canvas') {
    const { style, canvasRect, vignetteOffset } = layout;
    return (
      <View style={StyleSheet.absoluteFill}>
        <View
          pointerEvents="none"
          style={[styles.overscanBackdrop, { backgroundColor: style.wallColor ?? '#16241d' }]}
        >
          <SurfaceTexture
            style={style}
            eveningScrimOpacity={eveningScrimOpacity}
            vignetteOffset={vignetteOffset}
          />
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
    const { style, outerRect, artworkRect, railWidth, vignetteOffset } = layout;
    return (
      <View style={StyleSheet.absoluteFill}>
        <View
          pointerEvents="none"
          style={[styles.overscanBackdrop, { backgroundColor: style.wallColor ?? '#1e1c1a' }]}
        >
          <SurfaceTexture
            style={{ ...style, grainOpacity: 0.28, vignetteOpacity: style.vignetteOpacity }}
            eveningScrimOpacity={eveningScrimOpacity}
            vignetteOffset={vignetteOffset}
          />
        </View>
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
          <TexturedFrameRails material={style.railMaterial ?? 'walnut'} railWidth={railWidth} />
          <View
            style={[
              styles.positioned,
              artworkRect,
              { boxShadow: '0px 6px 16px rgba(0, 0, 0, 0.85)' },
            ]}
          >
            <View
              style={[
                StyleSheet.absoluteFill,
                styles.clipped,
                { backgroundColor: '#111', borderWidth: 1, borderColor: style.cutLineColor },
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
    const { style, outerRect, artworkRect, railWidth, vignetteOffset } = layout;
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
            vignetteOffset={vignetteOffset}
          />
        </View>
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
            {/* Mat-only OLED luminance cap keeps bright cream linen/bevels subdued without darkening the painting. */}
            {style.matLuminanceCap ? (
              <View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  { backgroundColor: `rgba(0, 0, 0, ${style.matLuminanceCap})` },
                ]}
              />
            ) : null}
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
          <TexturedFrameRails material={style.railMaterial ?? 'oak'} railWidth={railWidth} />
        </View>
      </View>
    );
  }

  // Full-screen archival mat (`kind === 'mat'`: Obsidian Mat)
  const { style, placement: artRect, vignetteOffset } = layout;
  return (
    <View style={StyleSheet.absoluteFill}>
      <View pointerEvents="none" style={[styles.overscanBackdrop, { backgroundColor: style.matColor }]}>
        <SurfaceTexture
          style={style}
          eveningScrimOpacity={eveningScrimOpacity}
          vignetteOffset={vignetteOffset}
        />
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
  reducedEffects = false,
  onDisplay,
  onError,
}: Props) {
  const { entry, companion, layout, requestId } = shown;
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
  const onDisplayRef = useRef(onDisplay);
  onDisplayRef.current = onDisplay;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const startLayerFadeIn = useCallback((layerId: number, opacity: Animated.Value) => {
    if (fadingLayersRef.current.has(layerId)) return;
    fadingLayersRef.current.add(layerId);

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
      const base =
        [...prev].reverse().find((l) => readyLayersRef.current.has(l.id)) ?? prev[0];
      if (!base) {
        newOpacity.setValue(1);
        return [{ id: newId, layout, opacity: newOpacity }];
      }
      base.opacity.stopAnimation();
      base.opacity.setValue(1);
      // Keep the ready base solidly visible until the replacement layer explicitly fires onReady!
      return [base, { id: newId, layout, opacity: newOpacity }];
    });
  }, [layout]);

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
      } else if (layerId > 0) {
        // Discard a failed replacement frame-switch layer so the previously rendered image stays intact.
        setLayers((prev) => (prev.length > 1 ? prev.filter((l) => l.id !== layerId) : prev));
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
            entry={entry}
            companion={companion}
            layout={layer.layout}
            source={source}
            eveningScrimOpacity={eveningScrimOpacity}
            reducedEffects={reducedEffects}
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
  fillOverscanBackdrop: {
    position: 'absolute',
    top: -FILL_OVERSCAN_PT,
    bottom: -FILL_OVERSCAN_PT,
    left: -FILL_OVERSCAN_PT,
    right: -FILL_OVERSCAN_PT,
  },
  anchoredVignette: {
    position: 'absolute',
    top: '-10%',
    bottom: '-10%',
    left: '-10%',
    right: '-10%',
  },
  fullTexture: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
  },
  positioned: {
    position: 'absolute',
  },
  clipped: {
    overflow: 'hidden',
  },
  rail: {
    position: 'absolute',
    overflow: 'hidden',
  },
  artwork: {
    position: 'absolute',
    overflow: 'hidden',
  },
});
