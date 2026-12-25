/** Fades old content out while new content fades in; with «reduce motion» the content is simply swapped (#214). */
import { useReducedMotion } from 'react-native-reanimated';

import { LIST_ENTERING, LIST_EXITING } from '@/lib/ui';

const CROSS_FADE = { entering: LIST_ENTERING, exiting: LIST_EXITING };
/** Without this the old content stays under the new for a moment, both fully visible. */
const SWAP = {};

/** Props for each `Animated.View` that takes the other's place. */
export function useCrossFade(): Partial<typeof CROSS_FADE> {
  return useReducedMotion() ? SWAP : CROSS_FADE;
}
