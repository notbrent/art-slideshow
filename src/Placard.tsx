import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TVFocusGuideView,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { formatArtist } from './ambiance';
import { museumDisplayName, type CatalogueEntry } from './catalogue';
import type { ExhibitionId, GalleryFilters } from './curation';
import { ExhibitionsOverlay } from './ExhibitionsOverlay';
import type { PanelLayout } from './preferences';

export type PlacardMode = 'hidden' | 'caption' | 'full' | 'exhibitions';

const LIQUID_GLASS_SUPPORTED = isLiquidGlassAvailable();

const DECK_WIDTH = 1080;
const CAPTION_WIDTH = 980;
const SIDEBAR_WIDTH = 436;

const SERIF_FONT = 'Georgia';

type GlassSurfaceProps = {
  style?: StyleProp<ViewStyle>;
  tintColor?: string;
  glassStyle?: 'regular' | 'clear';
  children: ReactNode;
};

/**
 * Native tvOS 26+ Liquid Glass surface (`UIGlassEffect` via `expo-glass-effect`),
 * falling back cleanly to native `UIBlurEffect` (`expo-blur`) on older tvOS releases.
 */
function GlassSurface({
  style,
  tintColor = 'rgba(20, 20, 24, 0.16)',
  glassStyle = 'regular',
  children,
}: GlassSurfaceProps) {
  if (LIQUID_GLASS_SUPPORTED) {
    return (
      <GlassView
        glassEffectStyle={glassStyle}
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

function TvIcon({
  name,
  size,
  color,
  weight = 'regular',
}: {
  name: SFSymbol;
  size: number;
  color: string;
  weight?: 'light' | 'regular' | 'medium' | 'semibold';
}) {
  return (
    <SymbolView
      name={name}
      size={size}
      weight={weight}
      scale="medium"
      tintColor={color}
      type="hierarchical"
      resizeMode="scaleAspectFit"
    />
  );
}

type PlacardProps = {
  entry: CatalogueEntry;
  roomTitle: string;
  frameLabel: string;
  collectionLabel: string;
  panelLayout: PanelLayout;
  autoCaption: boolean;
  mode: PlacardMode;
  isFavorite: boolean;
  isHeld: boolean;
  /** Subtle horizontal offset (in pt) used only on the brief auto-caption for OLED wear safety. */
  jitterX: number;
  /** Toast message rendered inside the modal layer while the full placard is open. */
  toastMessage?: string | null;
  galleryFilters: GalleryFilters;
  matchingCount: number;
  totalPaintingsCount: number;
  favoriteCount: number;
  onDismiss: () => void;
  onCycleFrame: () => void;
  onOpenExhibitions: () => void;
  onSelectExhibition: (id: Exclude<ExhibitionId, 'all'>) => void;
  onCycleMuseum: () => void;
  onCycleSubject: () => void;
  onCycleOrientation: () => void;
  onCycleMood: () => void;
  onCyclePace: () => void;
  onToggleAutoCaption: () => void;
  onTogglePanelLayout: () => void;
  onToggleFavorite: () => void;
  onToggleHold: () => void;
  onHideArtwork: () => void;
  onInteraction: () => void;
};

type CircleActionButtonProps = {
  icon: SFSymbol;
  active?: boolean;
  focusable: boolean;
  onPress: () => void;
  onFocus: () => void;
};

function CircleActionButton({
  icon,
  active,
  focusable,
  onPress,
  onFocus,
}: CircleActionButtonProps) {
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focusable) setFocused(false);
  }, [focusable]);

  const iconColor = focused
    ? '#141312'
    : active
      ? '#f1d096'
      : 'rgba(248, 244, 236, 0.92)';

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
        styles.circleBtn,
        active && styles.circleBtnActive,
        focused && styles.circleBtnFocused,
      ]}
    >
      <TvIcon name={icon} size={22} color={iconColor} weight="regular" />
    </Pressable>
  );
}

type DeckSegmentProps = {
  icon: SFSymbol;
  primary: string;
  secondary?: string;
  width: number;
  focusable: boolean;
  preferredFocus?: boolean;
  onPress: () => void;
  onFocus: () => void;
};

function DeckSegment({
  icon,
  primary,
  secondary,
  width,
  focusable,
  preferredFocus,
  onPress,
  onFocus,
}: DeckSegmentProps) {
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focusable) setFocused(false);
  }, [focusable]);

  const iconColor = focused ? '#141312' : 'rgba(246, 242, 234, 0.88)';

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
      style={[styles.deckSegment, { width }, focused && styles.deckSegmentFocused]}
    >
      <View style={styles.deckSegLeft}>
        <TvIcon name={icon} size={20} color={iconColor} weight="regular" />
        <Text
          style={[styles.deckSegValue, focused && styles.deckSegValueFocused]}
          numberOfLines={1}
        >
          {primary}
        </Text>
      </View>
      {secondary ? (
        <Text
          style={[styles.deckSegLabel, focused && styles.deckSegLabelFocused]}
          numberOfLines={1}
        >
          {secondary}
        </Text>
      ) : null}
    </Pressable>
  );
}

type SidebarRowProps = {
  icon: SFSymbol;
  label: string;
  value: string;
  focusable: boolean;
  preferredFocus?: boolean;
  onPress: () => void;
  onFocus: () => void;
};

function SidebarRow({
  icon,
  label,
  value,
  focusable,
  preferredFocus,
  onPress,
  onFocus,
}: SidebarRowProps) {
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focusable) setFocused(false);
  }, [focusable]);

  const iconColor = focused ? '#141312' : 'rgba(246, 242, 234, 0.86)';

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
      style={[styles.sidebarRow, focused && styles.sidebarRowFocused]}
    >
      <View style={styles.sidebarRowLeft}>
        <TvIcon name={icon} size={20} color={iconColor} weight="regular" />
        <Text style={[styles.sidebarRowLabel, focused && styles.sidebarRowLabelFocused]}>
          {label}
        </Text>
      </View>
      <Text
        style={[styles.sidebarRowValue, focused && styles.sidebarRowValueFocused]}
        numberOfLines={1}
      >
        {value}
      </Text>
    </Pressable>
  );
}

type SidebarActionProps = {
  icon: SFSymbol;
  label: string;
  active?: boolean;
  focusable: boolean;
  onPress: () => void;
  onFocus: () => void;
};

function SidebarAction({ icon, label, active, focusable, onPress, onFocus }: SidebarActionProps) {
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focusable) setFocused(false);
  }, [focusable]);

  const iconColor = focused
    ? '#141312'
    : active
      ? '#f1d096'
      : 'rgba(248, 244, 236, 0.90)';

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
        styles.sidebarAction,
        active && styles.sidebarActionActive,
        focused && styles.sidebarActionFocused,
      ]}
    >
      <TvIcon name={icon} size={22} color={iconColor} weight="regular" />
      <Text
        style={[
          styles.sidebarActionLabel,
          active && styles.sidebarActionLabelActive,
          focused && styles.sidebarActionLabelFocused,
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Native Apple TV Liquid Glass museum placard with SF Symbols and two switchable full layouts:
 * - `deck`: Two-tier Apple TV+ player feel (artwork info + inline circular actions above a
 *   floating capsule settings bar).
 * - `sidebar`: Curator's left-edge vertical wall placard leaving the center & bottom unobstructed.
 */
export function MuseumPlacard({
  entry,
  roomTitle,
  frameLabel,
  collectionLabel,
  panelLayout,
  autoCaption,
  mode,
  isFavorite,
  isHeld,
  jitterX,
  toastMessage,
  galleryFilters,
  matchingCount,
  totalPaintingsCount,
  favoriteCount,
  onDismiss,
  onCycleFrame,
  onOpenExhibitions,
  onSelectExhibition,
  onCycleMuseum,
  onCycleSubject,
  onCycleOrientation,
  onCycleMood,
  onCyclePace,
  onToggleAutoCaption,
  onTogglePanelLayout,
  onToggleFavorite,
  onToggleHold,
  onHideArtwork,
  onInteraction,
}: PlacardProps) {
  const { width: screenWidth } = useWindowDimensions();
  const isCaption = mode === 'caption';
  const isFull = mode === 'full';
  const isExhibitions = mode === 'exhibitions';
  const isModalOpen = isFull || isExhibitions;
  const captionOpacity = useRef(new Animated.Value(0)).current;
  const modalOpacity = useRef(new Animated.Value(0)).current;
  const [focusHint, setFocusHint] = useState('Cycle museum frame style');

  const artist = formatArtist(entry.artist);
  const museumName = museumDisplayName(entry.source);

  useEffect(() => {
    Animated.timing(captionOpacity, {
      toValue: isCaption ? 1 : 0,
      duration: isCaption ? 220 : 480,
      useNativeDriver: true,
    }).start();
  }, [captionOpacity, isCaption]);

  useEffect(() => {
    if (isModalOpen) {
      modalOpacity.setValue(0);
      Animated.timing(modalOpacity, {
        toValue: 1,
        duration: 140,
        useNativeDriver: true,
      }).start();
    }
  }, [isModalOpen, modalOpacity]);

  useEffect(() => {
    if (isFull) {
      setFocusHint('Cycle museum frame style');
    }
  }, [isFull, panelLayout]);

  const subtitleParts = [artist.name || 'Artist unknown', entry.date].filter(Boolean);
  const formattedTechnique = entry.technique
    ? entry.technique.charAt(0).toUpperCase() + entry.technique.slice(1)
    : '';
  const detailParts = [formattedTechnique, artist.detail].filter(Boolean);
  const deckMetaLine = [artist.name || 'Artist unknown', entry.date, formattedTechnique]
    .filter(Boolean)
    .join('  ·  ');
  const accessibilityLabel = [entry.title, ...subtitleParts, museumName].join('. ');

  const deckWidth = Math.min(DECK_WIDTH, Math.max(780, screenWidth - 160));
  const captionWidth = Math.min(CAPTION_WIDTH, Math.max(680, screenWidth - 160));
  const deckScale = deckWidth / DECK_WIDTH;
  const segFrameWidth = Math.floor(398 * deckScale);
  const segCollectionWidth = Math.floor(398 * deckScale);
  const segCaptionWidth = Math.floor(260 * deckScale);

  const handleFocus = (hint: string) => {
    setFocusHint(hint);
    onInteraction();
  };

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
          tintColor="rgba(18, 18, 22, 0.16)"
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
            {isFavorite && <TvIcon name="heart.fill" size={16} color="#f1d096" />}
            {isHeld && <TvIcon name="pause.fill" size={15} color="#f1d096" />}
            <View style={styles.captionHintRow}>
              <TvIcon name="chevron.down" size={13} color="rgba(232, 226, 216, 0.64)" />
              <Text style={styles.captionHint}>for options</Text>
            </View>
          </View>
        </GlassSurface>
      </Animated.View>

      <Modal
        transparent
        animationType="none"
        visible={isModalOpen}
        onRequestClose={onDismiss}
      >
        <Animated.View
          style={[
            isExhibitions
              ? styles.exhibitionsBackdrop
              : panelLayout === 'sidebar'
                ? styles.sidebarBackdrop
                : styles.deckBackdrop,
            { opacity: modalOpacity },
          ]}
        >
          <StatusPill message={toastMessage ?? null} />

          {isExhibitions ? (
            <ExhibitionsOverlay
              key="panel-exhibitions"
              GlassSurface={GlassSurface}
              filters={galleryFilters}
              matchingCount={matchingCount}
              totalPaintingsCount={totalPaintingsCount}
              favoriteCount={favoriteCount}
              visible={isExhibitions}
              onSelectExhibition={onSelectExhibition}
              onCycleMuseum={onCycleMuseum}
              onCycleSubject={onCycleSubject}
              onCycleOrientation={onCycleOrientation}
              onCycleMood={onCycleMood}
              onCyclePace={onCyclePace}
              onInteraction={onInteraction}
            />
          ) : panelLayout === 'deck' ? (
            <View key="panel-deck" style={[styles.deckStack, { width: deckWidth }]}>
              {/* Upper Liquid Glass Artwork Card + Inline Circular Quick Actions */}
              {/* Full-width TVFocusGuideView ensures pressing Up from ANY bottom segment (Frame, Collection, Auto Title) moves focus cleanly into the action buttons above. */}
              <TVFocusGuideView autoFocus style={styles.deckRowGuide}>
                <GlassSurface
                  tintColor="rgba(18, 18, 22, 0.18)"
                  style={styles.deckInfoCard}
                >
                  <View style={styles.deckInfoTextCol}>
                    <View style={styles.eyebrowRow}>
                      <Text style={styles.eyebrow}>
                        {`${roomTitle.toUpperCase()}  ·  ${museumName.toUpperCase()}`}
                      </Text>
                      {isFavorite && <Text style={styles.badge}>SAVED</Text>}
                      {isHeld && <Text style={styles.badge}>HELD</Text>}
                    </View>
                    <Text style={styles.deckTitle} numberOfLines={1}>
                      {entry.title || 'Untitled'}
                    </Text>
                    <Text style={styles.deckMeta} numberOfLines={1}>
                      {deckMetaLine}
                    </Text>
                  </View>

                  <View style={styles.deckActionsRow}>
                    <CircleActionButton
                      icon={isFavorite ? 'heart.fill' : 'heart'}
                      active={isFavorite}
                      focusable={isFull}
                      onPress={onToggleFavorite}
                      onFocus={() =>
                        handleFocus(isFavorite ? 'Remove from Favorites' : 'Save to Favorites')
                      }
                    />
                    <CircleActionButton
                      icon={isHeld ? 'play.fill' : 'pause.fill'}
                      active={isHeld}
                      focusable={isFull}
                      onPress={onToggleHold}
                      onFocus={() =>
                        handleFocus(isHeld ? 'Resume slideshow' : 'Hold artwork for 30 min')
                      }
                    />
                    <CircleActionButton
                      icon="eye.slash"
                      focusable={isFull}
                      onPress={onHideArtwork}
                      onFocus={() => handleFocus('Hide artwork from gallery')}
                    />
                    <CircleActionButton
                      icon="sidebar.leading"
                      focusable={isFull}
                      onPress={onTogglePanelLayout}
                      onFocus={() => handleFocus('Switch to Wall Sidebar layout')}
                    />
                  </View>
                </GlassSurface>
              </TVFocusGuideView>

              {/* Lower Floating Liquid Glass Capsule Settings Dock */}
              <TVFocusGuideView autoFocus style={styles.deckRowGuide}>
                <GlassSurface
                  tintColor="rgba(18, 18, 22, 0.22)"
                  style={styles.deckCapsule}
                >
                  <DeckSegment
                    icon="aspectratio"
                    primary={frameLabel}
                    secondary="Frame"
                    width={segFrameWidth}
                    focusable={isFull}
                    preferredFocus={isFull}
                    onPress={onCycleFrame}
                    onFocus={() => handleFocus('Cycle through 8 museum frames (incl. 16:9 Fill OLED)')}
                  />
                  <DeckSegment
                    icon="square.stack"
                    primary={collectionLabel}
                    secondary="Exhibitions"
                    width={segCollectionWidth}
                    focusable={isFull}
                    onPress={onOpenExhibitions}
                    onFocus={() => handleFocus('Browse Curated Exhibitions & filters (Museums, Subject, Fit, Mood, Pace)')}
                  />
                  <DeckSegment
                    icon="text.bubble"
                    primary="Auto Title"
                    secondary={autoCaption ? 'On' : 'Off'}
                    width={segCaptionWidth}
                    focusable={isFull}
                    onPress={onToggleAutoCaption}
                    onFocus={() =>
                      handleFocus(
                        autoCaption
                          ? 'Showing brief title on slide change (Select to hide)'
                          : 'Title hidden on slide change (Select to enable)'
                      )
                    }
                  />
                </GlassSurface>
              </TVFocusGuideView>

              <View style={styles.deckFootRow}>
                <Text style={styles.deckFootHint}>{focusHint}</Text>
                <Text style={styles.deckFootClose}>Back to close</Text>
              </View>
            </View>
          ) : (
            <GlassSurface
              key="panel-sidebar"
              tintColor="rgba(22, 22, 26, 0.16)"
              style={styles.sidebarCard}
            >
              <View style={styles.sidebarTop}>
                <View style={styles.eyebrowRow}>
                  <Text style={styles.eyebrow}>{roomTitle.toUpperCase()}</Text>
                  {isFavorite && <Text style={styles.badge}>SAVED</Text>}
                  {isHeld && <Text style={styles.badge}>HELD</Text>}
                </View>
                <Text style={styles.sidebarTitle} numberOfLines={3}>
                  {entry.title || 'Untitled'}
                </Text>
                <Text style={styles.sidebarMeta} numberOfLines={2}>
                  {subtitleParts.join('  ·  ')}
                </Text>
                {detailParts.length > 0 && (
                  <Text style={styles.sidebarDetail} numberOfLines={2}>
                    {detailParts.join('  ·  ')}
                  </Text>
                )}
                <Text style={styles.sidebarSource}>{`${museumName} · CC0`}</Text>

                <View style={styles.sidebarList}>
                  <SidebarRow
                    icon="aspectratio"
                    label="Frame"
                    value={frameLabel}
                    focusable={isFull}
                    preferredFocus={isFull}
                    onPress={onCycleFrame}
                    onFocus={() => handleFocus('Cycle through 8 museum frames (incl. 16:9 Fill OLED)')}
                  />
                  <SidebarRow
                    icon="square.stack"
                    label="Exhibitions"
                    value={collectionLabel}
                    focusable={isFull}
                    onPress={onOpenExhibitions}
                    onFocus={() => handleFocus('Browse Curated Exhibitions & filters')}
                  />
                  <SidebarRow
                    icon="text.bubble"
                    label="Auto Title"
                    value={autoCaption ? 'On' : 'Off'}
                    focusable={isFull}
                    onPress={onToggleAutoCaption}
                    onFocus={() => handleFocus('Toggle auto title on slide change')}
                  />
                  <SidebarRow
                    icon="rectangle.bottomthird.inset.filled"
                    label="Panel"
                    value="Sidebar"
                    focusable={isFull}
                    onPress={onTogglePanelLayout}
                    onFocus={() => handleFocus('Switch to Bottom Deck layout')}
                  />
                </View>
              </View>

              <View style={styles.sidebarBottom}>
                <View style={styles.sidebarActionsRow}>
                  <SidebarAction
                    icon={isFavorite ? 'heart.fill' : 'heart'}
                    label={isFavorite ? 'Saved' : 'Favorite'}
                    active={isFavorite}
                    focusable={isFull}
                    onPress={onToggleFavorite}
                    onFocus={() => handleFocus('Toggle Favorite')}
                  />
                  <SidebarAction
                    icon={isHeld ? 'play.fill' : 'pause.fill'}
                    label={isHeld ? 'Resume' : 'Hold'}
                    active={isHeld}
                    focusable={isFull}
                    onPress={onToggleHold}
                    onFocus={() => handleFocus('Hold or resume slideshow')}
                  />
                  <SidebarAction
                    icon="eye.slash"
                    label="Hide"
                    focusable={isFull}
                    onPress={onHideArtwork}
                    onFocus={() => handleFocus('Hide artwork from gallery')}
                  />
                </View>
                <Text style={styles.sidebarCloseHint}>Back to close</Text>
              </View>
            </GlassSurface>
          )}
        </Animated.View>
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
    backgroundColor: 'rgba(14, 14, 16, 0.58)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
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
    borderRadius: 22,
    borderCurve: 'continuous',
    paddingHorizontal: 30,
    paddingVertical: 18,
  },
  captionTextCol: {
    flex: 1,
    minWidth: 0,
  },
  captionTitle: {
    fontFamily: SERIF_FONT,
    color: '#faf7f1',
    fontSize: 25,
    fontWeight: '400',
    lineHeight: 31,
  },
  captionMeta: {
    color: 'rgba(236, 231, 222, 0.78)',
    fontSize: 17,
    marginTop: 2,
  },
  captionRightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  captionHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  captionHint: {
    color: 'rgba(232, 226, 216, 0.64)',
    fontSize: 15,
    letterSpacing: 0.2,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 6,
  },
  eyebrow: {
    color: 'rgba(240, 234, 222, 0.64)',
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 1.9,
  },
  badge: {
    color: '#f1d096',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.4,
  },

  /* ===== Layout 1: Two-Tier Apple TV+ Bottom Deck ===== */
  exhibitionsBackdrop: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  deckBackdrop: {
    flex: 1,
    backgroundColor: 'transparent',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingBottom: 44,
  },
  deckStack: {
    alignItems: 'stretch',
  },
  deckRowGuide: {
    width: '100%',
  },
  deckInfoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 24,
    borderRadius: 28,
    borderCurve: 'continuous',
    paddingHorizontal: 30,
    paddingVertical: 20,
  },
  deckInfoTextCol: {
    flex: 1,
    minWidth: 0,
  },
  deckTitle: {
    fontFamily: SERIF_FONT,
    color: '#fcfaf5',
    fontSize: 32,
    fontWeight: '400',
    lineHeight: 38,
    marginBottom: 4,
  },
  deckMeta: {
    color: 'rgba(244, 240, 232, 0.82)',
    fontSize: 18,
    lineHeight: 24,
  },
  deckActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  circleBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleBtnActive: {
    backgroundColor: 'rgba(241, 208, 150, 0.22)',
    borderColor: 'rgba(241, 208, 150, 0.48)',
  },
  circleBtnFocused: {
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderColor: '#ffffff',
  },
  deckCapsule: {
    marginTop: 10,
    borderRadius: 32,
    borderCurve: 'continuous',
    padding: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  deckSegment: {
    height: 52,
    borderRadius: 26,
    paddingHorizontal: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  deckSegmentFocused: {
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
  },
  deckSegLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  deckSegValue: {
    color: '#faf7f1',
    fontSize: 17,
    fontWeight: '600',
    flexShrink: 1,
  },
  deckSegValueFocused: {
    color: '#141312',
  },
  deckSegLabel: {
    color: 'rgba(238, 232, 222, 0.54)',
    fontSize: 14,
    fontWeight: '500',
  },
  deckSegLabelFocused: {
    color: 'rgba(20, 19, 18, 0.56)',
  },
  deckFootRow: {
    marginTop: 10,
    paddingHorizontal: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  deckFootHint: {
    color: 'rgba(240, 234, 224, 0.64)',
    fontSize: 14,
  },
  deckFootClose: {
    color: 'rgba(240, 234, 224, 0.46)',
    fontSize: 14,
  },

  /* ===== Layout 2: Curator's Wall Sidebar ===== */
  sidebarBackdrop: {
    flex: 1,
    backgroundColor: 'transparent',
    justifyContent: 'center',
    alignItems: 'flex-start',
    paddingLeft: 48,
    paddingVertical: 56,
  },
  sidebarCard: {
    width: SIDEBAR_WIDTH,
    borderRadius: 32,
    borderCurve: 'continuous',
    paddingHorizontal: 28,
    paddingTop: 30,
    paddingBottom: 24,
  },
  sidebarTop: {},
  sidebarTitle: {
    fontFamily: SERIF_FONT,
    color: '#fcfaf5',
    fontSize: 34,
    fontWeight: '400',
    lineHeight: 42,
    marginBottom: 8,
  },
  sidebarMeta: {
    color: 'rgba(244, 240, 232, 0.86)',
    fontSize: 20,
    lineHeight: 26,
  },
  sidebarDetail: {
    color: 'rgba(226, 220, 210, 0.64)',
    fontSize: 16,
    lineHeight: 22,
    marginTop: 4,
  },
  sidebarSource: {
    color: 'rgba(235, 228, 215, 0.48)',
    fontSize: 14,
    marginTop: 10,
  },
  sidebarList: {
    marginTop: 26,
    gap: 9,
  },
  sidebarRow: {
    height: 58,
    borderRadius: 15,
    borderCurve: 'continuous',
    paddingHorizontal: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sidebarRowFocused: {
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
  },
  sidebarRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sidebarRowLabel: {
    color: '#faf7f1',
    fontSize: 17,
    fontWeight: '500',
  },
  sidebarRowLabelFocused: {
    color: '#141312',
    fontWeight: '600',
  },
  sidebarRowValue: {
    color: 'rgba(238, 232, 222, 0.72)',
    fontSize: 16,
    fontWeight: '500',
    flexShrink: 1,
    textAlign: 'right',
  },
  sidebarRowValueFocused: {
    color: 'rgba(20, 19, 18, 0.78)',
    fontWeight: '600',
  },
  sidebarBottom: {
    marginTop: 24,
    paddingTop: 18,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
  },
  sidebarActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  sidebarAction: {
    flex: 1,
    height: 70,
    borderRadius: 15,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  sidebarActionActive: {
    backgroundColor: 'rgba(241, 208, 150, 0.20)',
  },
  sidebarActionFocused: {
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
  },
  sidebarActionLabel: {
    color: 'rgba(240, 235, 226, 0.80)',
    fontSize: 14,
    fontWeight: '500',
  },
  sidebarActionLabelActive: {
    color: '#f1d096',
  },
  sidebarActionLabelFocused: {
    color: '#141312',
    fontWeight: '600',
  },
  sidebarCloseHint: {
    marginTop: 14,
    textAlign: 'center',
    color: 'rgba(238, 232, 222, 0.44)',
    fontSize: 14,
  },

  /* ===== Status Toast ===== */
  toastWrap: {
    position: 'absolute',
    top: 50,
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
