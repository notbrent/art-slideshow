import { useEffect, useRef } from 'react';
import { Animated } from 'react-native';

/** Official Apple TV (tvOS HIG) overscan safe margins in Apple TV points (1920×1080 coordinate space). */
export const TV_SAFE_HORIZONTAL = 90;
export const TV_SAFE_VERTICAL = 60;

/**
 * Native Apple TV spring elevation hook for focusable buttons, cards, and pills.
 * Drives `transform: [{ scale }]` on the native UI thread with crisp tvOS tactile feel.
 */
export function useTvFocusSpring(focused: boolean, focusedScale = 1.05): Animated.Value {
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.spring(scale, {
      toValue: focused ? focusedScale : 1,
      tension: 260,
      friction: 22,
      useNativeDriver: true,
    }).start();
  }, [focused, focusedScale, scale]);

  return scale;
}
