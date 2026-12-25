/** Runs an effect while the screen is in focus. Use it instead of expo-router's `useFocusEffect`. */
import { useIsFocused } from 'expo-router';
import { type EffectCallback, useEffect } from 'react';

/**
 * `useFocusEffect` waits for a focus event. When the guard in the root layout swaps the sign-in screens for the
 * tabs, Home mounts before it is in focus and that event never comes, so the feed stayed on its spinner (#301).
 * The focus value itself is always right. `effect` must keep its identity between renders (`useCallback`).
 */
export function useScreenFocus(effect: EffectCallback): void {
  const focused = useIsFocused();
  useEffect(() => (focused ? effect() : undefined), [focused, effect]);
}
