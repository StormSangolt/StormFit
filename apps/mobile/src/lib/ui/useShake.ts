import { useCallback } from 'react';
import { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

const SHAKE_PX = 6;
const STEP_MS = 50;

/**
 * Sideways shake for invalid input (#171): call `shake()` and the bound
 * element moves ±6 px for about 300 ms and settles back at 0.
 */
export function useShake() {
  const offset = useSharedValue(0);
  const style = useAnimatedStyle(() => {
    'worklet';
    return { transform: [{ translateX: offset.get() }] };
  });
  const shake = useCallback(() => {
    offset.set(
      withSequence(
        withTiming(SHAKE_PX, { duration: STEP_MS }),
        withTiming(-SHAKE_PX, { duration: STEP_MS }),
        withTiming(SHAKE_PX, { duration: STEP_MS }),
        withTiming(-SHAKE_PX, { duration: STEP_MS }),
        withTiming(SHAKE_PX, { duration: STEP_MS }),
        withTiming(0, { duration: STEP_MS }),
      ),
    );
  }, [offset]);
  return { style, shake };
}
