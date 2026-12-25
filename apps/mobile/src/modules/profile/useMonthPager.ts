/** The month pager's swipe: track position, spring settling and which month a swipe lands on. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type LayoutChangeEvent, useWindowDimensions } from 'react-native';
import { type PanGestureConfig, usePanGesture } from 'react-native-gesture-handler';
import { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { spacing } from '@/lib/theme';
import { SPRING } from '@/lib/ui';

import { resolveMonthSwipeDelta } from './calendar';

const RUBBER_BAND_FACTOR = 0.2;
const RUBBER_BAND_MAX_PX = 36;

interface MonthPagerOptions {
  /** The open month, as year * 12 + month. */
  monthIndex: number;
  /** The current month; later months cannot be opened. */
  todayMonthIndex: number;
  /** The month the finger is over, relative to the open one. Must be stable. */
  onPreview: (delta: -1 | 0 | 1) => void;
  /** A swipe settled on another month. Must be stable. */
  onCommit: (monthIndex: number) => void;
}

/**
 * The three months around the open one sit side by side at fixed positions
 * (left = relative month index × width). Pan tracking and spring settling run directly on
 * the UI thread in pixel coordinates so swiping follows the finger 1:1 with zero title lag.
 */
export function useMonthPager({ monthIndex, todayMonthIndex, onPreview, onCommit }: MonthPagerOptions) {
  const [anchorIndex] = useState(monthIndex);
  const openRel = monthIndex - anchorIndex;
  const maxRel = todayMonthIndex - anchorIndex;
  const { width: windowWidth } = useWindowDimensions();
  const [pagerWidth, setPagerWidth] = useState(() =>
    Math.max(0, Math.round(windowWidth - (spacing.screen + spacing.card + 1) * 2)),
  );
  // Mount only the visible month on frame 1 (~67% fewer native views and SVGs before the
  // push animation starts), then mount the off-screen prev/next pages one frame later.
  const [neighborsReady, setNeighborsReady] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setNeighborsReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const trackX = useSharedValue(-openRel * pagerWidth);
  const dragStartX = useSharedValue(0);
  const draggingSV = useSharedValue(false);
  const openRelSV = useSharedValue(openRel);
  const maxRelSV = useSharedValue(maxRel);
  const widthSV = useSharedValue(pagerWidth);
  const previewSV = useSharedValue<-1 | 0 | 1>(0);

  // The month a swipe last committed: the track is already on its way there (or past it).
  const swipedRelRef = useRef<number | null>(null);

  // Arrow buttons and zoom jumps move the open month; follow it unless a swipe already did.
  useLayoutEffect(() => {
    maxRelSV.set(maxRel);
    // A new swipe may have moved the track on before this commit rendered; do not pull it back.
    if (swipedRelRef.current === openRel) return;
    swipedRelRef.current = null;
    const prevRel = openRelSV.get();
    if (prevRel === openRel) return;
    const distance = Math.abs(openRel - prevRel);
    openRelSV.set(openRel);
    const w = widthSV.get();
    if (w > 0) {
      trackX.set(distance === 1 ? withSpring(-openRel * w, SPRING) : -openRel * w);
    }
  }, [openRel, maxRel, maxRelSV, openRelSV, trackX, widthSV]);

  // Reads the latest target instead of taking it as an argument: a newer swipe or arrow press
  // may have moved on while this call was waiting for the JS thread.
  const commitSwipe = useCallback(() => {
    const rel = openRelSV.get();
    swipedRelRef.current = rel;
    onCommit(anchorIndex + rel);
  }, [anchorIndex, onCommit, openRelSV]);

  const handlePagerLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > 0 && w !== pagerWidth) {
      widthSV.set(w);
      trackX.set(-openRelSV.get() * w);
      setPagerWidth(w);
    }
    if (w > 0 && !neighborsReady) setNeighborsReady(true);
  };

  const monthTrackStyle = useAnimatedStyle(() => {
    'worklet';
    return { transform: [{ translateX: trackX.get() }] };
  });

  const monthPanConfig = useMemo<PanGestureConfig>(
    () => ({
      activeOffsetX: [-12, 12],
      failOffsetY: [-15, 15],
      onActivate: () => {
        'worklet';
        // Grab the track where it is, also in the middle of a spring.
        cancelAnimation(trackX);
        draggingSV.set(true);
        dragStartX.set(trackX.get());
      },
      onUpdate: (e) => {
        'worklet';
        const w = widthSV.get() > 0 ? widthSV.get() : 300;
        const curRel = openRelSV.get();
        const curMaxRel = maxRelSV.get();
        const anchorX = -curRel * w;
        const baseX = draggingSV.get() ? dragStartX.get() : anchorX;
        const rawX = baseX + e.translationX;
        const futureBoundX = -curMaxRel * w;
        let nextX: number;
        if (rawX < futureBoundX) {
          nextX = futureBoundX + Math.max(-RUBBER_BAND_MAX_PX, (rawX - futureBoundX) * RUBBER_BAND_FACTOR);
        } else {
          const minX = Math.max(futureBoundX, -(curRel + 1) * w);
          const maxX = -(curRel - 1) * w;
          nextX = Math.min(maxX, Math.max(minX, rawX));
        }
        trackX.set(nextX);

        const diffX = nextX - anchorX;
        const nextPreview: -1 | 0 | 1 =
          diffX >= w * 0.5 ? -1 : diffX <= -w * 0.5 && curRel < curMaxRel ? 1 : 0;
        if (nextPreview !== previewSV.get()) {
          previewSV.set(nextPreview);
          scheduleOnRN(onPreview, nextPreview);
        }
      },
      onDeactivate: (e) => {
        'worklet';
        draggingSV.set(false);
        const w = widthSV.get() > 0 ? widthSV.get() : 300;
        const curRel = openRelSV.get();
        const curMaxRel = maxRelSV.get();
        const delta = e.canceled ? 0 : resolveMonthSwipeDelta(e.translationX, e.velocityX, w);
        const canStep = delta !== 0 && !(delta > 0 && curRel >= curMaxRel);
        const targetRel = canStep ? Math.min(curMaxRel, curRel + delta) : curRel;
        const targetX = -targetRel * w;

        openRelSV.set(targetRel);
        previewSV.set(0);
        trackX.set(
          withSpring(targetX, {
            ...SPRING,
            velocity: e.velocityX,
          }),
        );
        // A swipe that stays on the month keeps the selected day.
        if (targetRel === curRel) scheduleOnRN(onPreview, 0);
        else scheduleOnRN(commitSwipe);
      },
    }),
    [commitSwipe, dragStartX, draggingSV, maxRelSV, onPreview, openRelSV, previewSV, trackX, widthSV],
  );

  const monthSwipeGesture = usePanGesture(monthPanConfig);

  return { anchorIndex, pagerWidth, neighborsReady, monthSwipeGesture, monthTrackStyle, handlePagerLayout };
}

export type MonthPager = ReturnType<typeof useMonthPager>;
