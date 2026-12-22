/** Makes room for the number keypad by growing from the bottom, so the list and the keys move together. */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { LIST_ANIMATION_MS } from '@/lib/ui';

export function KeypadPanel({ children }: { children: ReactNode }) {
  const height = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ height: height.get() }));
  return (
    <Animated.View style={[styles.clip, style]}>
      {/* Out of the flow, so it has its full height while the panel is still growing. */}
      <View
        style={styles.content}
        // Taps between the keys must not reach the wrapper that dismisses the keyboard.
        onStartShouldSetResponder={() => true}
        onLayout={(e) => height.set(withTiming(e.nativeEvent.layout.height, { duration: LIST_ANIMATION_MS }))}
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
