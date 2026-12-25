/** Vertical drag with a rubber band past the edge and a spring that keeps the thumb's speed on release (#39). */
import { usePanGesture } from 'react-native-gesture-handler';
import { type SharedValue, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { SPRING } from './motion';

/** A flick this fast (dp/s) releases even when the drag is short. */
export const FLING_VELOCITY = 800;

/** How far the element moves when pulled `distance` past its edge: less and less, never more than `limit`. */
export function rubberBand(distance: number, limit: number): number {
  'worklet';
  const pull = Math.abs(distance);
  return Math.sign(distance) * limit * (1 - 1 / ((pull * 0.55) / limit + 1));
}

/** Whether a drag let go at `travel` with `velocity` (both positive towards the action) should act. */
export function releases(travel: number, velocity: number, threshold: number): boolean {
  'worklet';
  if (travel <= 0 || velocity < -FLING_VELOCITY) return false;
  return travel >= threshold || velocity >= FLING_VELOCITY;
}

interface Options {
  /** 1 acts on a drag down, -1 on a drag up. */
  direction: 1 | -1;
  threshold: number;
  /** Follow the thumb 1:1 towards the action (sheets). Otherwise it is rubber band both ways (bubble). */
  follow: boolean;
  onRelease: () => void;
  /** Moves the element down on top of the drag, as a share of its own height. */
  away?: SharedValue<number>;
}

export function useDragRelease({ direction, threshold, follow, onRelease, away }: Options) {
  const offset = useSharedValue(0);
  const gesture = usePanGesture({
    // Taps and sideways movement are left alone.
    activeOffsetY: [-8, 8],
    onUpdate: (e) => {
      'worklet';
      const towards = e.translationY * direction;
      offset.set(follow && towards > 0 ? e.translationY : rubberBand(e.translationY, 48));
    },
    onDeactivate: (e) => {
      'worklet';
      const act = !e.canceled && releases(e.translationY * direction, e.velocityY * direction, threshold);
      // Always springs home: if the action leaves the element on screen, it must not stay displaced.
      offset.set(withSpring(0, { ...SPRING, velocity: e.velocityY }));
      if (act) scheduleOnRN(onRelease);
    },
  });
  const style = useAnimatedStyle(() => {
    'worklet';
    const drag = { translateY: offset.get() };
    return { transform: away ? [drag, { translateY: `${away.get() * 100}%` as const }] : [drag] };
  });
  return { gesture, style };
}
