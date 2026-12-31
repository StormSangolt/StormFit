/** Drag-to-reorder for exercises in the active workout (gesture, overlay and position math). */
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { type ComponentRef, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Platform, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { type ThemeColors, useTheme } from '@/lib/theme';
import { FAST_MS, NORMAL_MS } from '@/lib/ui';

import { dragScrollBounds, dragScrollSpeed, dropIndex, moveItem, planDrop, rowOffset } from './reorder';

const ROW_HEIGHT = 48;
const GAP = 8;
const STEP = ROW_HEIGHT + GAP;

/**
 * Top of the dragged overlay row (in overlay coordinates) so that its center
 * keeps the same vertical offset from the finger as when it was grabbed.
 * `fingerToCenter` is positive when the row's center is below the finger.
 */
export function anchorTop(fingerY: number, overlayTop: number, fingerToCenter: number): number {
  return fingerY - overlayTop + fingerToCenter - ROW_HEIGHT / 2;
}

/**
 * Vertical distance from the touch point inside the handle to the handle's center.
 * Falls back to 0 if layout has not reported a positive handle height yet.
 */
export function grabOffset(handleHeight: number, touchY: number): number {
  return handleHeight > 0 ? handleHeight / 2 - touchY : 0;
}

export interface DragItem {
  id: string;
  name: string;
}

/**
 * Hold an exercise's handle to drag it in place: the cards shrink to their
 * names (zoom out) while you drag, and grow back when you let go.
 */
export function useExerciseDrag(items: DragItem[], onMove: (id: string, toIndex: number) => void) {
  const [order, setOrder] = useState<DragItem[] | null>(null);
  const active = useSharedValue(-1);
  const target = useSharedValue(-1);
  const dragY = useSharedValue(0);
  const zoom = useSharedValue(0);
  // Where the held exercise sits in the overlay: right under the finger.
  const anchorY = useSharedValue(0);
  // The index the anchor belongs to. Kept after a drop, so rows stay put while the layer fades out.
  const anchorIndex = useSharedValue(0);
  const overlayTop = useSharedValue(0);
  const overlayHeight = useSharedValue(0);
  // How far the names have scrolled under the held one. Kept after a drop, like the anchor.
  const scrollY = useSharedValue(0);
  const overlayRef = useRef<ComponentRef<typeof View>>(null);

  const itemsRef = useRef(items);
  const onMoveRef = useRef(onMove);
  useLayoutEffect(() => {
    itemsRef.current = items;
    onMoveRef.current = onMove;
  });

  // After a drop the overlay re-renders in the new order: clear the drag before paint.
  // Only then; starting a drag also sets the order and must keep the held row.
  const dropped = useRef(false);
  useLayoutEffect(() => {
    if (!dropped.current) return;
    dropped.current = false;
    active.set(-1);
    target.set(-1);
    dragY.set(0);
  }, [order, active, target, dragY]);

  const clearOrderTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelClearOrder = useCallback(() => {
    if (clearOrderTimer.current !== null) {
      clearTimeout(clearOrderTimer.current);
      clearOrderTimer.current = null;
    }
  }, []);
  useEffect(() => cancelClearOrder, [cancelClearOrder]);

  const fingerDy = useRef(0);
  const scrollFrame = useRef<number | null>(null);
  const stopScroll = useCallback(() => {
    if (scrollFrame.current !== null) cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = null;
  }, []);
  useEffect(() => stopScroll, [stopScroll]);

  const updateTarget = useCallback(
    (index: number) => {
      const next = dropIndex(index, fingerDy.current + scrollY.get(), STEP, itemsRef.current.length);
      if (next !== target.get()) {
        target.set(next);
        void Haptics.selectionAsync();
      }
    },
    [scrollY, target],
  );

  /** Scrolls the names while the held row is near the top or bottom; stops by itself away from it or at the end. */
  const scrollNearEdge = useCallback(
    (index: number) => {
      if (scrollFrame.current !== null) return;
      let last: number | null = null;
      const tick = (time: number) => {
        scrollFrame.current = null;
        const height = overlayHeight.get();
        const dy = fingerDy.current;
        const speed = height > 0 ? dragScrollSpeed(anchorY.get() + dy + ROW_HEIGHT / 2, height, dy) : 0;
        if (speed === 0) return;
        const { min, max } = dragScrollBounds(anchorY.get(), index, itemsRef.current.length, STEP, height);
        const from = scrollY.get();
        // A late frame moves at most two frames' worth, so the list never jumps.
        const elapsed = last === null ? 0 : Math.min(32, time - last);
        if (speed > 0 ? from >= max : from <= min) return;
        const next = from + (speed * elapsed) / 1000;
        // Only the end it moves towards: the other may have changed with the height (keyboard closing).
        const to = speed > 0 ? Math.min(max, next) : Math.max(min, next);
        last = time;
        if (to !== from) {
          scrollY.set(to);
          updateTarget(index);
        }
        scrollFrame.current = requestAnimationFrame(tick);
      };
      scrollFrame.current = requestAnimationFrame(tick);
    },
    [anchorY, overlayHeight, scrollY, updateTarget],
  );

  const start = useCallback(
    (index: number, fingerY: number, fingerToCenter: number, handleView?: ComponentRef<typeof View> | null) => {
      cancelClearOrder();
      stopScroll();
      fingerDy.current = 0;
      scrollY.set(0);
      Keyboard.dismiss();
      anchorY.set(anchorTop(fingerY, overlayTop.get(), fingerToCenter));
      anchorIndex.set(index);
      setOrder(itemsRef.current);
      active.set(index);
      target.set(index);
      dragY.set(0);
      // Re-measure overlay and handle in the same window coordinate space at drag start
      // so modal transitions and Android edge-to-edge / RNGH coordinate origins never drift.
      overlayRef.current?.measureInWindow?.((_ox, oy, _ow, oh) => {
        overlayTop.set(oy);
        overlayHeight.set(oh);
        if (active.get() !== index) return;
        if (handleView?.measureInWindow) {
          handleView.measureInWindow((_hx, hy, _hw, hh) => {
            if (active.get() !== index) return;
            anchorY.set(hh > 0 ? anchorTop(hy + hh / 2, oy, 0) : anchorTop(fingerY, oy, fingerToCenter));
          });
        } else {
          anchorY.set(anchorTop(fingerY, oy, fingerToCenter));
        }
      });
      zoom.set(withTiming(1, { duration: NORMAL_MS }));
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    },
    [cancelClearOrder, stopScroll, scrollY, anchorY, overlayTop, overlayHeight, anchorIndex, active, target, dragY, zoom],
  );

  const update = useCallback(
    (index: number, dy: number) => {
      dragY.set(dy);
      fingerDy.current = dy;
      updateTarget(index);
      scrollNearEdge(index);
    },
    [dragY, updateTarget, scrollNearEdge],
  );

  const end = useCallback(
    (index: number, dy: number, canceled: boolean) => {
      stopScroll();
      const currentItems = itemsRef.current;
      const to = planDrop(index, dy + scrollY.get(), STEP, currentItems.length, canceled);
      const item = currentItems[index];
      if (item && to !== null) {
        dropped.current = true;
        setOrder(moveItem(currentItems, index, to));
        onMoveRef.current(item.id, to);
      } else {
        active.set(-1);
        target.set(-1);
        dragY.set(0);
      }
      zoom.set(withTiming(0, { duration: NORMAL_MS }));
      cancelClearOrder();
      clearOrderTimer.current = setTimeout(() => {
        clearOrderTimer.current = null;
        setOrder(null);
      }, NORMAL_MS);
    },
    [cancelClearOrder, stopScroll, scrollY, active, target, dragY, zoom],
  );

  return useMemo(
    () => ({
      dragging: order !== null,
      order,
      active,
      target,
      dragY,
      zoom,
      anchorY,
      anchorIndex,
      overlayTop,
      overlayHeight,
      scrollY,
      overlayRef,
      start,
      update,
      end,
    }),
    [order, active, target, dragY, zoom, anchorY, anchorIndex, overlayTop, overlayHeight, scrollY, start, update, end],
  );
}

export type ExerciseDrag = ReturnType<typeof useExerciseDrag>;

interface DragHandleProps {
  drag: ExerciseDrag;
  index: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** What you hold to drag an exercise: a grab handle, or the name and artwork in the active workout. */
export function DragHandle({ drag, index, children, style }: DragHandleProps) {
  const handleRef = useRef<ComponentRef<typeof View>>(null);
  const handleHeight = useRef(0);
  // Pan translation includes movement before the long press activates; drag from the activation point.
  const activatedAt = useRef(0);
  const pan = usePanGesture({
    runOnJS: true,
    activateAfterLongPress: 200,
    onActivate: (e) => {
      activatedAt.current = e.translationY;
      drag.start(index, e.absoluteY, grabOffset(handleHeight.current, e.y), handleRef.current);
    },
    onUpdate: (e) => drag.update(index, e.translationY - activatedAt.current),
    onDeactivate: (e) => drag.end(index, e.translationY - activatedAt.current, e.canceled),
  });
  return (
    <GestureDetector gesture={pan}>
      <View ref={handleRef} style={style} onLayout={(e) => (handleHeight.current = e.nativeEvent.layout.height)}>
        {children}
      </View>
    </GestureDetector>
  );
}

/** The full cards zoom out and dim behind the glass while dragging. */
export function useFullListStyle({ zoom }: ExerciseDrag) {
  // Worklets capture only the shared value: the whole drag object holds a view ref, which cannot be copied.
  return useAnimatedStyle(() => ({
    opacity: 1 - 0.5 * zoom.get(),
    transform: [{ scale: 1 - 0.08 * zoom.get() }],
  }));
}

/**
 * Glass layer over the list while dragging: the held exercise stays under the
 * finger as a name bubble, and the others line up around it. Touches pass through.
 */
export function DragOverlay({ drag }: { drag: ExerciseDrag }) {
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { overlayRef, overlayTop, overlayHeight, zoom } = drag;
  const fade = useAnimatedStyle(() => ({ opacity: zoom.get() }));
  const measure = () =>
    overlayRef.current?.measureInWindow((_x, y, _w, h) => {
      overlayTop.set(y);
      overlayHeight.set(h);
    });
  return (
    <View ref={overlayRef} pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={measure}>
      {drag.order && (
        <Animated.View style={[StyleSheet.absoluteFill, fade]}>
          {/* Android's blur draws over its siblings without a blur target, hiding the rows: use a tint there. */}
          {Platform.OS === 'ios' ? (
            <BlurView intensity={30} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
          ) : (
            <View style={[StyleSheet.absoluteFill, styles.backdrop]} />
          )}
          {drag.order.map((item, index) => (
            <OverlayRow key={item.id} name={item.name} index={index} drag={drag} styles={styles} />
          ))}
        </Animated.View>
      )}
    </View>
  );
}

type Styles = ReturnType<typeof createStyles>;

function OverlayRow({ name, index, drag, styles }: { name: string; index: number; drag: ExerciseDrag; styles: Styles }) {
  const { active, target, dragY, zoom, anchorY, anchorIndex, scrollY } = drag;
  const style = useAnimatedStyle(() => {
    const held = active.get();
    const dragging = held === index;
    const offset = rowOffset(index, anchorIndex.get(), held, target.get()) * STEP;
    return {
      top: anchorY.get(),
      zIndex: dragging ? 10 : 1,
      transform: [
        // The held row stays under the finger; the others scroll past it.
        { translateY: dragging ? 0 : -scrollY.get() },
        { translateY: dragging ? dragY.get() : held < 0 ? offset : withTiming(offset, { duration: FAST_MS }) },
        { scale: dragging ? 1.06 : 0.96 + 0.04 * zoom.get() },
      ],
      shadowOpacity: dragging ? 0.25 : 0.08,
      elevation: dragging ? 8 : 2,
    };
  });
  return (
    <Animated.View style={[styles.row, style]}>
      <Text style={styles.handle}>≡</Text>
      <Text style={styles.name} numberOfLines={1}>
        {name}
      </Text>
    </Animated.View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  row: {
    position: 'absolute',
    left: 32,
    right: 32,
    height: ROW_HEIGHT,
    borderRadius: ROW_HEIGHT / 2,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 12,
    shadowColor: colors.text,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  backdrop: { backgroundColor: colors.overlayTint },
  handle: { fontSize: 20, color: colors.textMuted },
  name: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.text },
});
