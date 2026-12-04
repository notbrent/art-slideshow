import { BlurView } from 'expo-blur';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TVFocusGuideView, View } from 'react-native';

import type { TvDisplayModeInfo } from '../modules/tv-display-mode';

type HdrWarningModalProps = {
  visible: boolean;
  displayMode: TvDisplayModeInfo | null;
  checking: boolean;
  statusNote?: string | null;
  onRecheck: () => void;
  onConfirmDisable: () => void;
};

type TvAlertButtonProps = {
  label: string;
  destructive?: boolean;
  preferredFocus?: boolean;
  focusable: boolean;
  onPress: () => void;
};

function TvAlertButton({
  label,
  destructive,
  preferredFocus,
  focusable,
  onPress,
}: TvAlertButtonProps) {
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focusable) setFocused(false);
  }, [focusable]);

  return (
    <Pressable
      focusable={focusable}
      hasTVPreferredFocus={preferredFocus}
      tvParallaxProperties={{ enabled: false }}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPress={onPress}
      style={[styles.btn, focused && styles.btnFocused]}
    >
      <Text
        style={[
          styles.btnLabel,
          destructive && styles.btnLabelDestructive,
          focused && (destructive ? styles.btnLabelDestructiveFocused : styles.btnLabelFocused),
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Native Apple TV-styled persistent OLED HDR alert.
 *
 * Uses full-screen native dark material blur, SF Symbol, SF Pro typography, and
 * classic stacked tvOS buttons. Step 1 ignores Menu/Back so the alert persists until
 * Apple TV outputs SDR or the user explicitly confirms disabling it in Step 2.
 */
export function HdrWarningModal({
  visible,
  displayMode,
  checking,
  statusNote,
  onRecheck,
  onConfirmDisable,
}: HdrWarningModalProps) {
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!visible) {
      setConfirming(false);
    }
  }, [visible]);

  const headroom = displayMode?.currentEDRHeadroom ?? 1.0;
  const headroomText = `${headroom.toFixed(1)}×`;
  const matchText =
    displayMode?.isMatchContentEnabled === false
      ? 'Match Content is Off'
      : displayMode?.isMatchContentEnabled === true
        ? 'Match Content is On'
        : 'HDR Display Mode';

  return (
    <Modal
      transparent
      animationType="fade"
      visible={visible}
      onRequestClose={() => {
        // Step 1 is strictly persistent (cannot be dismissed with Back/Menu).
        // Step 2 allows backing out to Step 1 safely.
        if (confirming) {
          setConfirming(false);
        }
      }}
    >
      <View style={styles.root}>
        <BlurView tint="systemChromeMaterialDark" intensity={95} style={StyleSheet.absoluteFill} />
        <View pointerEvents="none" style={styles.scrim} />

        {!confirming ? (
          <View key="hdr-step-1" style={styles.center}>
            <View style={styles.iconWrap}>
              <SymbolView
                name="exclamationmark.triangle.fill"
                size={76}
                type="palette"
                colors={['#1C1C1E', '#FFD60A']}
                resizeMode="scaleAspectFit"
              />
            </View>

            <Text style={styles.title}>HDR Output Detected</Text>

            <Text style={styles.body}>
              Apple TV is displaying this gallery in HDR, which increases OLED image retention risk.
              In Apple TV Settings, open{' '}
              <Text style={styles.bodyBold}>Video and Audio → Match Content</Text> and turn on{' '}
              <Text style={styles.bodyBold}>Match Dynamic Range</Text>, or set{' '}
              <Text style={styles.bodyBold}>Format</Text> to{' '}
              <Text style={styles.bodyBold}>4K SDR</Text>.
            </Text>

            <TVFocusGuideView autoFocus style={styles.btnStack}>
              <TvAlertButton
                label={checking ? 'Checking Display…' : 'Check Again'}
                focusable={visible && !confirming}
                preferredFocus={visible && !confirming}
                onPress={onRecheck}
              />
              <TvAlertButton
                label="Disable Warning…"
                focusable={visible && !confirming}
                onPress={() => setConfirming(true)}
              />
            </TVFocusGuideView>

            <Text style={styles.caption}>
              {statusNote ?? `${matchText} · HDR Headroom ${headroomText}`}
            </Text>
          </View>
        ) : (
          <View key="hdr-step-2" style={styles.center}>
            <Text style={styles.title}>Disable HDR Warning?</Text>

            <Text style={styles.body}>
              Paintings will continue displaying in HDR while Match Dynamic Range is off, increasing
              the risk of temporary image retention on OLED TVs.
            </Text>

            <TVFocusGuideView autoFocus style={styles.btnStack}>
              <TvAlertButton
                label="Keep Warning On"
                focusable={visible && confirming}
                preferredFocus={visible && confirming}
                onPress={() => setConfirming(false)}
              />
              <TvAlertButton
                label="Disable Warning"
                destructive
                focusable={visible && confirming}
                onPress={onConfirmDisable}
              />
            </TVFocusGuideView>

            <Text style={styles.caption}>Press Back to return</Text>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(10, 10, 14, 0.38)',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 260,
  },
  iconWrap: {
    marginBottom: 32,
  },
  title: {
    color: 'rgba(255, 255, 255, 0.96)',
    fontSize: 56,
    fontWeight: '700',
    letterSpacing: -0.6,
    textAlign: 'center',
    marginBottom: 24,
  },
  body: {
    maxWidth: 1120,
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 32,
    fontWeight: '400',
    lineHeight: 46,
    textAlign: 'center',
    marginBottom: 60,
  },
  bodyBold: {
    color: 'rgba(255, 255, 255, 0.94)',
    fontWeight: '600',
  },
  btnStack: {
    width: 640,
    gap: 22,
  },
  btn: {
    width: '100%',
    height: 88,
    borderRadius: 24,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  btnFocused: {
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    transform: [{ scale: 1.05 }],
    boxShadow: '0px 24px 56px rgba(0, 0, 0, 0.52)',
  },
  btnLabel: {
    color: 'rgba(255, 255, 255, 0.92)',
    fontSize: 31,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  btnLabelFocused: {
    color: '#111113',
  },
  btnLabelDestructive: {
    color: '#FF453A',
  },
  btnLabelDestructiveFocused: {
    color: '#D70015',
  },
  caption: {
    marginTop: 48,
    color: 'rgba(255, 255, 255, 0.44)',
    fontSize: 24,
    fontWeight: '400',
    textAlign: 'center',
  },
});
