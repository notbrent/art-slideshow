import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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

import type { TvDisplayModeInfo } from '../modules/tv-display-mode';
import { formatArtist, type GalleryHoursMode, type SessionDuration } from './ambiance';
import type { AuthoredExhibition, AuthoredExhibitionId } from './authoredExhibitions';
import { museumDisplayName, type CatalogueEntry } from './catalogue';
import { artistKey, type ExhibitionId, type GalleryFilters } from './curation';
import { ExhibitionsOverlay } from './ExhibitionsOverlay';
import { fetchMuseumCuratorNote, type MuseumCuratorNote } from './museumNotes';
import type { PanelLayout } from './preferences';
import { generateQrMatrix } from './qr';

export type PlacardMode = 'hidden' | 'caption' | 'full' | 'exhibitions';

const LIQUID_GLASS_SUPPORTED = isLiquidGlassAvailable();

const DECK_WIDTH = 1140;
const CAPTION_WIDTH = 980;
const SIDEBAR_WIDTH = 448;

const SERIF_FONT = 'Georgia';

type GlassSurfaceProps = {
  style?: StyleProp<ViewStyle>;
  tintColor?: string;
  glassStyle?: 'regular' | 'clear';
  children: ReactNode;
};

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

/** Compact scannable QR code rendered in pure React Native Views for "Send to Phone". */
function QrCodeView({ url, size = 132 }: { url: string; size?: number }) {
  const matrix = useMemo(() => generateQrMatrix(url), [url]);
  if (!matrix) return null;
  const n = matrix.length;
  const quiet = 2;
  const total = n + quiet * 2;
  const cell = Math.max(2, Math.floor(size / total));
  const actual = cell * total;

  return (
    <View
      style={{
        width: actual,
        height: actual,
        backgroundColor: '#e6e2da',
        padding: cell * quiet,
        borderRadius: 10,
      }}
    >
      {matrix.map((row, rIdx) => (
        <View key={rIdx} style={{ flexDirection: 'row', height: cell }}>
          {row.map((dark, cIdx) => (
            <View
              key={cIdx}
              style={{
                width: cell,
                height: cell,
                backgroundColor: dark ? '#111113' : 'transparent',
              }}
            />
          ))}
        </View>
      ))}
    </View>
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
  lookCloser: boolean;
  /** Number of works by the displayed artist in the catalogue (enables "More by This Artist"). */
  artistWorkCount: number;
  /** Subtle per-slide X/Y offsets (in pt) for the auto-caption (rendered inside the pixel-shift orbit). */
  jitterX: number;
  jitterY: number;
  /** Parent pixel-shift Animated values so the auto-caption moves WITH the OLED orbit. */
  orbitX: Animated.Value;
  orbitY: Animated.Value;
  toastMessage?: string | null;
  galleryFilters: GalleryFilters;
  authoredExhibitions: readonly AuthoredExhibition[];
  activeAuthoredShowTitle: string | null;
  recentEntries: readonly CatalogueEntry[];
  sessionDuration: SessionDuration;
  galleryHours: GalleryHoursMode;
  displayMode: TvDisplayModeInfo | null;
  suppressHdrWarning: boolean;
  matchingCount: number;
  totalPaintingsCount: number;
  favoriteCount: number;
  onDismiss: () => void;
  onCycleFrame: () => void;
  onOpenExhibitions: () => void;
  onSelectExhibition: (id: Exclude<ExhibitionId, 'all'>) => void;
  onStartAuthoredExhibition: (id: AuthoredExhibitionId) => void;
  onStartEveningGallery: () => void;
  onJumpToRecent: (entry: CatalogueEntry) => void;
  onCycleMuseum: () => void;
  onCycleSubject: () => void;
  onCycleOrientation: () => void;
  onCycleMood: () => void;
  onCyclePace: () => void;
  onCycleSessionDuration: () => void;
  onCycleGalleryHours: () => void;
  onToggleHdrWarning: () => void;
  onToggleAutoCaption: () => void;
  onTogglePanelLayout: () => void;
  onToggleFavorite: () => void;
  onToggleHold: () => void;
  onToggleLookCloser: () => void;
  onMoreByArtist: () => void;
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
      <TvIcon name={icon} size={21} color={iconColor} weight="regular" />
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
      <TvIcon name={icon} size={21} color={iconColor} weight="regular" />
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
  lookCloser,
  artistWorkCount,
  jitterX,
  jitterY,
  orbitX,
  orbitY,
  toastMessage,
  galleryFilters,
  authoredExhibitions,
  activeAuthoredShowTitle,
  recentEntries,
  sessionDuration,
  galleryHours,
  displayMode,
  suppressHdrWarning,
  matchingCount,
  totalPaintingsCount,
  favoriteCount,
  onDismiss,
  onCycleFrame,
  onOpenExhibitions,
  onSelectExhibition,
  onStartAuthoredExhibition,
  onStartEveningGallery,
  onJumpToRecent,
  onCycleMuseum,
  onCycleSubject,
  onCycleOrientation,
  onCycleMood,
  onCyclePace,
  onCycleSessionDuration,
  onCycleGalleryHours,
  onToggleHdrWarning,
  onToggleAutoCaption,
  onTogglePanelLayout,
  onToggleFavorite,
  onToggleHold,
  onToggleLookCloser,
  onMoreByArtist,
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
  const [showCuratorNote, setShowCuratorNote] = useState(false);
  const [curatorNote, setCuratorNote] = useState<MuseumCuratorNote | null>(null);

  const artist = formatArtist(entry.artist);
  const primaryArtistName = artistKey(entry.artist);
  const museumName = museumDisplayName(entry.source);
  const canFilterByArtist = Boolean(primaryArtistName && (artistWorkCount >= 2 || galleryFilters.artist));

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
    } else {
      setShowCuratorNote(false);
    }
  }, [isModalOpen, modalOpacity]);

  useEffect(() => {
    if (!isFull || !showCuratorNote) return;
    const ctrl = new AbortController();
    setCuratorNote(null);
    void fetchMuseumCuratorNote(entry, ctrl.signal).then((note) => {
      if (!ctrl.signal.aborted) setCuratorNote(note);
    });
    return () => ctrl.abort();
  }, [entry, isFull, showCuratorNote]);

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

  const deckWidth = Math.min(DECK_WIDTH, Math.max(820, screenWidth - 140));
  const captionWidth = Math.min(CAPTION_WIDTH, Math.max(680, screenWidth - 160));
  const deckScale = deckWidth / DECK_WIDTH;
  const segFrameWidth = Math.floor(410 * deckScale);
  const segCollectionWidth = Math.floor(410 * deckScale);
  const segCaptionWidth = Math.floor(294 * deckScale);

  const handleFocus = (hint: string) => {
    setFocusHint(hint);
    onInteraction();
  };

  const combinedCaptionX = Animated.add(orbitX, jitterX);
  const combinedCaptionY = Animated.add(orbitY, jitterY);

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
            transform: [{ translateX: combinedCaptionX }, { translateY: combinedCaptionY }],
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
            {isFavorite && <TvIcon name="heart.fill" size={16} color="#d9bc88" />}
            {isHeld && <TvIcon name="pause.fill" size={15} color="#d9bc88" />}
            {lookCloser && <TvIcon name="magnifyingglass" size={15} color="#d9bc88" />}
            <View style={styles.captionHintRow}>
              <TvIcon name="chevron.down" size={13} color="rgba(220, 214, 204, 0.56)" />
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
              authoredExhibitions={authoredExhibitions}
              activeAuthoredShowTitle={activeAuthoredShowTitle}
              recentEntries={recentEntries}
              sessionDuration={sessionDuration}
              galleryHours={galleryHours}
              displayMode={displayMode}
              suppressHdrWarning={suppressHdrWarning}
              matchingCount={matchingCount}
              totalPaintingsCount={totalPaintingsCount}
              favoriteCount={favoriteCount}
              visible={isExhibitions}
              onSelectExhibition={onSelectExhibition}
              onStartAuthoredExhibition={onStartAuthoredExhibition}
              onStartEveningGallery={onStartEveningGallery}
              onJumpToRecent={onJumpToRecent}
              onCycleMuseum={onCycleMuseum}
              onCycleSubject={onCycleSubject}
              onCycleOrientation={onCycleOrientation}
              onCycleMood={onCycleMood}
              onCyclePace={onCyclePace}
              onCycleSessionDuration={onCycleSessionDuration}
              onCycleGalleryHours={onCycleGalleryHours}
              onToggleHdrWarning={onToggleHdrWarning}
              onInteraction={onInteraction}
            />
          ) : panelLayout === 'deck' ? (
            <View key="panel-deck" style={[styles.deckStack, { width: deckWidth }]}>
              {/* On-demand Curator's Note & Scannable QR ("Send to Phone") drawer */}
              {showCuratorNote && (
                <GlassSurface tintColor="rgba(16, 16, 20, 0.34)" style={styles.noteCard}>
                  <View style={styles.noteTextCol}>
                    <Text style={styles.noteEyebrow}>CURATOR'S NOTE · SEND TO PHONE</Text>
                    <Text style={styles.noteBody} numberOfLines={4}>
                      {curatorNote?.summary ?? 'Loading museum curator note…'}
                    </Text>
                    {(curatorNote?.dimensions || curatorNote?.provenance) && (
                      <Text style={styles.noteSub} numberOfLines={2}>
                        {[curatorNote.dimensions, curatorNote.provenance].filter(Boolean).join(' · ')}
                      </Text>
                    )}
                    <Text style={styles.noteScanHint}>
                      Scan QR with iPhone Camera to open official museum record
                    </Text>
                  </View>
                  {curatorNote?.webUrl && <QrCodeView url={curatorNote.webUrl} size={132} />}
                </GlassSurface>
              )}

              <TVFocusGuideView autoFocus style={styles.deckRowGuide}>
                <GlassSurface
                  tintColor="rgba(18, 18, 22, 0.18)"
                  style={styles.deckInfoCard}
                >
                  <View style={styles.deckInfoTextCol}>
                    <View style={styles.eyebrowRow}>
                      <Text style={styles.eyebrow} numberOfLines={1}>
                        {`${roomTitle.toUpperCase()}  ·  ${museumName.toUpperCase()}`}
                      </Text>
                      {isFavorite && <Text style={styles.badge}>SAVED</Text>}
                      {isHeld && <Text style={styles.badge}>STUDY</Text>}
                      {lookCloser && <Text style={styles.badge}>DETAIL</Text>}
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
                      icon="magnifyingglass"
                      active={lookCloser}
                      focusable={isFull}
                      onPress={onToggleLookCloser}
                      onFocus={() =>
                        handleFocus(
                          lookCloser
                            ? 'Exit Look Closer 4K brushwork tour'
                            : 'Look Closer — slow 4K brushwork detail tour (OLED-safe motion)'
                        )
                      }
                    />
                    <CircleActionButton
                      icon={isHeld ? 'play.fill' : 'pause.fill'}
                      active={isHeld}
                      focusable={isFull}
                      onPress={onToggleHold}
                      onFocus={() =>
                        handleFocus(
                          isHeld
                            ? 'Resume automatic rotation'
                            : 'Study artwork (up to 5-min OLED safety limit)'
                        )
                      }
                    />
                    {canFilterByArtist && (
                      <CircleActionButton
                        icon="person.crop.rectangle"
                        active={Boolean(galleryFilters.artist)}
                        focusable={isFull}
                        onPress={onMoreByArtist}
                        onFocus={() =>
                          handleFocus(
                            galleryFilters.artist
                              ? `Showing works by ${galleryFilters.artist} (Select to return to All)`
                              : `More by ${primaryArtistName} (${artistWorkCount} works)`
                          )
                        }
                      />
                    )}
                    <CircleActionButton
                      icon="qrcode"
                      active={showCuratorNote}
                      focusable={isFull}
                      onPress={() => {
                        setShowCuratorNote((prev) => !prev);
                        onInteraction();
                      }}
                      onFocus={() =>
                        handleFocus('Curator note & QR code to open museum page on your phone')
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
                    onFocus={() =>
                      handleFocus('Cycle through 9 museum frames (incl. 16:9 Fill & Gallery Diptych OLED)')
                    }
                  />
                  <DeckSegment
                    icon="square.stack"
                    primary={collectionLabel}
                    secondary="Exhibitions"
                    width={segCollectionWidth}
                    focusable={isFull}
                    onPress={onOpenExhibitions}
                    onFocus={() =>
                      handleFocus('Browse Exhibitions, Authored Shows, Gallery Hours, Stop Timer & Filters')
                    }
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
                          ? 'Showing brief title on slide/room change (Select to hide)'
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
                  <Text style={styles.eyebrow} numberOfLines={1}>{roomTitle.toUpperCase()}</Text>
                  {isFavorite && <Text style={styles.badge}>SAVED</Text>}
                  {isHeld && <Text style={styles.badge}>STUDY</Text>}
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

                {showCuratorNote && (
                  <View style={styles.sidebarNoteBox}>
                    <Text style={styles.sidebarNoteText} numberOfLines={4}>
                      {curatorNote?.summary ?? 'Loading museum note…'}
                    </Text>
                    {curatorNote?.webUrl && (
                      <View style={styles.sidebarQrWrap}>
                        <QrCodeView url={curatorNote.webUrl} size={108} />
                      </View>
                    )}
                  </View>
                )}

                <View style={styles.sidebarList}>
                  <SidebarRow
                    icon="aspectratio"
                    label="Frame"
                    value={frameLabel}
                    focusable={isFull}
                    preferredFocus={isFull}
                    onPress={onCycleFrame}
                    onFocus={() => handleFocus('Cycle through 9 museum frames')}
                  />
                  <SidebarRow
                    icon="square.stack"
                    label="Exhibitions"
                    value={collectionLabel}
                    focusable={isFull}
                    onPress={onOpenExhibitions}
                    onFocus={() => handleFocus('Browse Exhibitions, Shows & OLED settings')}
                  />
                  <SidebarRow
                    icon="magnifyingglass"
                    label="Look Closer"
                    value={lookCloser ? 'On' : 'Off'}
                    focusable={isFull}
                    onPress={onToggleLookCloser}
                    onFocus={() => handleFocus('Toggle 4K brushwork detail tour')}
                  />
                  <SidebarRow
                    icon="qrcode"
                    label="Museum Note & QR"
                    value={showCuratorNote ? 'Hide' : 'Show'}
                    focusable={isFull}
                    onPress={() => {
                      setShowCuratorNote((prev) => !prev);
                      onInteraction();
                    }}
                    onFocus={() => handleFocus('Show curator note & scan QR on phone')}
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
                    label={isHeld ? 'Resume' : 'Study'}
                    active={isHeld}
                    focusable={isFull}
                    onPress={onToggleHold}
                    onFocus={() => handleFocus('Study artwork (5m max OLED cap)')}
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
    bottom: 58,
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
    color: 'rgba(244, 240, 232, 0.82)',
    fontSize: 25,
    fontWeight: '400',
    lineHeight: 31,
  },
  captionMeta: {
    color: 'rgba(224, 218, 208, 0.70)',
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
    color: 'rgba(220, 214, 204, 0.56)',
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
    flexShrink: 1,
  },
  badge: {
    color: '#f1d096',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  noteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 24,
    borderRadius: 24,
    borderCurve: 'continuous',
    paddingHorizontal: 26,
    paddingVertical: 20,
    marginBottom: 12,
  },
  noteTextCol: {
    flex: 1,
    minWidth: 0,
  },
  noteEyebrow: {
    color: 'rgba(241, 208, 150, 0.84)',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1.6,
    marginBottom: 6,
  },
  noteBody: {
    color: 'rgba(244, 240, 232, 0.88)',
    fontSize: 18,
    lineHeight: 25,
  },
  noteSub: {
    color: 'rgba(226, 220, 210, 0.62)',
    fontSize: 14,
    marginTop: 6,
  },
  noteScanHint: {
    color: 'rgba(226, 220, 210, 0.48)',
    fontSize: 14,
    marginTop: 8,
  },
  exhibitionsBackdrop: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  deckBackdrop: {
    flex: 1,
    backgroundColor: 'transparent',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingBottom: 42,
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
    gap: 20,
    borderRadius: 28,
    borderCurve: 'continuous',
    paddingHorizontal: 28,
    paddingVertical: 18,
  },
  deckInfoTextCol: {
    flex: 1,
    minWidth: 0,
  },
  deckTitle: {
    fontFamily: SERIF_FONT,
    color: '#fcfaf5',
    fontSize: 31,
    fontWeight: '400',
    lineHeight: 37,
    marginBottom: 4,
  },
  deckMeta: {
    color: 'rgba(244, 240, 232, 0.82)',
    fontSize: 17,
    lineHeight: 23,
  },
  deckActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  circleBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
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
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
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
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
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
  sidebarBackdrop: {
    flex: 1,
    backgroundColor: 'transparent',
    justifyContent: 'center',
    alignItems: 'flex-start',
    paddingLeft: 48,
    paddingVertical: 44,
  },
  sidebarCard: {
    width: SIDEBAR_WIDTH,
    borderRadius: 32,
    borderCurve: 'continuous',
    paddingHorizontal: 26,
    paddingTop: 26,
    paddingBottom: 22,
  },
  sidebarTop: {},
  sidebarTitle: {
    fontFamily: SERIF_FONT,
    color: '#fcfaf5',
    fontSize: 32,
    fontWeight: '400',
    lineHeight: 39,
    marginBottom: 8,
  },
  sidebarMeta: {
    color: 'rgba(244, 240, 232, 0.86)',
    fontSize: 19,
    lineHeight: 25,
  },
  sidebarDetail: {
    color: 'rgba(226, 220, 210, 0.64)',
    fontSize: 15,
    lineHeight: 21,
    marginTop: 4,
  },
  sidebarSource: {
    color: 'rgba(235, 228, 215, 0.48)',
    fontSize: 14,
    marginTop: 8,
  },
  sidebarNoteBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    gap: 10,
  },
  sidebarNoteText: {
    color: 'rgba(238, 232, 222, 0.82)',
    fontSize: 14,
    lineHeight: 20,
  },
  sidebarQrWrap: {
    alignSelf: 'flex-start',
  },
  sidebarList: {
    marginTop: 18,
    gap: 8,
  },
  sidebarRow: {
    height: 52,
    borderRadius: 14,
    borderCurve: 'continuous',
    paddingHorizontal: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sidebarRowFocused: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
  },
  sidebarRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sidebarRowLabel: {
    color: '#faf7f1',
    fontSize: 16,
    fontWeight: '500',
  },
  sidebarRowLabelFocused: {
    color: '#141312',
    fontWeight: '600',
  },
  sidebarRowValue: {
    color: 'rgba(238, 232, 222, 0.72)',
    fontSize: 15,
    fontWeight: '500',
    flexShrink: 1,
    textAlign: 'right',
  },
  sidebarRowValueFocused: {
    color: 'rgba(20, 19, 18, 0.78)',
    fontWeight: '600',
  },
  sidebarBottom: {
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
  },
  sidebarActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  sidebarAction: {
    flex: 1,
    height: 64,
    borderRadius: 14,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  sidebarActionActive: {
    backgroundColor: 'rgba(241, 208, 150, 0.20)',
  },
  sidebarActionFocused: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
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
    marginTop: 12,
    textAlign: 'center',
    color: 'rgba(238, 232, 222, 0.44)',
    fontSize: 14,
  },
  toastWrap: {
    position: 'absolute',
    top: 46,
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
