import { BlurView } from 'expo-blur';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, TVFocusGuideView, View } from 'react-native';

import type { TvDisplayModeInfo } from '../modules/tv-display-mode';
import { useTvFocusSpring } from './tvFocus';

/** Auto-blank to pure black + release keep-awake if nobody interacts with the HDR warning for 75s. */
export const HDR_WARNING_IDLE_TIMEOUT_MS = 75 * 1000;

type HdrWarningModalProps = {
  visible: boolean;
  displayMode: TvDisplayModeInfo | null;
  checking: boolean;
  statusNote?: string | null;
  /** Controlled Step 2 confirmation state (allows parent BackHandler to step Step 2 -> Step 1 safely). */
  confirming: boolean;
  onSetConfirming: (next: boolean) => void;
  onRecheck: () => void;
  onConfirmDisable: () => void;
  /** Fired if the warning sits unattended in HDR mode past `HDR_WARNING_IDLE_TIMEOUT_MS`. */
  onIdleTimeout: () => void;
};

type TvAlertButtonProps = {
  label: string;
  destructive?: boolean;
  preferredFocus?: boolean;
  focusable: boolean;
  onPress: () => void;
  onInteract: () => void;
};

function TvAlertButton({
  label,
  destructive,
  preferredFocus,
  focusable,
  onPress,
  onInteract,
}: TvAlertButtonProps) {
  const [focused, setFocused] = useState(false);
  const scale = useTvFocusSpring(focused, 1.045);

  useEffect(() => {
    if (!focusable) setFocused(false);
  }, [focusable]);

  return (
    <Animated.View style={{ width: '100%', transform: [{ scale }], zIndex: focused ? 3 : 1 }}>
      <Pressable
        focusable={focusable}
        hasTVPreferredFocus={preferredFocus}
        tvParallaxProperties={{ enabled: false }}
        onFocus={() => {
          setFocused(true);
          onInteract();
        }}
        onBlur={() => setFocused(false)}
        onPress={() => {
          onInteract();
          onPress();
        }}
        style={[
          styles.btn,
          focused && (destructive ? styles.btnDestructiveFocused : styles.btnFocused),
        ]}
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
    </Animated.View>
  );
}

/**
 * Native Apple TV-styled OLED-safe HDR alert rendered as an in-tree focus-trapped overlay
 * (avoiding `react-native-tvos` Fabric `<Modal>`'s native Back-button dismiss desync bug).
 *
 * Key OLED protections while active in HDR:
 * - Subdued focus highlight + continuous gentle drift (no blazing 0.96 solid-white pills).
 * - Automatically parks to pure black (releasing `keepAwake`) after 75s of inactivity.
 * - Step 1 genuinely ignores Back/Menu until SDR is restored or the user explicitly confirms in Step 2.
 */
export function HdrWarningModal({
  visible,
  displayMode,
  checking,
  statusNote,
  confirming,
  onSetConfirming,
  onRecheck,
  onConfirmDisable,
  onIdleTimeout,
}: HdrWarningModalProps) {
  const idleTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const onIdleTimeoutRef = useRef(onIdleTimeout);
  onIdleTimeoutRef.current = onIdleTimeout;

  const driftX = useRef(new Animated.Value(0)).current;
  const driftY = useRef(new Animated.Value(0)).current;

  const resetIdleTimer = useCallback(() => {
    clearTimeout(idleTimerRef.current);
    if (!visible) return;
    idleTimerRef.current = setTimeout(() => {
      onIdleTimeoutRef.current();
    }, HDR_WARNING_IDLE_TIMEOUT_MS);
  }, [visible]);

  useEffect(() => {
    if (!visible) {
      clearTimeout(idleTimerRef.current);
      return;
    }
    resetIdleTimer();
    return () => clearTimeout(idleTimerRef.current);
  }, [visible, resetIdleTimer]);

  useEffect(() => {
    if (!visible) {
      driftX.setValue(0);
      driftY.setValue(0);
      return;
    }
    const anim = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(driftX, { toValue: 18, duration: 16_000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(driftY, { toValue: -12, duration: 16_000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
        Animated.parallel([
          Animated.timing(driftX, { toValue: -18, duration: 16_000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(driftY, { toValue: 12, duration: 16_000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [visible, driftX, driftY]);

  if (!visible) return null;

  const headroom = displayMode?.currentEDRHeadroom ?? 1.0;
  const headroomText = `${headroom.toFixed(1)}×`;
  const matchText =
    displayMode?.isMatchContentEnabled === false
      ? 'Match Content is Off'
      : displayMode?.isMatchContentEnabled === true
        ? 'Match Content is On'
        : 'HDR Display Mode';

  return (
    <TVFocusGuideView
      autoFocus
      trapFocusUp
      trapFocusDown
      trapFocusLeft
      trapFocusRight
      style={styles.overlayLayer}
    >
      <View style={styles.root}>
        <BlurView tint="systemChromeMaterialDark" intensity={92} style={StyleSheet.absoluteFill} />
        <View pointerEvents="none" style={styles.scrim} />

        <Animated.View
          style={[
            styles.center,
            { transform: [{ translateX: driftX }, { translateY: driftY }] },
          ]}
        >
          {!confirming ? (
            <View key="hdr-step-1" style={styles.inner}>
              <View style={styles.iconWrap}>
                <SymbolView
                  name="exclamationmark.triangle.fill"
                  size={70}
                  type="palette"
                  colors={['#141416', '#C9A92C']}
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
                  onInteract={resetIdleTimer}
                />
                <TvAlertButton
                  label="Disable Warning…"
                  focusable={visible && !confirming}
                  onPress={() => onSetConfirming(true)}
                  onInteract={resetIdleTimer}
                />
              </TVFocusGuideView>

              <Text style={styles.caption}>
                {statusNote ?? `${matchText} · HDR Headroom ${headroomText} · Auto-blanks after 75s idle`}
              </Text>
            </View>
          ) : (
            <View key="hdr-step-2" style={styles.inner}>
              <Text style={styles.title}>Disable HDR Warning?</Text>

              <Text style={styles.body}>
                Paintings will display dimmed while HDR is active, and you can re-enable this alert
                anytime in Gallery → OLED Care.
              </Text>

              <TVFocusGuideView autoFocus style={styles.btnStack}>
                <TvAlertButton
                  label="Keep Warning On"
                  focusable={visible && confirming}
                  preferredFocus={visible && confirming}
                  onPress={() => onSetConfirming(false)}
                  onInteract={resetIdleTimer}
                />
                <TvAlertButton
                  label="Disable Warning"
                  destructive
                  focusable={visible && confirming}
                  onPress={onConfirmDisable}
                  onInteract={resetIdleTimer}
                />
              </TVFocusGuideView>

              <Text style={styles.caption}>Press Back to return</Text>
            </View>
          )}
        </Animated.View>
      </View>
    </TVFocusGuideView>
  );
}

const styles = StyleSheet.create({
  overlayLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 50,
  },
  root: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  scrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(6, 6, 10, 0.62)',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 260,
  },
  inner: {
    width: '100%',
    alignItems: 'center',
  },
  iconWrap: {
    marginBottom: 26,
    opacity: 0.88,
  },
  title: {
    color: 'rgba(232, 232, 236, 0.86)',
    fontSize: 52,
    fontWeight: '700',
    letterSpacing: -0.6,
    textAlign: 'center',
    marginBottom: 20,
  },
  body: {
    maxWidth: 1080,
    color: 'rgba(216, 218, 224, 0.68)',
    fontSize: 30,
    fontWeight: '400',
    lineHeight: 44,
    textAlign: 'center',
    marginBottom: 52,
  },
  bodyBold: {
    color: 'rgba(236, 238, 244, 0.86)',
    fontWeight: '600',
  },
  btnStack: {
    width: 580,
    gap: 18,
  },
  btn: {
    width: '100%',
    height: 82,
    borderRadius: 22,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  btnFocused: {
    backgroundColor: 'rgba(205, 210, 220, 0.30)',
    borderColor: 'rgba(232, 236, 245, 0.68)',
    boxShadow: '0px 18px 44px rgba(0, 0, 0, 0.56)',
  },
  btnDestructiveFocused: {
    backgroundColor: 'rgba(215, 58, 52, 0.30)',
    borderColor: 'rgba(255, 110, 102, 0.72)',
    boxShadow: '0px 18px 44px rgba(0, 0, 0, 0.56)',
  },
  btnLabel: {
    color: 'rgba(232, 234, 240, 0.80)',
    fontSize: 29,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  btnLabelFocused: {
    color: 'rgba(246, 248, 252, 0.94)',
  },
  btnLabelDestructive: {
    color: 'rgba(235, 92, 84, 0.88)',
  },
  btnLabelDestructiveFocused: {
    color: 'rgba(255, 152, 146, 0.96)',
  },
  caption: {
    marginTop: 42,
    color: 'rgba(216, 218, 224, 0.44)',
    fontSize: 22,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
});
