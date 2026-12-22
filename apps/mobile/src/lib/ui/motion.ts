/** Shared layout animations for lists that grow and shrink. Reanimated turns them off with «reduce motion». */
import { FadeIn, FadeOut, LinearTransition, SlideInDown, SlideOutDown } from 'react-native-reanimated';

export const LIST_ANIMATION_MS = 200;
export const LIST_LAYOUT = LinearTransition.duration(LIST_ANIMATION_MS);
export const LIST_ENTERING = FadeIn.duration(LIST_ANIMATION_MS);
export const LIST_EXITING = FadeOut.duration(LIST_ANIMATION_MS);

/** For panels that come up from the bottom edge, such as the number keypad. */
export const PANEL_ENTERING = SlideInDown.duration(LIST_ANIMATION_MS);
export const PANEL_EXITING = SlideOutDown.duration(LIST_ANIMATION_MS);
