/** Bottom sheet body with a grab handle: drag it down to close, pull up and it gives like a rubber band (#39). */
import type { ReactNode } from 'react';
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { type SharedValue } from 'react-native-reanimated';

import { useTheme } from '@/lib/theme';

import { useDragRelease } from './useDragRelease';

const CLOSE_DISTANCE = 80;

interface Props {
  onDismiss: () => void;
  /** How far the panel is out of view, from 0 to 1 of its height; `Sheet` animates it. */
  away?: SharedValue<number>;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children: ReactNode;
}

/**
 * Only the handle drags, so scrolling inside the sheet is untouched. Inside a `Modal` it needs its own
 * `GestureHandlerRootView` around it (Android).
 */
export function DragSheet({ onDismiss, away, style, testID, children }: Props) {
  const { colors } = useTheme();
  const drag = useDragRelease({ direction: 1, threshold: CLOSE_DISTANCE, follow: true, onRelease: onDismiss, away });
  return (
    <Animated.View testID={testID} style={[style, drag.style]}>
      <GestureDetector gesture={drag.gesture}>
        <View testID="sheet-handle" style={styles.handle}>
          <View style={[styles.grabber, { backgroundColor: colors.border }]} />
        </View>
      </GestureDetector>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  handle: { alignSelf: 'stretch', alignItems: 'center', paddingVertical: 8 },
  grabber: { width: 36, height: 4, borderRadius: 2 },
});
