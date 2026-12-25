/** The app's animation values (#214): fast, normal and one spring. Reanimated turns them off with «reduce motion». */
import { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

/** Press feedback, and rows that make room while something is dragged. */
export const FAST_MS = 150;
/** Lists that grow and shrink, and content that changes. */
export const NORMAL_MS = 200;
/** Drag and swipe: settles without swinging past. Add the finger's `velocity` on release. */
export const SPRING = { damping: 34, stiffness: 300, mass: 1, overshootClamping: true } as const;

export const LIST_LAYOUT = LinearTransition.duration(NORMAL_MS);
export const LIST_ENTERING = FadeIn.duration(NORMAL_MS);
export const LIST_EXITING = FadeOut.duration(NORMAL_MS);

/** While something is held: rows, links and quiet buttons dim. Filled main buttons use `PressableScale` instead. */
export const PRESSED = { opacity: 0.7 } as const;
