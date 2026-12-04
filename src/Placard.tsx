import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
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
import { TV_SAFE_HORIZONTAL, TV_SAFE_VERTICAL, useTvFocusSpring } from './tvFocus';

export type PlacardMode = 'hidden' | 'caption' | 'full' | 'exhibitions';

const LIQUID_GLASS_SUPPORTED = isLiquidGlassAvailable();

const DECK_WIDTH = 1140;
const CAPTION_WIDTH = 980;
const SIDEBAR_WIDTH = 456;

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

/** Compact scannable QR code rendered in pure React Native Views with ISO 4-module quiet zone. */
function QrCodeView({ url, size = 148 }: { url: string; size?: number }) {
  const matrix = useMemo(() => generateQrMatrix(url), [url]);
  if (!matrix) return null;
  const n = matrix.length;
  const quiet = 4;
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
        borderRadius: 12,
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
  companion?: CatalogueEntry;
  roomTitle: string;
  frameLabel: string;
  collectionLabel: string;
  panelLayout: PanelLayout;
  autoCaption: boolean;
  mode: PlacardMode;
  showCuratorNote: boolean;
  isFavorite: boolean;
  isHeld: boolean;
  lookCloser: boolean;
  artistWorkCount: number;
  jitterX: number;
  jitterY: number;
  orbitX: Animated.Value;
  orbitY: Animated.Value;
  toastMessage?: string | null;
  galleryFilters: GalleryFilters;
  authoredExhibitions: readonly AuthoredExhibition[];
  activeAuthoredShowTitle: string | null;
  recentEntries: readonly CatalogueEntry[];
  favoritePreviewEntry?: CatalogueEntry | null;
  sessionDuration: SessionDuration;
  galleryHours: GalleryHoursMode;
  displayMode: TvDisplayModeInfo | null;
  suppressHdrWarning: boolean;
  matchingCount: number;
  totalPaintingsCount: number;
  favoriteCount: number;
  onDismiss: () => void;
  onToggleCuratorNote: () => void;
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
  onResetFilters: () => void;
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
  const scale = useTvFocusSpring(focused, 1.11);

  useEffect(() => {
    if (!focusable) setFocused(false);
  }, [focusable]);

  const iconColor = focused
    ? '#141312'
    : active
      ? '#f1d096'
      : 'rgba(248, 244, 236, 0.92)';

  return (
    <Animated.View style={{ transform: [{ scale }], zIndex: focused ? 4 : 1 }}>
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
        <TvIcon name={icon} size={22} color={iconColor} weight="medium" />
      </Pressable>
    </Animated.View>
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
  const scale = useTvFocusSpring(focused, 1.03);

  useEffect(() => {
    if (!focusable) setFocused(false);
  }, [focusable]);

  const iconColor = focused ? '#141312' : 'rgba(246, 242, 234, 0.88)';

  return (
    <Animated.View style={{ transform: [{ scale }], zIndex: focused ? 4 : 1 }}>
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
          <TvIcon name={icon} size={20} color={iconColor} weight="medium" />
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
    </Animated.View>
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
  const scale = useTvFocusSpring(focused, 1.03);

  useEffect(() => {
    if (!focusable) setFocused(false);
  }, [focusable]);

  const iconColor = focused ? '#141312' : 'rgba(246, 242, 234, 0.86)';

  return (
    <Animated.View style={{ transform: [{ scale }], zIndex: focused ? 4 : 1 }}>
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
          <TvIcon name={icon} size={20} color={iconColor} weight="medium" />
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
    </Animated.View>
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
  const scale = useTvFocusSpring(focused, 1.05);

  useEffect(() => {
    if (!focusable) setFocused(false);
  }, [focusable]);

  const iconColor = focused
    ? '#141312'
    : active
      ? '#f1d096'
      : 'rgba(248, 244, 236, 0.90)';

  return (
    <Animated.View style={{ flex: 1, transform: [{ scale }], zIndex: focused ? 4 : 1 }}>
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
        <TvIcon name={icon} size={22} color={iconColor} weight="medium" />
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
    </Animated.View>
  );
}

function DrawerActionPill({
  icon,
  label,
  active,
  focusable,
  onPress,
  onFocus,
}: {
  icon: SFSymbol;
  label: string;
  active?: boolean;
  focusable: boolean;
  onPress: () => void;
  onFocus: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const scale = useTvFocusSpring(focused, 1.04);

  useEffect(() => {
    if (!focusable) setFocused(false);
  }, [focusable]);

  const fg = focused ? '#141312' : active ? '#f6ddb0' : '#faf7f1';

  return (
    <Animated.View style={{ alignSelf: 'flex-start', transform: [{ scale }] }}>
      <Pressable
        focusable={focusable}
        tvParallaxProperties={{ enabled: false }}
        onFocus={() => {
          setFocused(true);
          onFocus();
        }}
        onBlur={() => setFocused(false)}
        onPress={onPress}
        style={[styles.drawerPill, active && styles.drawerPillActive, focused && styles.drawerPillFocused]}
      >
        <TvIcon name={icon} size={17} color={fg} weight="medium" />
        <Text style={[styles.drawerPillText, { color: fg }]} numberOfLines={1}>
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

export function MuseumPlacard({
  entry,
  companion,
  roomTitle,
  frameLabel,
  collectionLabel,
  panelLayout,
  autoCaption,
  mode,
  showCuratorNote,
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
  favoritePreviewEntry,
  sessionDuration,
  galleryHours,
  displayMode,
  suppressHdrWarning,
  matchingCount,
  totalPaintingsCount,
  favoriteCount,
  onDismiss,
  onToggleCuratorNote,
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
  onResetFilters,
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
  const [curatorNote, setCuratorNote] = useState<MuseumCuratorNote | null>(null);

  const artist = formatArtist(entry.artist);
  const companionArtist = companion ? formatArtist(companion.artist).name : '';
  const companionLine = companion
    ? `Paired with ${companion.title || 'Untitled'}${companionArtist ? ` · ${companionArtist}` : ''}`
    : null;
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

  const deckWidth = Math.min(DECK_WIDTH, Math.max(820, screenWidth - TV_SAFE_HORIZONTAL * 2));
  const captionWidth = Math.min(CAPTION_WIDTH, Math.max(680, screenWidth - TV_SAFE_HORIZONTAL * 2));
  const deckScale = deckWidth / DECK_WIDTH;
  const segFrameWidth = Math.floor(410 * deckScale);
  const segCollectionWidth = Math.floor(410 * deckScale);
  const segCaptionWidth = Math.floor(294 * deckScale);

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
            transform: [
              { translateX: orbitX },
              { translateX: jitterX },
              { translateY: orbitY },
              { translateY: jitterY },
            ],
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
            {companionLine && (
              <Text style={styles.captionPaired} numberOfLines={1}>
                {companionLine}
              </Text>
            )}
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

      {/* In-tree focus-trapped overlay avoids tvOS Fabric Modal's native Back-dismiss desync bug. */}
      {isModalOpen && (
        <TVFocusGuideView
          autoFocus
          trapFocusUp
          trapFocusDown
          trapFocusLeft
          trapFocusRight
          style={styles.overlayLayer}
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
              favoritePreviewEntry={favoritePreviewEntry}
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
              onResetFilters={onResetFilters}
              onCycleSessionDuration={onCycleSessionDuration}
              onCycleGalleryHours={onCycleGalleryHours}
              onToggleHdrWarning={onToggleHdrWarning}
              onInteraction={onInteraction}
            />
          ) : panelLayout === 'deck' ? (
            <View key="panel-deck" style={[styles.deckStack, { width: deckWidth }]}>
              {/* On-demand Curator's Note & Send to Phone QR drawer (plus More by Artist pill) */}
              {showCuratorNote && (
                <TVFocusGuideView autoFocus style={styles.deckRowGuide}>
                  <GlassSurface tintColor="rgba(16, 16, 20, 0.34)" style={styles.noteCard}>
                    <View style={styles.noteTextCol}>
                      <Text style={styles.noteEyebrow}>CURATOR'S NOTE · SEND TO PHONE</Text>
                      <Text style={styles.noteBody} numberOfLines={3}>
                        {curatorNote?.summary ?? 'Loading museum curator note…'}
                      </Text>
                      {(curatorNote?.dimensions || curatorNote?.provenance) && (
                        <Text style={styles.noteSub} numberOfLines={1}>
                          {[curatorNote.dimensions, curatorNote.provenance].filter(Boolean).join(' · ')}
                        </Text>
                      )}
                      <View style={styles.noteFooterRow}>
                        {canFilterByArtist && (
                          <DrawerActionPill
                            icon="person.crop.rectangle"
                            label={
                              galleryFilters.artist
                                ? `Clear Artist Filter (${galleryFilters.artist})`
                                : `More by ${primaryArtistName} (${artistWorkCount})`
                            }
                            active={Boolean(galleryFilters.artist)}
                            focusable={isFull && showCuratorNote}
                            onPress={onMoreByArtist}
                            onFocus={() =>
                              handleFocus(
                                galleryFilters.artist
                                  ? 'Return to all artists'
                                  : `Show ${artistWorkCount} works by ${primaryArtistName}`
                              )
                            }
                          />
                        )}
                        <Text style={styles.noteScanHint}>
                          Scan QR with iPhone Camera to open official museum record
                        </Text>
                      </View>
                    </View>
                    {curatorNote?.webUrl && <QrCodeView url={curatorNote.webUrl} size={148} />}
                  </GlassSurface>
                </TVFocusGuideView>
              )}

              {/* Upper Liquid Glass Artwork Card + Spacious 6-Action Row (56×56pt tvOS targets) */}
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
                    {companionLine && (
                      <Text style={styles.deckPaired} numberOfLines={1}>
                        {companionLine}
                      </Text>
                    )}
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
                            : 'Study artwork (5-min max OLED safety cap)'
                        )
                      }
                    />
                    <CircleActionButton
                      icon="info.circle"
                      active={showCuratorNote}
                      focusable={isFull}
                      onPress={() => {
                        onToggleCuratorNote();
                        onInteraction();
                      }}
                      onFocus={() =>
                        handleFocus(
                          canFilterByArtist
                            ? `Curator's Note, QR link & More by ${primaryArtistName}`
                            : 'Curator note & QR code to open museum page on iPhone'
                        )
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
                    onFocus={() =>
                      handleFocus('Cycle through 9 museum frames (incl. 16:9 Fill & Gallery Diptych OLED)')
                    }
                  />
                  <DeckSegment
                    icon="square.stack"
                    primary={collectionLabel}
                    secondary="Gallery"
                    width={segCollectionWidth}
                    focusable={isFull}
                    onPress={onOpenExhibitions}
                    onFocus={() =>
                      handleFocus('Open Exhibitions, Filters & OLED Care settings')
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
                <Text style={styles.deckFootClose}>
                  {showCuratorNote ? 'Back to hide note' : 'Back to close'}
                </Text>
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
                {companionLine && (
                  <Text style={styles.sidebarPaired} numberOfLines={2}>
                    {companionLine}
                  </Text>
                )}

                {showCuratorNote && (
                  <View style={styles.sidebarNoteBox}>
                    <Text style={styles.sidebarNoteText} numberOfLines={3}>
                      {curatorNote?.summary ?? 'Loading museum note…'}
                    </Text>
                    {curatorNote?.webUrl && (
                      <View style={styles.sidebarQrRow}>
                        <View style={styles.sidebarQrWrap}>
                          <QrCodeView url={curatorNote.webUrl} size={112} />
                        </View>
                        <View style={styles.sidebarQrMeta}>
                          <Text style={styles.sidebarQrEyebrow}>SEND TO PHONE</Text>
                          <Text style={styles.sidebarQrHint}>
                            Scan with iPhone Camera for museum record
                          </Text>
                          {canFilterByArtist && (
                            <DrawerActionPill
                              icon="person.crop.rectangle"
                              label={
                                galleryFilters.artist
                                  ? 'Clear Artist'
                                  : `More by ${primaryArtistName}`
                              }
                              active={Boolean(galleryFilters.artist)}
                              focusable={isFull && showCuratorNote}
                              onPress={onMoreByArtist}
                              onFocus={() =>
                                handleFocus(
                                  galleryFilters.artist
                                    ? 'Return to full gallery'
                                    : `Browse works by ${primaryArtistName}`
                                )
                              }
                            />
                          )}
                        </View>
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
                    label="Gallery"
                    value={collectionLabel}
                    focusable={isFull}
                    onPress={onOpenExhibitions}
                    onFocus={() => handleFocus('Open Exhibitions, Filters & OLED Care')}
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
                    icon="info.circle"
                    label="Note & QR"
                    value={showCuratorNote ? 'Hide' : 'Show'}
                    focusable={isFull}
                    onPress={() => {
                      onToggleCuratorNote();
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
                <Text style={styles.sidebarCloseHint}>
                  {showCuratorNote ? 'Back to hide note' : 'Back to close'}
                </Text>
              </View>
            </GlassSurface>
          )}
          </Animated.View>
        </TVFocusGuideView>
      )}
    </>
  );
}

function toastIconFor(message: string): SFSymbol | null {
  const m = message.toLowerCase();
  if (m.includes('favorite') || m.includes('saved')) return 'heart.fill';
  if (m.includes('frame:')) return 'aspectratio';
  if (m.includes('look closer')) return 'magnifyingglass';
  if (m.includes('study')) return 'pause.fill';
  if (m.includes('resumed')) return 'play.fill';
  if (m.includes('evening') || m.includes('night') || m.includes('dark')) return 'moon.stars.fill';
  if (m.includes('sdr') || m.includes('hdr')) return 'sparkles.tv';
  if (m.includes('timer') || m.includes('pace')) return 'timer';
  if (m.includes('hidden')) return 'eye.slash';
  return null;
}

type ToastProps = {
  message: string | null;
};

/** Native Apple TV HUD-style Liquid Glass status pill with slide-in spring and contextual SF Symbol. */
export function StatusPill({ message }: ToastProps) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(-10)).current;
  const lastMessage = useRef<string>('');
  if (message) lastMessage.current = message;

  useEffect(() => {
    if (message) {
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }),
        Animated.spring(translateY, { toValue: 0, tension: 240, friction: 22, useNativeDriver: true }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(opacity, { toValue: 0, duration: 380, useNativeDriver: true }),
        Animated.timing(translateY, { toValue: -8, duration: 380, useNativeDriver: true }),
      ]).start();
    }
  }, [message, opacity, translateY]);

  if (!lastMessage.current) return null;
  const icon = toastIconFor(lastMessage.current);

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.toastWrap, { opacity, transform: [{ translateY }] }]}
    >
      <GlassSurface tintColor="rgba(16, 15, 14, 0.44)" style={styles.toastPill}>
        {icon && <TvIcon name={icon} size={18} color="#f1d096" weight="medium" />}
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
    bottom: TV_SAFE_VERTICAL,
    alignItems: 'center',
    zIndex: 10,
  },
  captionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 24,
    borderRadius: 24,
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
    color: 'rgba(240, 234, 222, 0.62)',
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
    borderRadius: 26,
    borderCurve: 'continuous',
    paddingHorizontal: 28,
    paddingVertical: 20,
    marginBottom: 12,
  },
  noteTextCol: {
    flex: 1,
    minWidth: 0,
  },
  noteEyebrow: {
    color: 'rgba(241, 208, 150, 0.86)',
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
    color: 'rgba(226, 220, 210, 0.60)',
    fontSize: 14,
    marginTop: 6,
  },
  noteFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginTop: 12,
  },
  noteScanHint: {
    color: 'rgba(226, 220, 210, 0.48)',
    fontSize: 14,
    flexShrink: 1,
  },
  drawerPill: {
    height: 40,
    borderRadius: 20,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  drawerPillActive: {
    backgroundColor: 'rgba(241, 208, 150, 0.22)',
    borderColor: 'rgba(241, 208, 150, 0.56)',
  },
  drawerPillFocused: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderColor: '#ffffff',
  },
  drawerPillText: {
    fontSize: 15,
    fontWeight: '600',
  },
  overlayLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 30,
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
    paddingBottom: TV_SAFE_VERTICAL,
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
  deckPaired: {
    color: 'rgba(241, 208, 150, 0.82)',
    fontSize: 15,
    lineHeight: 20,
    marginTop: 3,
  },
  captionPaired: {
    color: 'rgba(241, 208, 150, 0.72)',
    fontSize: 14,
    lineHeight: 19,
    marginTop: 2,
  },
  deckActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  circleBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleBtnActive: {
    backgroundColor: 'rgba(241, 208, 150, 0.22)',
    borderColor: 'rgba(241, 208, 150, 0.50)',
  },
  circleBtnFocused: {
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderColor: '#ffffff',
    boxShadow: '0px 14px 32px rgba(0, 0, 0, 0.52)',
  },
  deckCapsule: {
    marginTop: 12,
    borderRadius: 34,
    borderCurve: 'continuous',
    padding: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  deckSegment: {
    height: 54,
    borderRadius: 27,
    paddingHorizontal: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  deckSegmentFocused: {
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    boxShadow: '0px 12px 28px rgba(0, 0, 0, 0.48)',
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
    fontSize: 18,
    fontWeight: '600',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  deckSegValueFocused: {
    color: '#141312',
  },
  deckSegLabel: {
    color: 'rgba(238, 232, 222, 0.54)',
    fontSize: 15,
    fontWeight: '500',
  },
  deckSegLabelFocused: {
    color: 'rgba(20, 19, 18, 0.56)',
  },
  deckFootRow: {
    marginTop: 12,
    paddingHorizontal: 22,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  deckFootHint: {
    color: 'rgba(240, 234, 224, 0.62)',
    fontSize: 15,
  },
  deckFootClose: {
    color: 'rgba(240, 234, 224, 0.44)',
    fontSize: 15,
  },
  sidebarBackdrop: {
    flex: 1,
    backgroundColor: 'transparent',
    justifyContent: 'center',
    alignItems: 'flex-start',
    paddingLeft: 76,
    paddingVertical: TV_SAFE_VERTICAL,
  },
  sidebarCard: {
    width: SIDEBAR_WIDTH,
    borderRadius: 32,
    borderCurve: 'continuous',
    paddingHorizontal: 28,
    paddingTop: 28,
    paddingBottom: 24,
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
  sidebarPaired: {
    color: 'rgba(241, 208, 150, 0.84)',
    fontSize: 14,
    lineHeight: 19,
    marginTop: 6,
  },
  sidebarNoteBox: {
    marginTop: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    gap: 10,
  },
  sidebarNoteText: {
    color: 'rgba(238, 232, 222, 0.84)',
    fontSize: 14,
    lineHeight: 20,
  },
  sidebarQrRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  sidebarQrWrap: {
    flexShrink: 0,
  },
  sidebarQrMeta: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  sidebarQrEyebrow: {
    color: 'rgba(241, 208, 150, 0.86)',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  sidebarQrHint: {
    color: 'rgba(226, 220, 210, 0.72)',
    fontSize: 13,
    lineHeight: 18,
  },
  sidebarList: {
    marginTop: 18,
    gap: 8,
  },
  sidebarRow: {
    height: 54,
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
    boxShadow: '0px 12px 26px rgba(0, 0, 0, 0.46)',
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
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
  },
  sidebarActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  sidebarAction: {
    height: 68,
    borderRadius: 16,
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
    boxShadow: '0px 12px 26px rgba(0, 0, 0, 0.46)',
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
  toastWrap: {
    position: 'absolute',
    top: TV_SAFE_VERTICAL,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 11,
  },
  toastPill: {
    borderRadius: 999,
    borderCurve: 'continuous',
    paddingHorizontal: 26,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  toastText: {
    color: '#f6f2ea',
    fontSize: 19,
    fontWeight: '500',
    letterSpacing: 0.1,
    fontVariant: ['tabular-nums'],
  },
});
