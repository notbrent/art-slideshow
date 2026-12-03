import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import type { FrameMetrics, FrameStyle } from './frame';
import type { Placement } from './session';
import type { Shown } from './sessionController';

type Props = {
  shown: Shown;
  eveningScrimOpacity?: number;
  onDisplay: (requestId: number) => void;
  onError: (requestId: number) => void;
};

type FrameBoxProps = {
  style: FrameStyle;
  metrics: FrameMetrics;
  artworkRect: Placement;
  eveningScrimOpacity: number;
  image: React.ReactNode;
};

function FrameSurround({ style, metrics, artworkRect, eveningScrimOpacity, image }: FrameBoxProps) {
  const { frameWidth, filletWidth, bevelWidth } = metrics;
  const innerRimInset = frameWidth + filletWidth;
  const bevelRect = {
    left: artworkRect.left - bevelWidth,
    top: artworkRect.top - bevelWidth,
    width: artworkRect.width + bevelWidth * 2,
    height: artworkRect.height + bevelWidth * 2,
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      {/* Archival passe-partout mat */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: style.mat }]} />

      {/* Gentle evening scrim over the mat/frame only (keeps artwork colors untouched) */}
      {eveningScrimOpacity > 0 && (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(0, 0, 0, ${eveningScrimOpacity})` }]}
        />
      )}

      {/* Outer 45° mitered picture-frame molding */}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderWidth: frameWidth,
            borderTopColor: style.frameTop,
            borderLeftColor: style.frameSides,
            borderRightColor: style.frameSides,
            borderBottomColor: style.frameBottom,
          },
        ]}
      />

      {/* Subtle inner fillet / rabbet step */}
      <View
        pointerEvents="none"
        style={[
          styles.inset,
          {
            top: frameWidth,
            right: frameWidth,
            bottom: frameWidth,
            left: frameWidth,
            borderWidth: filletWidth,
            borderTopColor: style.frameBottom,
            borderLeftColor: style.fillet,
            borderRightColor: style.fillet,
            borderBottomColor: style.fillet,
          },
        ]}
      />

      {/* Soft inset gallery shadow cast by the frame molding onto the mat board */}
      <View
        pointerEvents="none"
        style={[
          styles.inset,
          {
            top: innerRimInset,
            right: innerRimInset,
            bottom: innerRimInset,
            left: innerRimInset,
            boxShadow: 'inset 0px 10px 24px rgba(0, 0, 0, 0.34), inset 6px 0px 16px rgba(0, 0, 0, 0.18)',
          },
        ]}
      />

      {/* 45° beveled mat opening around the recessed artwork */}
      <View
        style={[
          styles.artwork,
          bevelRect,
          {
            borderWidth: bevelWidth,
            borderTopColor: style.bevelShadow,
            borderLeftColor: style.bevelShadow,
            borderRightColor: style.bevelHighlight,
            borderBottomColor: style.bevelHighlight,
            backgroundColor: '#111',
          },
        ]}
      >
        {image}
        {/* Soft inner recess shadow cast by the mat board onto the artwork */}
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              boxShadow: 'inset 0px 5px 12px rgba(0, 0, 0, 0.42), inset 3px 0px 8px rgba(0, 0, 0, 0.24)',
            },
          ]}
        />
      </View>
    </View>
  );
}

/**
 * Renders an artwork in one of three layouts:
 * - `minimal`: edge-to-edge on pure black
 * - `full-frame`: full-screen museum frame + archival mat
 * - `floating`: compact framed + matted piece floating on pure black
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

  if (layout.kind === 'minimal') {
    return (
      <View style={[StyleSheet.absoluteFill, styles.blackWall]}>
        <View style={[styles.artwork, layout.placement]}>{image}</View>
      </View>
    );
  }

  if (layout.kind === 'floating') {
    return (
      <View style={[StyleSheet.absoluteFill, styles.blackWall]}>
        <View
          style={[
            styles.floatingFrame,
            layout.outerRect,
            {
              boxShadow: '0px 18px 44px rgba(0, 0, 0, 0.72)',
            },
          ]}
        >
          <FrameSurround
            style={layout.style}
            metrics={layout.metrics}
            artworkRect={layout.artworkRect}
            eveningScrimOpacity={eveningScrimOpacity}
            image={image}
          />
        </View>
      </View>
    );
  }

  return (
    <FrameSurround
      style={layout.style}
      metrics={layout.metrics}
      artworkRect={layout.placement}
      eveningScrimOpacity={eveningScrimOpacity}
      image={image}
    />
  );
}

const styles = StyleSheet.create({
  blackWall: {
    backgroundColor: '#000',
  },
  inset: {
    position: 'absolute',
  },
  floatingFrame: {
    position: 'absolute',
  },
  artwork: {
    position: 'absolute',
    overflow: 'hidden',
  },
});
