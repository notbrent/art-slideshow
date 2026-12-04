import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatArtist } from './ambiance';
import type { CatalogueEntry } from './catalogue';

export type PlacardMode = 'hidden' | 'caption' | 'full';

type PlacardProps = {
  entry: CatalogueEntry;
  roomTitle: string;
  frameLabel: string;
  collectionLabel: string;
  mode: PlacardMode;
  isFavorite: boolean;
  isHeld: boolean;
  /** Subtle horizontal offset (in pt) varied per open to avoid static OLED pixel wear. */
  jitterX: number;
  onCycleFrame: () => void;
  onCycleCollection: () => void;
  onToggleFavorite: () => void;
  onToggleHold: () => void;
  onHideArtwork: () => void;
  onInteraction: () => void;
};

type ControlPillProps = {
  label: string;
  value?: string;
  active?: boolean;
  focusable: boolean;
  preferredFocus?: boolean;
  onPress: () => void;
  onFocus: () => void;
};

function ControlPill({
  label,
  value,
  active,
  focusable,
  preferredFocus,
  onPress,
  onFocus,
}: ControlPillProps) {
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
        styles.controlPill,
        active && styles.controlPillActive,
        focused && styles.controlPillFocused,
      ]}
    >
      <Text style={[styles.controlLabel, focused && styles.controlLabelFocused]}>{label}</Text>
      {value ? (
        <Text style={[styles.controlValue, focused && styles.controlValueFocused]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
    </Pressable>
  );
}

/**
 * Quiet, couch-legible museum artwork label with two OLED-safe states:
 * - `caption`: understated bottom title strip shown briefly (~6s) when a piece appears, then fades to 0.
 * - `full`: full museum placard opened via Down or Select with artwork details and focusable
 *   Frame / Collection / Favorite / Hold / Hide controls.
 */
export function MuseumPlacard({
  entry,
  roomTitle,
  frameLabel,
  collectionLabel,
  mode,
  isFavorite,
  isHeld,
  jitterX,
  onCycleFrame,
  onCycleCollection,
  onToggleFavorite,
  onToggleHold,
  onHideArtwork,
  onInteraction,
}: PlacardProps) {
  const visible = mode !== 'hidden';
  const isFull = mode === 'full';
  const opacity = useRef(new Animated.Value(0)).current;
  const lastModeRef = useRef<'caption' | 'full'>('caption');
  if (mode !== 'hidden') {
    lastModeRef.current = mode;
  }

  const artist = formatArtist(entry.artist);

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: visible ? 1 : 0,
      duration: visible ? 240 : 520,
      useNativeDriver: true,
    }).start();
  }, [opacity, visible]);

  const subtitleParts = [artist.name || 'Artist unknown', entry.date].filter(Boolean);
  const formattedTechnique = entry.technique
    ? entry.technique.charAt(0).toUpperCase() + entry.technique.slice(1)
    : '';
  const detailParts = [formattedTechnique, artist.detail].filter(Boolean);
  const accessibilityLabel = [entry.title, ...subtitleParts, 'Cleveland Museum of Art'].join('. ');
  const renderedMode = lastModeRef.current;

  return (
    <Animated.View
      pointerEvents={isFull ? 'auto' : 'none'}
      accessible={visible}
      accessibilityLiveRegion="polite"
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.placardWrap,
        {
          opacity,
          transform: [{ translateX: jitterX }],
        },
      ]}
    >
      {renderedMode === 'caption' ? (
        <View style={styles.captionCard}>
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
        </View>
      ) : (
        <View style={styles.placardCard}>
          <View style={styles.eyebrowRow}>
            <Text style={styles.eyebrow}>{roomTitle.toUpperCase()}</Text>
            {isFavorite && <Text style={styles.badge}>★ FAVORITE</Text>}
            {isHeld && <Text style={styles.badge}>❚❚ HELD</Text>}
          </View>
          <Text style={styles.title} numberOfLines={2}>
            {entry.title || 'Untitled'}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {subtitleParts.join('  ·  ')}
          </Text>
          {detailParts.length > 0 && (
            <Text style={styles.detail} numberOfLines={1}>
              {detailParts.join('  ·  ')}
            </Text>
          )}

          <View style={styles.controlsRow}>
            <ControlPill
              label="Frame"
              value={frameLabel}
              focusable={isFull}
              preferredFocus={isFull}
              onPress={onCycleFrame}
              onFocus={onInteraction}
            />
            <ControlPill
              label="Collection"
              value={collectionLabel}
              focusable={isFull}
              onPress={onCycleCollection}
              onFocus={onInteraction}
            />
            <ControlPill
              label={isFavorite ? '★ Favorited' : '☆ Favorite'}
              active={isFavorite}
              focusable={isFull}
              onPress={onToggleFavorite}
              onFocus={onInteraction}
            />
            <ControlPill
              label={isHeld ? '▸ Resume' : '❚❚ Hold'}
              active={isHeld}
              focusable={isFull}
              onPress={onToggleHold}
              onFocus={onInteraction}
            />
            <ControlPill
              label="Hide"
              focusable={isFull}
              onPress={onHideArtwork}
              onFocus={onInteraction}
            />
          </View>

          <View style={styles.footerRow}>
            <Text style={styles.source}>Cleveland Museum of Art · CC0</Text>
            <Text style={styles.hints}>◀ ▶ Choose Option   ·   Select Apply   ·   ▲ ▼ or Back Close</Text>
          </View>
        </View>
      )}
    </Animated.View>
  );
}

type ToastProps = {
  message: string | null;
};

/** Brief understated status pill for remote gestures (frame mode, collection, hold, favorite, hide). */
export function StatusPill({ message }: ToastProps) {
  const opacity = useRef(new Animated.Value(0)).current;
  const lastMessage = useRef<string>('');
  if (message) lastMessage.current = message;

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: message ? 1 : 0,
      duration: message ? 200 : 450,
      useNativeDriver: true,
    }).start();
  }, [message, opacity]);

  if (!lastMessage.current) return null;

  return (
    <Animated.View pointerEvents="none" style={[styles.toastWrap, { opacity }]}>
      <View style={styles.toastPill}>
        <Text style={styles.toastText}>{lastMessage.current}</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  placardWrap: {
    position: 'absolute',
    left: 96,
    right: 96,
    bottom: 56,
    alignItems: 'center',
    zIndex: 10,
  },
  captionCard: {
    width: '100%',
    maxWidth: 1040,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 24,
    backgroundColor: 'rgba(12, 12, 14, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 12,
    paddingHorizontal: 28,
    paddingVertical: 16,
    boxShadow: '0px 14px 34px rgba(0, 0, 0, 0.55)',
  },
  captionTextCol: {
    flex: 1,
    minWidth: 0,
  },
  captionTitle: {
    color: '#f3efe7',
    fontSize: 24,
    fontWeight: '600',
    lineHeight: 30,
  },
  captionMeta: {
    color: '#c4bdb0',
    fontSize: 18,
    marginTop: 2,
  },
  captionRightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  captionHint: {
    color: '#9b9488',
    fontSize: 15,
    letterSpacing: 0.3,
  },
  placardCard: {
    width: '100%',
    maxWidth: 1200,
    backgroundColor: 'rgba(14, 14, 16, 0.90)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 16,
    paddingHorizontal: 36,
    paddingVertical: 26,
    boxShadow: '0px 20px 48px rgba(0, 0, 0, 0.72)',
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 8,
  },
  eyebrow: {
    color: '#a39c90',
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 1.8,
  },
  badge: {
    color: '#d8c59e',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 1.2,
  },
  title: {
    color: '#f3efe7',
    fontSize: 32,
    fontWeight: '600',
    lineHeight: 40,
    marginBottom: 6,
  },
  meta: {
    color: '#ccc5b8',
    fontSize: 22,
    fontWeight: '400',
  },
  detail: {
    color: '#918a7e',
    fontSize: 17,
    marginTop: 2,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 20,
  },
  controlPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  controlPillActive: {
    borderColor: 'rgba(216, 197, 158, 0.45)',
    backgroundColor: 'rgba(216, 197, 158, 0.14)',
  },
  controlPillFocused: {
    backgroundColor: '#f3efe7',
    borderColor: '#ffffff',
  },
  controlLabel: {
    color: '#b8b1a4',
    fontSize: 17,
    fontWeight: '500',
  },
  controlLabelFocused: {
    color: '#3a3630',
  },
  controlValue: {
    color: '#f3efe7',
    fontSize: 17,
    fontWeight: '600',
  },
  controlValueFocused: {
    color: '#141312',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.10)',
  },
  source: {
    color: '#807a70',
    fontSize: 15,
  },
  hints: {
    color: '#9e978b',
    fontSize: 15,
  },
  toastWrap: {
    position: 'absolute',
    top: 56,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 11,
  },
  toastPill: {
    backgroundColor: 'rgba(16, 16, 18, 0.86)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    borderRadius: 999,
    paddingHorizontal: 26,
    paddingVertical: 12,
    boxShadow: '0px 10px 28px rgba(0, 0, 0, 0.55)',
  },
  toastText: {
    color: '#ebe6dc',
    fontSize: 19,
    fontWeight: '500',
    letterSpacing: 0.4,
  },
});
