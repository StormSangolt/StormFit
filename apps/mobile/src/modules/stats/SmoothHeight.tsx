/** Grows and shrinks with its content instead of jumping, for a sheet that swaps what it shows (#214). */
import type { ReactNode } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { NORMAL_MS } from '@/lib/ui';

export function SmoothHeight({ children }: { children: ReactNode }) {
  /** Null until measured: the first content takes its own height at once. */
  const height = useSharedValue<number | null>(null);

  const follow = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.height;
    height.set(height.get() === null ? next : withTiming(next, { duration: NORMAL_MS }));
  };
  const style = useAnimatedStyle(() => {
    'worklet';
    const current = height.get();
    return current === null ? {} : { height: current };
  });

  return (
    <Animated.View style={[styles.clip, style]}>
      <View onLayout={follow}>{children}</View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({ clip: { overflow: 'hidden' } });
