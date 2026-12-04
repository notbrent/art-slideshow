import { Image } from 'expo-image';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TVFocusGuideView,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import {
  MOOD_FILTER_LABELS,
  MUSEUM_FILTER_LABELS,
  ORIENTATION_FILTER_LABELS,
  SLIDE_PACE_LABELS,
  SUBJECT_FILTER_LABELS,
  type ExhibitionId,
  type GalleryFilters,
} from './curation';

const THUMB_MONET = require('../assets/starter/monet-antibes.jpg');
const THUMB_VANGOGH = require('../assets/starter/vangogh-plane-trees.jpg');
const THUMB_HIROSHIGE = require('../assets/starter/hiroshige-yahagi.jpg');
const THUMB_PISSARRO = require('../assets/starter/pissarro-fishmarket.jpg');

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
  thumb: number;
  hint: string;
  warmTint?: boolean;
};

type ExhibitionsOverlayProps = {
  GlassSurface: GlassSurfaceComponent;
  filters: GalleryFilters;
  matchingCount: number;
  totalPaintingsCount: number;
  favoriteCount: number;
  visible: boolean;
  onSelectExhibition: (id: Exclude<ExhibitionId, 'all'>) => void;
  onCycleMuseum: () => void;
  onCycleSubject: () => void;
  onCycleOrientation: () => void;
  onCycleMood: () => void;
  onCyclePace: () => void;
  onInteraction: () => void;
};

type ExhibitionCardProps = {
  spec: ExhibitionCardSpec;
  active: boolean;
  focusable: boolean;
  preferredFocus?: boolean;
  onPress: () => void;
  onFocus: () => void;
};

function ExhibitionCard({
  spec,
  active,
  focusable,
  preferredFocus,
  onPress,
  onFocus,
}: ExhibitionCardProps) {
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
      style={[
        styles.card,
        active && styles.cardActive,
        focused && styles.cardFocused,
      ]}
    >
      <Image
        source={spec.thumb}
        contentFit="cover"
        style={[styles.cardImage, spec.warmTint && styles.cardImageDim]}
      />
      {spec.warmTint && <View pointerEvents="none" style={styles.cardWarmWash} />}
      <View pointerEvents="none" style={styles.cardGradient}>
        {active && (
          <View style={styles.activeBadge}>
            <Text style={styles.activeBadgeText}>ACTIVE</Text>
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
  );
}

type FilterPillProps = {
  label: string;
  value: string;
  active: boolean;
  focusable: boolean;
  onPress: () => void;
  onFocus: () => void;
};

function FilterPill({ label, value, active, focusable, onPress, onFocus }: FilterPillProps) {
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
        styles.pill,
        active && styles.pillActive,
        focused && styles.pillFocused,
      ]}
    >
      <Text
        style={[
          styles.pillKey,
          active && styles.pillKeyActive,
          focused && styles.pillKeyFocused,
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
      <Text
        style={[
          styles.pillValue,
          active && styles.pillValueActive,
          focused && styles.pillValueFocused,
        ]}
        numberOfLines={1}
      >
        {value}
      </Text>
    </Pressable>
  );
}

/**
 * Concept B: Curated Exhibitions Ribbon + Liquid Glass Quick Filter Bar.
 * Visual 1-click exhibition cards sit above a floating 5-pill filter capsule
 * (Museum, Subject, Fit, Mood, Pace) over a soft lower gradient scrim so the live
 * artwork remains visible above.
 */
export function ExhibitionsOverlay({
  GlassSurface,
  filters,
  matchingCount,
  totalPaintingsCount,
  favoriteCount,
  visible,
  onSelectExhibition,
  onCycleMuseum,
  onCycleSubject,
  onCycleOrientation,
  onCycleMood,
  onCyclePace,
  onInteraction,
}: ExhibitionsOverlayProps) {
  const [focusHint, setFocusHint] = useState(
    'Select an exhibition to play · Select again to return to All Galleries'
  );

  const cards: ExhibitionCardSpec[] = [
    {
      id: 'impressionist-light',
      title: 'Impressionist Light',
      subtitle: 'NGA · Met · CMA',
      thumb: THUMB_MONET,
      hint: 'Sunlit Impressionist & early modern paintings across museums',
    },
    {
      id: 'evening-nocturnes',
      title: 'Evening Nocturnes',
      subtitle: 'Dark OLED Palette',
      thumb: THUMB_VANGOGH,
      hint: 'Low-luminance dark & moonlit paintings crafted for night viewing',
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
      subtitle: 'SMK · NGA · 1600–1900',
      thumb: THUMB_PISSARRO,
      hint: 'Danish Golden Age, Dutch masters & coastal seascapes',
    },
    {
      id: 'favorites',
      title: '★ Your Favorites',
      subtitle:
        favoriteCount > 0
          ? `${favoriteCount} Saved ${favoriteCount === 1 ? 'Work' : 'Works'}`
          : 'Save works with ♥',
      thumb: THUMB_MONET,
      warmTint: true,
      hint:
        favoriteCount > 0
          ? `Play exclusively from your ${favoriteCount} saved favorites`
          : 'Press ♥ or long-press Select on any artwork to save favorites',
    },
  ];

  const isFiltered =
    filters.exhibition !== 'all' ||
    filters.museum !== 'all' ||
    filters.subject !== 'all' ||
    filters.orientation !== 'all' ||
    filters.mood !== 'all';

  const headerMeta = isFiltered
    ? `${matchingCount.toLocaleString()} matching ${matchingCount === 1 ? 'work' : 'works'}`
    : `${totalPaintingsCount.toLocaleString()} CC0 paintings across 4 museums`;

  const handleFocus = (hint: string) => {
    setFocusHint(hint);
    onInteraction();
  };

  return (
    <View style={styles.root}>
      <View style={styles.scrim}>
        <View style={styles.headerRow}>
          <Text style={styles.headerTitle}>CURATED EXHIBITIONS</Text>
          <Text style={styles.headerMeta}>{headerMeta}</Text>
        </View>

        <TVFocusGuideView autoFocus style={styles.rowGuide}>
          <View style={styles.cardsRow}>
            {cards.map((card, index) => (
              <ExhibitionCard
                key={card.id}
                spec={card}
                active={filters.exhibition === card.id}
                focusable={visible}
                preferredFocus={
                  visible &&
                  (filters.exhibition === card.id ||
                    (filters.exhibition === 'all' && index === 0))
                }
                onPress={() => onSelectExhibition(card.id)}
                onFocus={() => handleFocus(card.hint)}
              />
            ))}
          </View>
        </TVFocusGuideView>

        <TVFocusGuideView autoFocus style={styles.rowGuide}>
          <GlassSurface tintColor="rgba(18, 18, 22, 0.24)" style={styles.filterBar}>
            <FilterPill
              label="Museum"
              value={MUSEUM_FILTER_LABELS[filters.museum]}
              active={filters.museum !== 'all'}
              focusable={visible}
              onPress={onCycleMuseum}
              onFocus={() => handleFocus('Filter by museum (Cleveland, NGA, SMK Denmark, The Met)')}
            />
            <FilterPill
              label="Subject"
              value={SUBJECT_FILTER_LABELS[filters.subject]}
              active={filters.subject !== 'all'}
              focusable={visible}
              onPress={onCycleSubject}
              onFocus={() => handleFocus('Narrow by theme (Landscapes, Seascapes, Portraits, Still Life, Night)')}
            />
            <FilterPill
              label="Fit"
              value={ORIENTATION_FILTER_LABELS[filters.orientation]}
              active={filters.orientation !== 'all'}
              focusable={visible}
              onPress={onCycleOrientation}
              onFocus={() => handleFocus('Match TV shape (All, Landscape 16:9, or Portrait)')}
            />
            <FilterPill
              label="Mood"
              value={MOOD_FILTER_LABELS[filters.mood]}
              active={filters.mood !== 'all'}
              focusable={visible}
              onPress={onCycleMood}
              onFocus={() => handleFocus('Filter by palette & lighting (Dark OLED, Warm, Cool, Airy)')}
            />
            <FilterPill
              label="Pace"
              value={SLIDE_PACE_LABELS[filters.pace]}
              active={filters.pace !== '5m'}
              focusable={visible}
              onPress={onCyclePace}
              onFocus={() => handleFocus('Slide rotation interval (1m, 3m, 5m, 15m, 30m, or Stay w/ Pixel Shift)')}
            />
          </GlassSurface>
        </TVFocusGuideView>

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
    paddingTop: 92,
    paddingHorizontal: 88,
    paddingBottom: 42,
    gap: 24,
    experimental_backgroundImage:
      'linear-gradient(to top, rgba(8, 8, 10, 0.94) 0%, rgba(8, 8, 10, 0.76) 66%, rgba(8, 8, 10, 0) 100%)',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  headerTitle: {
    color: 'rgba(240, 234, 222, 0.72)',
    fontSize: 21,
    fontWeight: '600',
    letterSpacing: 3.0,
  },
  headerMeta: {
    color: 'rgba(241, 208, 150, 0.92)',
    fontSize: 22,
    fontWeight: '500',
  },
  rowGuide: {
    width: '100%',
  },
  cardsRow: {
    flexDirection: 'row',
    gap: 22,
  },
  card: {
    flex: 1,
    height: 224,
    borderRadius: 26,
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: '#17171c',
    borderWidth: 3,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    boxShadow: '0px 18px 40px rgba(0, 0, 0, 0.52)',
  },
  cardActive: {
    borderColor: 'rgba(241, 208, 150, 0.80)',
  },
  cardFocused: {
    borderColor: '#ffffff',
    transform: [{ scale: 1.04 }],
    boxShadow: '0px 26px 56px rgba(0, 0, 0, 0.82)',
    zIndex: 4,
  },
  cardImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0.80,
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
      'linear-gradient(to top, rgba(10, 10, 12, 0.90) 0%, rgba(10, 10, 12, 0.22) 58%, rgba(10, 10, 12, 0) 100%)',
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
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  cardCopy: {
    marginTop: 'auto',
  },
  cardName: {
    color: '#ffffff',
    fontSize: 24,
    fontWeight: '600',
    lineHeight: 28,
  },
  cardSub: {
    color: 'rgba(240, 235, 226, 0.76)',
    fontSize: 18,
    marginTop: 4,
  },
  filterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 999,
  },
  pill: {
    flex: 1,
    height: 62,
    borderRadius: 31,
    paddingHorizontal: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pillActive: {
    backgroundColor: 'rgba(241, 208, 150, 0.20)',
    borderColor: 'rgba(241, 208, 150, 0.52)',
  },
  pillFocused: {
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderColor: '#ffffff',
  },
  pillKey: {
    color: 'rgba(236, 230, 220, 0.54)',
    fontSize: 17,
    fontWeight: '500',
  },
  pillKeyActive: {
    color: 'rgba(246, 221, 176, 0.78)',
  },
  pillKeyFocused: {
    color: 'rgba(20, 19, 18, 0.56)',
  },
  pillValue: {
    color: '#faf7f1',
    fontSize: 19,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'right',
  },
  pillValueActive: {
    color: '#f6ddb0',
  },
  pillValueFocused: {
    color: '#141312',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 10,
    marginTop: -6,
  },
  footerHint: {
    color: 'rgba(240, 234, 224, 0.64)',
    fontSize: 16,
    flex: 1,
    marginRight: 20,
  },
  footerClose: {
    color: 'rgba(240, 234, 224, 0.46)',
    fontSize: 16,
  },
});
