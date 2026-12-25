/** Makes room for the number keypad by growing from the bottom, so the list and the keys move together. */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { NORMAL_MS } from '@/lib/ui';

interface Props {
  children: ReactNode;
  /** Called once the panel measures its height, so the list above can scroll the focused field into view. */
  onHeightChange?: (height: number) => void;
}

export function KeypadPanel({ children, onHeightChange }: Props) {
  const height = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ height: height.get() }));
  return (
    <Animated.View style={[styles.clip, style]}>
      {/* Out of the flow, so it has its full height while the panel is still growing. */}
      <View
        style={styles.content}
        // Taps between the keys must not reach the wrapper that dismisses the keyboard.
        onStartShouldSetResponder={() => true}
        onLayout={(e) => {
          const next = e.nativeEvent.layout.height;
          height.set(withTiming(next, { duration: NORMAL_MS }));
          if (next > 0) onHeightChange?.(next);
        }}
      >
        {children}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  content: { position: 'absolute', top: 0, left: 0, right: 0 },
});
