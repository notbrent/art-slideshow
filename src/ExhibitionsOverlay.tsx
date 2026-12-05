import { Image } from 'expo-image';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useMemo, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  TVFocusGuideView,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import type { TvDisplayModeInfo } from '../modules/tv-display-mode';
import {
  GALLERY_HOURS_LABELS,
  SESSION_DURATION_LABELS,
  type GalleryHoursMode,
  type SessionDuration,
} from './ambiance';
import type { AuthoredExhibition, AuthoredExhibitionId } from './authoredExhibitions';
import { getThumbnailUrl, type CatalogueEntry } from './catalogue';
import {
  MOOD_FILTER_LABELS,
  MUSEUM_FILTER_LABELS,
  ORIENTATION_FILTER_LABELS,
  SLIDE_PACE_LABELS,
  SUBJECT_FILTER_LABELS,
  type ExhibitionId,
  type GalleryFilters,
} from './curation';
import { TV_SAFE_HORIZONTAL, TV_SAFE_VERTICAL, useTvFocusSpring } from './tvFocus';

const THUMB_MONET = require('../assets/starter/monet-antibes.jpg');
const THUMB_VANGOGH = require('../assets/starter/vangogh-plane-trees.jpg');
const THUMB_HIROSHIGE = require('../assets/starter/hiroshige-yahagi.jpg');
const THUMB_PISSARRO = require('../assets/starter/pissarro-fishmarket.jpg');

type OverlayTab = 'exhibitions' | 'filters' | 'oled';

type GlassSurfaceComponent = (props: {
  style?: StyleProp<ViewStyle>;
  tintColor?: string;
  glassStyle?: 'regular' | 'clear';
  children: ReactNode;
}) => React.JSX.Element;

type ExhibitionCardSpec = {
  id: Exclude<ExhibitionId, 'all'>;
  title: string;
  subtitle: string;
  thumb: number | string | null;
  hint: string;
  warmTint?: boolean;
};

type ExhibitionsOverlayProps = {
  GlassSurface: GlassSurfaceComponent;
  filters: GalleryFilters;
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
  visible: boolean;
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
  onInteraction: () => void;
};

type PressableNode = ComponentRef<typeof Pressable>;

function TabIcon({ name, color, size = 18 }: { name: SFSymbol; color: string; size?: number }) {
  return (
    <SymbolView
      name={name}
      size={size}
      weight="medium"
      scale="medium"
      tintColor={color}
      type="hierarchical"
      resizeMode="scaleAspectFit"
    />
  );
}

function SegmentedTabButton({
  icon,
  label,
  selected,
  badgeCount,
  focusable,
  buttonRef,
  onPress,
  onFocus,
}: {
  icon: SFSymbol;
  label: string;
  selected: boolean;
  badgeCount?: number;
  focusable: boolean;
  buttonRef?: (node: PressableNode | null) => void;
  onPress: () => void;
  onFocus: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const scale = useTvFocusSpring(focused, 1.05);

  useEffect(() => {
    if (!focusable) setFocused(false);
  }, [focusable]);

  const fgColor = focused
    ? '#141312'
    : selected
      ? '#f6ddb0'
      : 'rgba(240, 236, 228, 0.78)';

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        ref={buttonRef}
        focusable={focusable}
        tvParallaxProperties={{ enabled: false }}
        onFocus={() => {
          setFocused(true);
          onFocus();
        }}
        onBlur={() => setFocused(false)}
        onPress={onPress}
        style={[
          styles.tabBtn,
          selected && styles.tabBtnSelected,
          focused && styles.tabBtnFocused,
        ]}
      >
        <TabIcon name={icon} color={fgColor} size={18} />
        <Text style={[styles.tabLabel, { color: fgColor }]} numberOfLines={1}>
          {label}
        </Text>
        {badgeCount ? (
          <View style={[styles.tabDot, focused && styles.tabDotFocused]}>
            <Text style={[styles.tabDotText, focused && styles.tabDotTextFocused]}>
              {badgeCount}
            </Text>
          </View>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

function ExhibitionCard({
  spec,
  active,
  focusable,
  preferredFocus,
  onPress,
  onFocus,
}: {
  spec: ExhibitionCardSpec;
  active: boolean;
  focusable: boolean;
  preferredFocus?: boolean;
  onPress: () => void;
  onFocus: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const scale = useTvFocusSpring(focused, 1.055);

  useEffect(() => {
    if (!focusable) setFocused(false);
  }, [focusable]);

  return (
    <Animated.View style={[styles.cardFlex, { transform: [{ scale }], zIndex: focused ? 6 : 1 }]}>
      <Pressable
        focusable={focusable}
        hasTVPreferredFocus={preferredFocus}
        tvParallaxProperties={{
          enabled: true,
          shiftDistanceX: 4,
          shiftDistanceY: 4,
          tiltAngle: 0.03,
          magnification: 1.03,
        }}
        onFocus={() => {
          setFocused(true);
          onFocus();
        }}
        onBlur={() => setFocused(false)}
        onPress={onPress}
        style={[
          styles.card,
          active && styles.cardActive,
          focused && styles.cardFocused,
        ]}
      >
        {spec.thumb !== null ? (
          <Image
            source={spec.thumb}
            contentFit="cover"
            style={[styles.cardImage, spec.warmTint && styles.cardImageDim]}
          />
        ) : (
          <View pointerEvents="none" style={styles.cardFavoritesEmpty}>
            <View style={styles.cardFavoritesHalo}>
              <TabIcon name="heart.fill" color="rgba(241, 208, 150, 0.86)" size={38} />
            </View>
          </View>
        )}
        {spec.warmTint && spec.thumb !== null && (
          <View pointerEvents="none" style={styles.cardWarmWash} />
        )}
        <View pointerEvents="none" style={styles.cardGradient}>
          {active && (
            <View style={styles.activeBadge}>
              <Text style={styles.activeBadgeText}>NOW PLAYING</Text>
            </View>
          )}
          <View style={styles.cardCopy}>
            <Text style={styles.cardName} numberOfLines={2}>
              {spec.title}
            </Text>
            <Text style={styles.cardSub} numberOfLines={1}>
              {spec.subtitle}
            </Text>
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

function VisitChip({
  icon,
  title,
  subtitle,
  active,
  focusable,
  onPress,
  onFocus,
}: {
  icon: SFSymbol;
  title: string;
  subtitle: string;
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

  const iconColor = focused ? '#141312' : active ? '#f6ddb0' : 'rgba(244, 240, 232, 0.80)';

  return (
    <Animated.View style={[styles.chipFlex, { transform: [{ scale }], zIndex: focused ? 4 : 1 }]}>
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
          styles.chip,
          active && styles.chipActive,
          focused && styles.chipFocused,
        ]}
      >
        <View style={styles.chipTop}>
          <TabIcon name={icon} color={iconColor} size={18} />
          <Text
            style={[
              styles.chipTitle,
              active && styles.chipTitleActive,
              focused && styles.chipTitleFocused,
            ]}
            numberOfLines={1}
          >
            {title}
          </Text>
        </View>
        <Text
          style={[
            styles.chipSub,
            active && styles.chipSubActive,
            focused && styles.chipSubFocused,
          ]}
          numberOfLines={1}
        >
          {subtitle}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

function SettingTile({
  icon,
  label,
  value,
  description,
  active,
  focusable,
  preferredFocus,
  onPress,
  onFocus,
}: {
  icon: SFSymbol;
  label: string;
  value: string;
  description?: string;
  active?: boolean;
  focusable: boolean;
  preferredFocus?: boolean;
  onPress: () => void;
  onFocus: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const scale = useTvFocusSpring(focused, 1.04);

  useEffect(() => {
    if (!focusable) setFocused(false);
  }, [focusable]);

  const iconColor = focused ? '#141312' : active ? '#f6ddb0' : 'rgba(244, 240, 232, 0.82)';

  return (
    <Animated.View style={[styles.tileFlex, { transform: [{ scale }], zIndex: focused ? 5 : 1 }]}>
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
        style={[
          styles.tile,
          active && styles.tileActive,
          focused && styles.tileFocused,
        ]}
      >
        <View style={styles.tileHeader}>
          <TabIcon name={icon} color={iconColor} size={22} />
          <Text
            style={[
              styles.tileLabel,
              active && styles.tileLabelActive,
              focused && styles.tileLabelFocused,
            ]}
            numberOfLines={1}
          >
            {label}
          </Text>
        </View>
        <Text
          style={[
            styles.tileValue,
            active && styles.tileValueActive,
            focused && styles.tileValueFocused,
          ]}
          numberOfLines={1}
        >
          {value}
        </Text>
        {description ? (
          <Text
            style={[styles.tileDesc, focused && styles.tileDescFocused]}
            numberOfLines={2}
          >
            {description}
          </Text>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

/**
 * Native tvOS 26/27 Liquid Glass Tabbed Gallery Sheet.
 *
 * Uses a floating Liquid Glass segmented tab bar (`Exhibitions` · `Filters` · `OLED Care`)
 * so each view preserves generous 10-foot Apple TV breathing room, native safe-area margins
 * (90pt sides / 60pt bottom), tactile spring focus elevation, and 3D artwork card parallax.
 */
export function ExhibitionsOverlay({
  GlassSurface,
  filters,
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
  visible,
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
  onInteraction,
}: ExhibitionsOverlayProps) {
  const [activeTab, setActiveTab] = useState<OverlayTab>('exhibitions');
  const [showRecent, setShowRecent] = useState(false);
  const [topBarFocused, setTopBarFocused] = useState(false);
  const [focusFirstFilterTile, setFocusFirstFilterTile] = useState(false);
  const [exhibitionsTabNode, setExhibitionsTabNode] = useState<PressableNode | null>(null);
  const [filtersTabNode, setFiltersTabNode] = useState<PressableNode | null>(null);
  const [oledTabNode, setOledTabNode] = useState<PressableNode | null>(null);
  const [focusHint, setFocusHint] = useState(
    'Select an exhibition or finite museum visit · Back to return'
  );

  useEffect(() => {
    if (!visible) {
      setShowRecent(false);
      setActiveTab('exhibitions');
      setTopBarFocused(false);
      setFocusFirstFilterTile(false);
    }
  }, [visible]);

  useEffect(() => {
    if (activeTab !== 'filters') {
      setFocusFirstFilterTile(false);
    }
  }, [activeTab]);

  const activeTabNode =
    activeTab === 'exhibitions'
      ? exhibitionsTabNode
      : activeTab === 'filters'
        ? filtersTabNode
        : oledTabNode;

  // When focus is outside the top bar, direct Up from ANY card/tile straight to the
  // currently active tab so pressing Up from the far right never accidentally jumps
  // onto OLED Care and switches tabs. Clear destinations while inside the bar so
  // Left/Right tab switching stays completely native.
  const topBarDestinations = useMemo(
    () => (topBarFocused || !activeTabNode ? [] : [activeTabNode]),
    [topBarFocused, activeTabNode]
  );

  const cards: ExhibitionCardSpec[] = [
    {
      id: 'impressionist-light',
      title: 'Impressionist Light',
      subtitle: 'NGA · Met · CMA',
      thumb: THUMB_MONET,
      hint: 'Sunlit Impressionist & early modern paintings across three museums',
    },
    {
      id: 'evening-nocturnes',
      title: 'Evening Nocturnes',
      subtitle: 'Measured Dark OLED',
      thumb: THUMB_VANGOGH,
      hint: 'Pixel-measured low-luminance dark & moonlit paintings for night viewing',
    },
    {
      id: 'japanese-woodblocks',
      title: 'Japanese Woodblocks',
      subtitle: 'Ukiyo-e · Landscape',
      thumb: THUMB_HIROSHIGE,
      hint: 'Classic Japanese woodblock prints & paintings',
    },
    {
      id: 'nordic-dutch-seas',
      title: 'Nordic & Dutch Seas',
      subtitle: 'NGA · CMA · 1600–1900',
      thumb: THUMB_PISSARRO,
      hint: 'Dutch Golden Age masters, Nordic light & coastal seascapes',
    },
    {
      id: 'favorites',
      title: 'Your Favorites',
      subtitle:
        favoriteCount > 0
          ? `${favoriteCount} Saved ${favoriteCount === 1 ? 'Work' : 'Works'}`
          : 'Save with ♥',
      thumb: favoritePreviewEntry
        ? (favoritePreviewEntry.localSource ?? getThumbnailUrl(favoritePreviewEntry))
        : null,
      warmTint: true,
      hint:
        favoriteCount > 0
          ? `Play exclusively from your ${favoriteCount} saved favorites`
          : 'Press ♥ or long-press Select on any artwork to save favorites',
    },
  ];

  const activeFilterCount =
    (filters.museum !== 'all' ? 1 : 0) +
    (filters.subject !== 'all' ? 1 : 0) +
    (filters.orientation !== 'all' ? 1 : 0) +
    (filters.mood !== 'all' ? 1 : 0) +
    (filters.pace !== '5m' ? 1 : 0) +
    (filters.artist ? 1 : 0);

  const isFiltered = filters.exhibition !== 'all' || activeFilterCount > 0;

  const headerMeta = activeAuthoredShowTitle
    ? `Now Playing: ${activeAuthoredShowTitle}`
    : filters.artist
      ? `Artist: ${filters.artist} · ${matchingCount.toLocaleString()}`
      : isFiltered
        ? `${matchingCount.toLocaleString()} matching ${matchingCount === 1 ? 'work' : 'works'}`
        : `${totalPaintingsCount.toLocaleString()} CC0 paintings · 3 museums`;

  const displaySummary =
    displayMode?.displayState === 'hdr'
      ? suppressHdrWarning
        ? 'HDR · Alert Off'
        : 'HDR Detected'
      : displayMode?.displayState === 'sdr'
        ? suppressHdrWarning
          ? 'SDR · Alert Off'
          : 'SDR · Protected'
        : suppressHdrWarning
          ? 'Alert Off'
          : 'Auto Check';

  const handleFocus = (hint: string) => {
    setFocusHint(hint);
    onInteraction();
  };

  return (
    <View style={styles.root}>
      <View style={styles.scrim}>
        {/* Full-width TVFocusGuideView so pressing Up from ANY card or tile lands on the active tab. */}
        <TVFocusGuideView
          autoFocus
          destinations={topBarDestinations}
          onFocusEnter={() => setTopBarFocused(true)}
          onFocusLeave={() => setTopBarFocused(false)}
          style={styles.topBar}
        >
          <GlassSurface tintColor="rgba(20, 20, 24, 0.30)" style={styles.tabBar}>
            <SegmentedTabButton
              icon="photo.on.rectangle.angled"
              label="Exhibitions"
              selected={activeTab === 'exhibitions'}
              focusable={visible}
              buttonRef={setExhibitionsTabNode}
              onPress={() => {
                setActiveTab('exhibitions');
                setShowRecent(false);
                onInteraction();
              }}
              onFocus={() => {
                setActiveTab('exhibitions');
                handleFocus('Browse curated museum exhibitions & 20-minute finite visits');
              }}
            />
            <SegmentedTabButton
              icon="slider.horizontal.3"
              label="Filters"
              selected={activeTab === 'filters'}
              badgeCount={activeFilterCount > 0 ? activeFilterCount : undefined}
              focusable={visible}
              buttonRef={setFiltersTabNode}
              onPress={() => {
                setActiveTab('filters');
                onInteraction();
              }}
              onFocus={() => {
                setActiveTab('filters');
                handleFocus('Filter by Museum, Subject, TV Fit, Measured Mood & Rotation Pace');
              }}
            />
            <SegmentedTabButton
              icon="sparkles.tv"
              label="OLED Care"
              selected={activeTab === 'oled'}
              focusable={visible}
              buttonRef={setOledTabNode}
              onPress={() => {
                setActiveTab('oled');
                onInteraction();
              }}
              onFocus={() => {
                setActiveTab('oled');
                handleFocus('Configure Stop Timer, Gallery Hours & SDR/HDR display protection');
              }}
            />
          </GlassSurface>

          <Text style={styles.headerMeta} numberOfLines={1}>
            {headerMeta}
          </Text>
        </TVFocusGuideView>

        {/* Tab 1: Curated Exhibitions + Finite Museum Visits */}
        {activeTab === 'exhibitions' && (
          <View key="tab-exhibitions" style={styles.tabBody}>
            {showRecent && recentEntries.length > 0 ? (
              <TVFocusGuideView autoFocus style={styles.rowGuide}>
                <View style={styles.cardsRow}>
                  {recentEntries.slice(0, 5).map((item, idx) => (
                    <Pressable
                      key={item.id}
                      focusable={visible}
                      hasTVPreferredFocus={visible && !topBarFocused && idx === 0}
                      tvParallaxProperties={{
                        enabled: true,
                        shiftDistanceX: 4,
                        shiftDistanceY: 4,
                        tiltAngle: 0.03,
                        magnification: 1.03,
                      }}
                      onFocus={() =>
                        handleFocus(`Reopen "${item.title}" by ${item.artist || 'Unknown'}`)
                      }
                      onPress={() => onJumpToRecent(item)}
                      style={({ focused }) => [
                        styles.card,
                        styles.cardFlex,
                        focused && styles.cardFocused,
                      ]}
                    >
                      <Image
                        source={item.localSource ?? getThumbnailUrl(item)}
                        contentFit="cover"
                        style={styles.cardImage}
                      />
                      <View pointerEvents="none" style={styles.cardGradient}>
                        <View style={styles.cardCopy}>
                          <Text style={styles.cardName} numberOfLines={2}>
                            {item.title}
                          </Text>
                          <Text style={styles.cardSub} numberOfLines={1}>
                            {item.date || item.artist}
                          </Text>
                        </View>
                      </View>
                    </Pressable>
                  ))}
                </View>
              </TVFocusGuideView>
            ) : (
              <TVFocusGuideView autoFocus style={styles.rowGuide}>
                <View style={styles.cardsRow}>
                  {cards.map((card, index) => (
                    <ExhibitionCard
                      key={card.id}
                      spec={card}
                      active={!activeAuthoredShowTitle && filters.exhibition === card.id}
                      focusable={visible}
                      preferredFocus={
                        visible &&
                        !topBarFocused &&
                        (filters.exhibition === card.id ||
                          (filters.exhibition === 'all' && index === 0))
                      }
                      onPress={() => onSelectExhibition(card.id)}
                      onFocus={() => handleFocus(card.hint)}
                    />
                  ))}
                </View>
              </TVFocusGuideView>
            )}

            <TVFocusGuideView autoFocus style={styles.rowGuide}>
              <View style={styles.chipsRow}>
                <VisitChip
                  icon="moon.stars.fill"
                  title="Evening Gallery"
                  subtitle="Dark OLED · 60m"
                  active={
                    !activeAuthoredShowTitle &&
                    filters.exhibition === 'evening-nocturnes' &&
                    sessionDuration === '1h'
                  }
                  focusable={visible}
                  onPress={onStartEveningGallery}
                  onFocus={() =>
                    handleFocus(
                      'One-tap living-room preset: measured Dark OLED works, no auto-titles, 60-min stop timer'
                    )
                  }
                />
                {authoredExhibitions.map((show) => (
                  <VisitChip
                    key={show.id}
                    icon="play.rectangle"
                    title={show.title}
                    subtitle={show.durationLabel}
                    active={activeAuthoredShowTitle === show.title}
                    focusable={visible}
                    onPress={() => onStartAuthoredExhibition(show.id)}
                    onFocus={() => handleFocus(`${show.subtitle} · ${show.openingNote}`)}
                  />
                ))}
                {recentEntries.length > 0 && (
                  <VisitChip
                    icon="clock.arrow.circlepath"
                    title={showRecent ? 'All Exhibitions' : 'Recently Viewed'}
                    subtitle={`${Math.min(5, recentEntries.length)} works`}
                    active={showRecent}
                    focusable={visible}
                    onPress={() => setShowRecent((prev) => !prev)}
                    onFocus={() => handleFocus('Revisit paintings from your recent sessions')}
                  />
                )}
              </View>
            </TVFocusGuideView>
          </View>
        )}

        {/* Tab 2: Spacious tvOS Filter Tiles */}
        {activeTab === 'filters' && (
          <View key="tab-filters" style={styles.tabBody}>
            <TVFocusGuideView autoFocus style={styles.rowGuide}>
              <View style={styles.tilesRow}>
                <SettingTile
                  icon="building.columns"
                  label="Museum"
                  value={MUSEUM_FILTER_LABELS[filters.museum]}
                  description="Cleveland, National Gallery, or The Met"
                  active={filters.museum !== 'all'}
                  focusable={visible}
                  preferredFocus={focusFirstFilterTile}
                  onPress={onCycleMuseum}
                  onFocus={() => {
                    if (focusFirstFilterTile) setFocusFirstFilterTile(false);
                    handleFocus('Press Select to cycle museum collections');
                  }}
                />
                <SettingTile
                  icon="paintpalette"
                  label="Subject"
                  value={SUBJECT_FILTER_LABELS[filters.subject]}
                  description="Landscapes, seascapes, portraits, night"
                  active={filters.subject !== 'all'}
                  focusable={visible}
                  onPress={onCycleSubject}
                  onFocus={() => handleFocus('Press Select to cycle artwork themes')}
                />
                <SettingTile
                  icon="aspectratio"
                  label="TV Fit"
                  value={ORIENTATION_FILTER_LABELS[filters.orientation]}
                  description="All shapes, 16:9 Landscape, or Portrait"
                  active={filters.orientation !== 'all'}
                  focusable={visible}
                  onPress={onCycleOrientation}
                  onFocus={() => handleFocus('Press Select to match artwork orientation to your TV')}
                />
                <SettingTile
                  icon="circle.lefthalf.filled"
                  label="Mood"
                  value={MOOD_FILTER_LABELS[filters.mood]}
                  description="Pixel-measured Dark OLED, Warm, Cool, Airy"
                  active={filters.mood !== 'all'}
                  focusable={visible}
                  onPress={onCycleMood}
                  onFocus={() => handleFocus('Press Select to filter by measured luminance & palette')}
                />
                <SettingTile
                  icon="timer"
                  label="Pace"
                  value={SLIDE_PACE_LABELS[filters.pace]}
                  description="1m, 2m, 3m, or 5m max OLED ceiling"
                  active={filters.pace !== '5m'}
                  focusable={visible}
                  onPress={onCyclePace}
                  onFocus={() => handleFocus('Press Select to adjust rotation pace (5m strict OLED cap)')}
                />
              </View>
            </TVFocusGuideView>

            {activeFilterCount > 0 && (
              <TVFocusGuideView autoFocus style={styles.resetGuide}>
                <Pressable
                  focusable={visible}
                  tvParallaxProperties={{ enabled: false }}
                  onFocus={() => handleFocus('Clear all active filters and return to full curated galleries')}
                  onPress={() => {
                    setFocusFirstFilterTile(true);
                    onResetFilters();
                  }}
                  style={({ focused }) => [styles.resetBtn, focused && styles.resetBtnFocused]}
                >
                  {({ focused }) => (
                    <Text style={[styles.resetLabel, focused && styles.resetLabelFocused]}>
                      Reset All Filters
                    </Text>
                  )}
                </Pressable>
              </TVFocusGuideView>
            )}
          </View>
        )}

        {/* Tab 3: Apple TV Settings-style OLED Care */}
        {activeTab === 'oled' && (
          <View key="tab-oled" style={styles.tabBody}>
            <TVFocusGuideView autoFocus style={styles.rowGuide}>
              <View style={styles.tilesRow}>
                <SettingTile
                  icon="hourglass"
                  label="Stop Timer"
                  value={SESSION_DURATION_LABELS[sessionDuration]}
                  description="Fades cleanly to pure black and releases tvOS sleep timer"
                  active={sessionDuration !== '2h'}
                  focusable={visible}
                  onPress={onCycleSessionDuration}
                  onFocus={() => handleFocus('Press Select to choose 1 hour, 2 hours, or 4 hours')}
                />
                <SettingTile
                  icon="moon.haze"
                  label="Gallery Hours"
                  value={GALLERY_HOURS_LABELS[galleryHours]}
                  description="Smart Night switches to Dark OLED at 8pm & blacks out 11pm–7am"
                  active={galleryHours !== 'off'}
                  focusable={visible}
                  onPress={onCycleGalleryHours}
                  onFocus={() => handleFocus('Press Select to schedule active living-room hours')}
                />
                <SettingTile
                  icon="display.trianglebadge.exclamationmark"
                  label="OLED Display"
                  value={displaySummary}
                  description={
                    suppressHdrWarning
                      ? 'HDR warning is silenced — Select to re-enable & re-check display'
                      : 'Monitors SDR/HDR headroom & Match Content automatically'
                  }
                  active={displayMode?.displayState === 'hdr' || suppressHdrWarning}
                  focusable={visible}
                  onPress={onToggleHdrWarning}
                  onFocus={() =>
                    handleFocus(
                      suppressHdrWarning
                        ? 'Press Select to re-enable the HDR warning and check display mode'
                        : 'Press Select to re-check current SDR/HDR output immediately'
                    )
                  }
                />
              </View>
            </TVFocusGuideView>

            <Text style={styles.oledPolicyNote}>
              Always-on protections: 5 min max exposure per work · Native Swift blanking watchdog · ±36px 4K pixel-shift orbit · Per-artwork APL dimming
            </Text>
          </View>
        )}

        <View style={styles.footerRow}>
          <Text style={styles.footerHint} numberOfLines={1}>
            {focusHint}
          </Text>
          <Text style={styles.footerClose}>Back to return</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  scrim: {
    width: '100%',
    paddingTop: 72,
    paddingHorizontal: TV_SAFE_HORIZONTAL,
    paddingBottom: TV_SAFE_VERTICAL,
    gap: 24,
    experimental_backgroundImage:
      'linear-gradient(to top, rgba(6, 6, 8, 0.96) 0%, rgba(6, 6, 8, 0.84) 68%, rgba(6, 6, 8, 0) 100%)',
  },
  topBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 24,
  },
  tabBar: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    padding: 6,
    borderRadius: 999,
    gap: 6,
  },
  tabBtn: {
    height: 50,
    borderRadius: 25,
    paddingHorizontal: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: 'transparent',
  },
  tabBtnSelected: {
    backgroundColor: 'rgba(241, 208, 150, 0.18)',
  },
  tabBtnFocused: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    boxShadow: '0px 10px 26px rgba(0, 0, 0, 0.48)',
  },
  tabLabel: {
    fontSize: 19,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  tabDot: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    backgroundColor: 'rgba(241, 208, 150, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabDotFocused: {
    backgroundColor: 'rgba(20, 19, 18, 0.16)',
  },
  tabDotText: {
    color: '#f6ddb0',
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  tabDotTextFocused: {
    color: '#141312',
  },
  headerMeta: {
    color: 'rgba(241, 208, 150, 0.90)',
    fontSize: 20,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    textAlign: 'right',
  },
  tabBody: {
    gap: 20,
    minHeight: 314,
    justifyContent: 'flex-start',
  },
  rowGuide: {
    width: '100%',
  },
  cardsRow: {
    flexDirection: 'row',
    gap: 22,
  },
  cardFlex: {
    flex: 1,
  },
  card: {
    height: 214,
    borderRadius: 24,
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: '#17171c',
    borderWidth: 2.5,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    boxShadow: '0px 16px 38px rgba(0, 0, 0, 0.50)',
  },
  cardActive: {
    borderColor: 'rgba(241, 208, 150, 0.78)',
  },
  cardFocused: {
    borderColor: '#ffffff',
    boxShadow: '0px 26px 56px rgba(0, 0, 0, 0.84)',
  },
  cardImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0.84,
  },
  cardImageDim: {
    opacity: 0.56,
  },
  cardWarmWash: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(92, 64, 28, 0.24)',
  },
  cardFavoritesEmpty: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 42,
    experimental_backgroundImage:
      'radial-gradient(circle at 50% 38%, rgba(241, 208, 150, 0.16) 0%, rgba(28, 25, 22, 0.92) 72%)',
  },
  cardFavoritesHalo: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: 'rgba(241, 208, 150, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(241, 208, 150, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    paddingVertical: 18,
    justifyContent: 'space-between',
    experimental_backgroundImage:
      'linear-gradient(to top, rgba(8, 8, 10, 0.90) 0%, rgba(8, 8, 10, 0.18) 58%, rgba(8, 8, 10, 0) 100%)',
  },
  activeBadge: {
    alignSelf: 'flex-end',
    backgroundColor: 'rgba(241, 208, 150, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(241, 208, 150, 0.62)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  activeBadgeText: {
    color: '#f6ddb0',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  cardCopy: {
    marginTop: 'auto',
  },
  cardName: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.3,
    lineHeight: 26,
  },
  cardSub: {
    color: 'rgba(240, 235, 226, 0.74)',
    fontSize: 16,
    marginTop: 4,
  },
  chipsRow: {
    flexDirection: 'row',
    gap: 16,
  },
  chipFlex: {
    flex: 1,
  },
  chip: {
    height: 78,
    borderRadius: 20,
    borderCurve: 'continuous',
    paddingHorizontal: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    justifyContent: 'center',
    gap: 4,
  },
  chipActive: {
    backgroundColor: 'rgba(241, 208, 150, 0.18)',
    borderColor: 'rgba(241, 208, 150, 0.54)',
  },
  chipFocused: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderColor: '#ffffff',
    boxShadow: '0px 16px 36px rgba(0, 0, 0, 0.58)',
  },
  chipTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  chipTitle: {
    color: '#faf7f1',
    fontSize: 18,
    fontWeight: '600',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  chipTitleActive: {
    color: '#f6ddb0',
  },
  chipTitleFocused: {
    color: '#141312',
  },
  chipSub: {
    color: 'rgba(236, 230, 220, 0.62)',
    fontSize: 15,
    fontVariant: ['tabular-nums'],
  },
  chipSubActive: {
    color: 'rgba(246, 221, 176, 0.82)',
  },
  chipSubFocused: {
    color: 'rgba(20, 19, 18, 0.68)',
  },
  tilesRow: {
    flexDirection: 'row',
    gap: 18,
  },
  tileFlex: {
    flex: 1,
  },
  tile: {
    minHeight: 196,
    borderRadius: 24,
    borderCurve: 'continuous',
    paddingHorizontal: 24,
    paddingVertical: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    justifyContent: 'space-between',
    gap: 10,
  },
  tileActive: {
    backgroundColor: 'rgba(241, 208, 150, 0.16)',
    borderColor: 'rgba(241, 208, 150, 0.52)',
  },
  tileFocused: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderColor: '#ffffff',
    boxShadow: '0px 22px 46px rgba(0, 0, 0, 0.64)',
  },
  tileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  tileLabel: {
    color: 'rgba(238, 234, 226, 0.68)',
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  tileLabelActive: {
    color: 'rgba(246, 221, 176, 0.86)',
  },
  tileLabelFocused: {
    color: 'rgba(20, 19, 18, 0.64)',
  },
  tileValue: {
    color: '#faf7f1',
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  tileValueActive: {
    color: '#f6ddb0',
  },
  tileValueFocused: {
    color: '#141312',
  },
  tileDesc: {
    color: 'rgba(232, 226, 218, 0.56)',
    fontSize: 15,
    lineHeight: 20,
  },
  tileDescFocused: {
    color: 'rgba(20, 19, 18, 0.66)',
  },
  resetGuide: {
    width: '100%',
    alignItems: 'flex-start',
  },
  resetBtn: {
    height: 50,
    borderRadius: 25,
    paddingHorizontal: 26,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetBtnFocused: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderColor: '#ffffff',
  },
  resetLabel: {
    color: '#faf7f1',
    fontSize: 17,
    fontWeight: '600',
  },
  resetLabelFocused: {
    color: '#141312',
  },
  oledPolicyNote: {
    color: 'rgba(236, 230, 220, 0.50)',
    fontSize: 16,
    letterSpacing: 0.1,
    paddingHorizontal: 4,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  footerHint: {
    color: 'rgba(240, 234, 224, 0.62)',
    fontSize: 16,
    flex: 1,
    marginRight: 24,
  },
  footerClose: {
    color: 'rgba(240, 234, 224, 0.44)',
    fontSize: 16,
  },
});
