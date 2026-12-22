/** A view that shakes sideways each time `shakeKey` changes: invalid input or a failed save (#39). */
import { type ReactNode, useEffect, useRef } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { useShake } from './useShake';

export function ShakeView({ shakeKey, style, children }: { shakeKey: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const { style: shakeStyle, shake } = useShake();
  // Starts at 0, not `shakeKey`: an error message that appears together with its first failure also shakes.
  const previousKey = useRef(0);
  useEffect(() => {
    if (previousKey.current === shakeKey) return;
    previousKey.current = shakeKey;
    shake();
  }, [shakeKey, shake]);
  return <Animated.View style={[style, shakeStyle]}>{children}</Animated.View>;
}
