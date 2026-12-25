/** The swipe of a month calendar, shared by the profile calendar and the period calendar (#214): track position, spring settling and which month a swipe lands on. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type LayoutChangeEvent, useWindowDimensions } from 'react-native';
import { type PanGestureConfig, usePanGesture } from 'react-native-gesture-handler';
import { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { SPRING } from './motion';

const RUBBER_BAND_FACTOR = 0.2;
const RUBBER_BAND_MAX_PX = 36;
const SWIPE_DISTANCE_THRESHOLD = 40;
const SWIPE_VELOCITY_THRESHOLD = 450;
const SWIPE_DISTANCE_RATIO = 0.25;
const MIN_WIDTH_SWIPE_DISTANCE = 60;

/**
 * Resolves a horizontal swipe gesture in the month calendar into a month step:
 * -1 = previous month (swipe right), +1 = next month (swipe left), 0 = stay.
 * When `width` is provided, requires 25% of the viewport width (at least 60px) or a quick flick.
 */
export function resolveMonthSwipeDelta(translationX: number, velocityX: number, width = 0): -1 | 0 | 1 {
  'worklet';
  const threshold = width > 0 ? Math.max(MIN_WIDTH_SWIPE_DISTANCE, width * SWIPE_DISTANCE_RATIO) : SWIPE_DISTANCE_THRESHOLD;
  if (translationX <= -threshold || velocityX <= -SWIPE_VELOCITY_THRESHOLD) return 1;
  if (translationX >= threshold || velocityX >= SWIPE_VELOCITY_THRESHOLD) return -1;
  return 0;
}

interface MonthPagerOptions {
  /** The open month, as year * 12 + month. */
  monthIndex: number;
  /** Months before this cannot be opened; no limit when left out. */
  firstMonthIndex?: number;
  /** Months after this cannot be opened. */
  lastMonthIndex: number;
  /** Space between the window's edge and the calendar on each side, for a good first guess at the width. */
  sideSpace: number;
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
export function useMonthPager({
  monthIndex,
  firstMonthIndex = -Infinity,
  lastMonthIndex,
  sideSpace,
  onPreview,
  onCommit,
}: MonthPagerOptions) {
  const [anchorIndex] = useState(monthIndex);
  const openRel = monthIndex - anchorIndex;
  const minRel = firstMonthIndex - anchorIndex;
  const maxRel = lastMonthIndex - anchorIndex;
  const { width: windowWidth } = useWindowDimensions();
  const [pagerWidth, setPagerWidth] = useState(() =>
    Math.max(0, Math.round(windowWidth - sideSpace * 2)),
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
  const minRelSV = useSharedValue(minRel);
  const maxRelSV = useSharedValue(maxRel);
  const widthSV = useSharedValue(pagerWidth);
  const previewSV = useSharedValue<-1 | 0 | 1>(0);

  // The month a swipe last committed: the track is already on its way there (or past it).
  const swipedRelRef = useRef<number | null>(null);

  // Arrow buttons and zoom jumps move the open month; follow it unless a swipe already did.
  useLayoutEffect(() => {
    minRelSV.set(minRel);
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
  }, [openRel, minRel, maxRel, minRelSV, maxRelSV, openRelSV, trackX, widthSV]);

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
        const curMinRel = minRelSV.get();
        const curMaxRel = maxRelSV.get();
        const anchorX = -curRel * w;
        const baseX = draggingSV.get() ? dragStartX.get() : anchorX;
        const rawX = baseX + e.translationX;
        const pastBoundX = -curMinRel * w;
        const futureBoundX = -curMaxRel * w;
        let nextX: number;
        if (rawX < futureBoundX) {
          nextX = futureBoundX + Math.max(-RUBBER_BAND_MAX_PX, (rawX - futureBoundX) * RUBBER_BAND_FACTOR);
        } else if (rawX > pastBoundX) {
          nextX = pastBoundX + Math.min(RUBBER_BAND_MAX_PX, (rawX - pastBoundX) * RUBBER_BAND_FACTOR);
        } else {
          const minX = Math.max(futureBoundX, -(curRel + 1) * w);
          const maxX = Math.min(pastBoundX, -(curRel - 1) * w);
          nextX = Math.min(maxX, Math.max(minX, rawX));
        }
        trackX.set(nextX);

        const diffX = nextX - anchorX;
        const nextPreview: -1 | 0 | 1 =
          diffX >= w * 0.5 && curRel > curMinRel ? -1 : diffX <= -w * 0.5 && curRel < curMaxRel ? 1 : 0;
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
        const curMinRel = minRelSV.get();
        const curMaxRel = maxRelSV.get();
        const delta = e.canceled ? 0 : resolveMonthSwipeDelta(e.translationX, e.velocityX, w);
        const targetRel = Math.max(curMinRel, Math.min(curMaxRel, curRel + delta));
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
    [commitSwipe, dragStartX, draggingSV, minRelSV, maxRelSV, onPreview, openRelSV, previewSV, trackX, widthSV],
  );

  const monthSwipeGesture = usePanGesture(monthPanConfig);

  return { anchorIndex, pagerWidth, neighborsReady, monthSwipeGesture, monthTrackStyle, handlePagerLayout };
}

export type MonthPager = ReturnType<typeof useMonthPager>;
