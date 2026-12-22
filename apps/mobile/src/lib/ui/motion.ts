/** Shared layout animations for lists that grow and shrink. Reanimated turns them off with «reduce motion». */
import { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

export const LIST_ANIMATION_MS = 200;
export const LIST_LAYOUT = LinearTransition.duration(LIST_ANIMATION_MS);
export const LIST_ENTERING = FadeIn.duration(LIST_ANIMATION_MS);
export const LIST_EXITING = FadeOut.duration(LIST_ANIMATION_MS);
