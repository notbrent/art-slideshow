import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { formatArtist } from './ambiance';
import type { CatalogueEntry } from './catalogue';

export type PlacardMode = 'hidden' | 'caption' | 'full';

const LIQUID_GLASS_SUPPORTED = isLiquidGlassAvailable();

const FULL_PANEL_WIDTH = 1200;
const CAPTION_PANEL_WIDTH = 1060;
const PANEL_HORIZONTAL_PADDING = 30;
const CONTROL_GAP = 10;
const FRAME_TILE_WIDTH = 250;
const RESIZE_TILE_WIDTH = 194;
const COLLECTION_TILE_WIDTH = 250;
const ACTION_TILE_WIDTH = 132;

type GlassSurfaceProps = {
  style?: StyleProp<ViewStyle>;
  tintColor?: string;
  children: ReactNode;
};

/**
 * Native tvOS 26+ Liquid Glass surface (`UIGlassEffect` via `expo-glass-effect`),
 * falling back cleanly to native `UIBlurEffect` (`expo-blur`) on older tvOS releases.
 */
function GlassSurface({ style, tintColor = 'rgba(16, 15, 14, 0.36)', children }: GlassSurfaceProps) {
  if (LIQUID_GLASS_SUPPORTED) {
    return (
      <GlassView
        glassEffectStyle="regular"
        colorScheme="dark"
        tintColor={tintColor}
        style={style}
      >
        {children}
      </GlassView>
    );
  }

  return (
    <BlurView
      tint="systemUltraThinMaterialDark"
      intensity={74}
      style={[style, styles.blurFallback]}
    >
      {children}
    </BlurView>
  );
}

type PlacardProps = {
  entry: CatalogueEntry;
  roomTitle: string;
  frameLabel: string;
  resizeLabel: string;
  collectionLabel: string;
  mode: PlacardMode;
  isFavorite: boolean;
  isHeld: boolean;
  /** Subtle horizontal offset (in pt) used only on the brief auto-caption for OLED wear safety. */
  jitterX: number;
  /** Toast message rendered inside the modal layer while the full placard is open. */
  toastMessage?: string | null;
  onDismiss: () => void;
  onCycleFrame: () => void;
  onCycleResize: () => void;
  onCycleCollection: () => void;
  onToggleFavorite: () => void;
  onToggleHold: () => void;
  onHideArtwork: () => void;
  onInteraction: () => void;
};

type SelectorTileProps = {
  eyebrow: string;
  value: string;
  width: number;
  focusable: boolean;
  preferredFocus?: boolean;
  onPress: () => void;
  onFocus: () => void;
};

function SelectorTile({
  eyebrow,
  value,
  width,
  focusable,
  preferredFocus,
  onPress,
  onFocus,
}: SelectorTileProps) {
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focusable) setFocused(false);
  }, [focusable]);

  return (
    <Pressable
      focusable={focusable}
      hasTVPreferredFocus={preferredFocus}
      tvParallaxProperties={{ enabled: false }}
      onFocus={() => {
        setFocused(true);
        onFocus();
      }}
      onBlur={() => setFocused(false)}
      onPress={onPress}
      style={[styles.tile, styles.selectorTile, { width }, focused && styles.tileFocused]}
    >
      <View style={styles.selectorTopRow}>
        <Text style={[styles.selectorEyebrow, focused && styles.selectorEyebrowFocused]}>
          {eyebrow}
        </Text>
        <Text style={[styles.selectorArrows, focused && styles.selectorArrowsFocused]}>‹ ›</Text>
      </View>
      <Text
        style={[styles.selectorValue, focused && styles.selectorValueFocused]}
        numberOfLines={1}
      >
        {value}
      </Text>
    </Pressable>
  );
}

type ActionTileProps = {
  icon: string;
  label: string;
  width: number;
  active?: boolean;
  focusable: boolean;
  onPress: () => void;
  onFocus: () => void;
};

function ActionTile({ icon, label, width, active, focusable, onPress, onFocus }: ActionTileProps) {
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focusable) setFocused(false);
  }, [focusable]);

  return (
    <Pressable
      focusable={focusable}
      tvParallaxProperties={{ enabled: false }}
      onFocus={() => {
        setFocused(true);
        onFocus();
      }}
      onBlur={() => setFocused(false)}
      onPress={onPress}
      style={[
        styles.tile,
        styles.actionTile,
        { width },
        active && styles.tileActive,
        focused && styles.tileFocused,
      ]}
    >
      <Text
        style={[
          styles.actionIcon,
          active && styles.actionIconActive,
          focused && styles.actionIconFocused,
        ]}
      >
        {icon}
      </Text>
      <Text
        style={[
          styles.actionLabel,
          active && styles.actionLabelActive,
          focused && styles.actionLabelFocused,
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Quiet, couch-legible Apple TV Liquid Glass museum placard with two OLED-safe states:
 * - `caption`: understated fixed-width glass strip shown briefly (~6s) when a piece appears, then fades to 0.
 * - `full`: fixed-width architectural Liquid Glass slab opened via Down or Select with artwork details
 *   and 5 locked-width control tiles that never shift when navigating or cycling options.
 */
export function MuseumPlacard({
  entry,
  roomTitle,
  frameLabel,
  resizeLabel,
  collectionLabel,
  mode,
  isFavorite,
  isHeld,
  jitterX,
  toastMessage,
  onDismiss,
  onCycleFrame,
  onCycleResize,
  onCycleCollection,
  onToggleFavorite,
  onToggleHold,
  onHideArtwork,
  onInteraction,
}: PlacardProps) {
  const { width: screenWidth } = useWindowDimensions();
  const isCaption = mode === 'caption';
  const isFull = mode === 'full';
  const captionOpacity = useRef(new Animated.Value(0)).current;

  const artist = formatArtist(entry.artist);

  useEffect(() => {
    Animated.timing(captionOpacity, {
      toValue: isCaption ? 1 : 0,
      duration: isCaption ? 220 : 480,
      useNativeDriver: true,
    }).start();
  }, [captionOpacity, isCaption]);

  const subtitleParts = [artist.name || 'Artist unknown', entry.date].filter(Boolean);
  const formattedTechnique = entry.technique
    ? entry.technique.charAt(0).toUpperCase() + entry.technique.slice(1)
    : '';
  const detailParts = [formattedTechnique, artist.detail].filter(Boolean);
  const accessibilityLabel = [entry.title, ...subtitleParts, 'Cleveland Museum of Art'].join('. ');

  // Strictly fixed widths on Apple TV (1920x1080), gracefully scaled only on narrower test windows.
  const fullWidth = Math.min(FULL_PANEL_WIDTH, Math.max(760, screenWidth - 160));
  const captionWidth = Math.min(CAPTION_PANEL_WIDTH, Math.max(680, screenWidth - 160));
  const tileScale = fullWidth / FULL_PANEL_WIDTH;
  const frameWidth = Math.floor(FRAME_TILE_WIDTH * tileScale);
  const resizeWidth = Math.floor(RESIZE_TILE_WIDTH * tileScale);
  const collectionWidth = Math.floor(COLLECTION_TILE_WIDTH * tileScale);
  const actionWidth = Math.floor(ACTION_TILE_WIDTH * tileScale);

  return (
    <>
      <Animated.View
        pointerEvents="none"
        accessible={isCaption}
        accessibilityLiveRegion="polite"
        accessibilityLabel={accessibilityLabel}
        style={[
          styles.placardWrap,
          {
            opacity: captionOpacity,
            transform: [{ translateX: jitterX }],
          },
        ]}
      >
        <GlassSurface
          tintColor="rgba(14, 14, 16, 0.34)"
          style={[styles.captionCard, { width: captionWidth }]}
        >
          <View style={styles.captionTextCol}>
            <Text style={styles.captionTitle} numberOfLines={1}>
              {entry.title || 'Untitled'}
            </Text>
            <Text style={styles.captionMeta} numberOfLines={1}>
              {subtitleParts.join('  ·  ')}
            </Text>
          </View>
          <View style={styles.captionRightCol}>
            {isFavorite && <Text style={styles.badge}>★</Text>}
            {isHeld && <Text style={styles.badge}>❚❚</Text>}
            <Text style={styles.captionHint}>▼ or Select for options</Text>
          </View>
        </GlassSurface>
      </Animated.View>

      <Modal
        transparent
        animationType="fade"
        visible={isFull}
        onRequestClose={onDismiss}
      >
        <View style={styles.modalBackdrop}>
          <StatusPill message={toastMessage ?? null} />
          <GlassSurface
            tintColor="rgba(16, 15, 14, 0.38)"
            style={[styles.placardCard, { width: fullWidth }]}
          >
            <View style={styles.headerRow}>
              <View style={styles.headerMetaCol}>
                <View style={styles.eyebrowRow}>
                  <Text style={styles.eyebrow}>{roomTitle.toUpperCase()}</Text>
                  {isFavorite && <Text style={styles.badge}>★ FAVORITE</Text>}
                  {isHeld && <Text style={styles.badge}>❚❚ HELD</Text>}
                </View>
                <Text style={styles.title} numberOfLines={1}>
                  {entry.title || 'Untitled'}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {subtitleParts.join('  ·  ')}
                </Text>
                <Text style={styles.detail} numberOfLines={1}>
                  {detailParts.length > 0 ? detailParts.join('  ·  ') : ' '}
                </Text>
              </View>
              <View style={styles.headerSourceCol}>
                <Text style={styles.sourceTitle}>Cleveland Museum of Art</Text>
                <Text style={styles.sourceSub}>CC0 Open Access</Text>
              </View>
            </View>

            <View style={styles.controlsRow}>
              <SelectorTile
                eyebrow="FRAME"
                value={frameLabel}
                width={frameWidth}
                focusable={isFull}
                preferredFocus={isFull}
                onPress={onCycleFrame}
                onFocus={onInteraction}
              />
              <SelectorTile
                eyebrow="RESIZE"
                value={resizeLabel}
                width={resizeWidth}
                focusable={isFull}
                onPress={onCycleResize}
                onFocus={onInteraction}
              />
              <SelectorTile
                eyebrow="COLLECTION"
                value={collectionLabel}
                width={collectionWidth}
                focusable={isFull}
                onPress={onCycleCollection}
                onFocus={onInteraction}
              />
              <ActionTile
                icon={isFavorite ? '★' : '☆'}
                label={isFavorite ? 'Favorited' : 'Favorite'}
                width={actionWidth}
                active={isFavorite}
                focusable={isFull}
                onPress={onToggleFavorite}
                onFocus={onInteraction}
              />
              <ActionTile
                icon={isHeld ? '▸' : '❚❚'}
                label={isHeld ? 'Resume' : 'Hold'}
                width={actionWidth}
                active={isHeld}
                focusable={isFull}
                onPress={onToggleHold}
                onFocus={onInteraction}
              />
              <ActionTile
                icon="✕"
                label="Hide"
                width={actionWidth}
                focusable={isFull}
                onPress={onHideArtwork}
                onFocus={onInteraction}
              />
            </View>

            <View style={styles.footerRow}>
              <Text style={styles.hints}>◀ ▶ Move   ·   Select Apply   ·   ▲ ▼ or Back Close</Text>
            </View>
          </GlassSurface>
        </View>
      </Modal>
    </>
  );
}

type ToastProps = {
  message: string | null;
};

/** Brief understated Liquid Glass status pill for remote gestures. */
export function StatusPill({ message }: ToastProps) {
  const opacity = useRef(new Animated.Value(0)).current;
  const lastMessage = useRef<string>('');
  if (message) lastMessage.current = message;

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: message ? 1 : 0,
      duration: message ? 180 : 420,
      useNativeDriver: true,
    }).start();
  }, [message, opacity]);

  if (!lastMessage.current) return null;

  return (
    <Animated.View pointerEvents="none" style={[styles.toastWrap, { opacity }]}>
      <GlassSurface tintColor="rgba(16, 15, 14, 0.42)" style={styles.toastPill}>
        <Text style={styles.toastText}>{lastMessage.current}</Text>
      </GlassSurface>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  blurFallback: {
    overflow: 'hidden',
    backgroundColor: 'rgba(14, 14, 16, 0.56)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'transparent',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingBottom: 54,
  },
  placardWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 54,
    alignItems: 'center',
    zIndex: 10,
  },
  captionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 24,
    borderRadius: 20,
    borderCurve: 'continuous',
    paddingHorizontal: 30,
    paddingVertical: 18,
  },
  captionTextCol: {
    flex: 1,
    minWidth: 0,
  },
  captionTitle: {
    color: '#faf7f1',
    fontSize: 24,
    fontWeight: '600',
    lineHeight: 30,
  },
  captionMeta: {
    color: 'rgba(236, 231, 222, 0.78)',
    fontSize: 18,
    marginTop: 2,
  },
  captionRightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  captionHint: {
    color: 'rgba(232, 226, 216, 0.64)',
    fontSize: 15,
    letterSpacing: 0.3,
  },
  placardCard: {
    borderRadius: 30,
    borderCurve: 'continuous',
    paddingHorizontal: PANEL_HORIZONTAL_PADDING,
    paddingTop: 28,
    paddingBottom: 20,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 28,
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.14)',
  },
  headerMetaCol: {
    flex: 1,
    minWidth: 0,
  },
  headerSourceCol: {
    width: 224,
    alignItems: 'flex-end',
    paddingTop: 2,
  },
  sourceTitle: {
    color: 'rgba(240, 234, 224, 0.66)',
    fontSize: 15,
    fontWeight: '500',
  },
  sourceSub: {
    color: 'rgba(240, 234, 224, 0.44)',
    fontSize: 13,
    marginTop: 3,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 6,
  },
  eyebrow: {
    color: 'rgba(240, 234, 222, 0.66)',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 2,
  },
  badge: {
    color: '#e5cf9f',
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 1.2,
  },
  title: {
    color: '#fbf9f5',
    fontSize: 32,
    fontWeight: '600',
    lineHeight: 38,
    marginBottom: 4,
  },
  meta: {
    color: 'rgba(244, 240, 232, 0.86)',
    fontSize: 21,
    fontWeight: '400',
    lineHeight: 27,
  },
  detail: {
    color: 'rgba(226, 220, 210, 0.62)',
    fontSize: 16,
    lineHeight: 22,
    marginTop: 2,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: CONTROL_GAP,
    marginTop: 20,
  },
  tile: {
    height: 82,
    borderRadius: 16,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    justifyContent: 'center',
  },
  tileActive: {
    backgroundColor: 'rgba(222, 200, 156, 0.18)',
    borderColor: 'rgba(228, 208, 166, 0.50)',
  },
  tileFocused: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderColor: '#ffffff',
  },
  selectorTile: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  selectorTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  selectorEyebrow: {
    color: 'rgba(240, 235, 226, 0.62)',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 1.4,
  },
  selectorEyebrowFocused: {
    color: 'rgba(20, 19, 18, 0.56)',
  },
  selectorArrows: {
    color: 'rgba(240, 235, 226, 0.44)',
    fontSize: 15,
    fontWeight: '500',
  },
  selectorArrowsFocused: {
    color: 'rgba(20, 19, 18, 0.48)',
  },
  selectorValue: {
    color: '#faf7f1',
    fontSize: 19,
    fontWeight: '600',
    lineHeight: 24,
  },
  selectorValueFocused: {
    color: '#141312',
  },
  actionTile: {
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 5,
  },
  actionIcon: {
    color: 'rgba(248, 244, 236, 0.90)',
    fontSize: 20,
    fontWeight: '500',
    lineHeight: 24,
  },
  actionIconActive: {
    color: '#ead6aa',
  },
  actionIconFocused: {
    color: '#141312',
  },
  actionLabel: {
    color: 'rgba(240, 235, 226, 0.78)',
    fontSize: 15,
    fontWeight: '500',
  },
  actionLabelActive: {
    color: '#f2e3c0',
  },
  actionLabelFocused: {
    color: '#201e1b',
    fontWeight: '600',
  },
  footerRow: {
    alignItems: 'flex-end',
    marginTop: 15,
  },
  hints: {
    color: 'rgba(238, 232, 222, 0.52)',
    fontSize: 14,
    letterSpacing: 0.2,
  },
  toastWrap: {
    position: 'absolute',
    top: 54,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 11,
  },
  toastPill: {
    borderRadius: 999,
    borderCurve: 'continuous',
    paddingHorizontal: 28,
    paddingVertical: 13,
  },
  toastText: {
    color: '#f6f2ea',
    fontSize: 19,
    fontWeight: '500',
    letterSpacing: 0.3,
  },
});
