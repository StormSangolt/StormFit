/** The one bottom sheet: the backdrop fades and the panel slides up, and back down when it is closed (#214). */
import { type ReactNode, useEffect, useMemo } from 'react';
import { KeyboardAvoidingView, type KeyboardAvoidingViewProps, Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';

import { AppModal } from './AppModal';
import { DragSheet } from './DragSheet';
import { FAST_MS, NORMAL_MS } from './motion';
import { useSheetInsets } from './safeArea';
import { ModalToastHost } from './Toast';

/** Slides the sheet away, then runs `then` or else `onClose`; whichever runs must unmount the sheet. */
export type CloseSheet = (then?: () => void) => void;

/** How the user asked to leave: a tap outside, Android's back, or dragging the panel down. */
export type SheetDismissal = 'backdrop' | 'back' | 'drag';

interface Props {
  /** Unmount the sheet here. Called when the panel has slid away. */
  onClose: () => void;
  /** Takes over what a dismissal does; call `close` to let the sheet go. Closes when left out. */
  onDismiss?: (how: SheetDismissal, close: CloseSheet) => void;
  /** What a screen reader says for the area outside the panel. Without it the area is skipped. */
  closeLabel?: string;
  testID?: string;
  modalTestID?: string;
  backdropTestID?: string;
  /** On top of the shared panel look. */
  style?: StyleProp<ViewStyle>;
  /** Drawn behind the panel instead of the plain dim colour. */
  backdrop?: ReactNode;
  /** Moves the panel above the system keyboard. */
  keyboardBehavior?: KeyboardAvoidingViewProps['behavior'];
  /**
   * Save a choice first and `close` after, so the animation never delays it. What opens next (a sheet, a question)
   * goes in `then`, so it does not come up while this sheet is still on its way out.
   */
  children: (close: CloseSheet) => ReactNode;
}

export function Sheet({
  onClose,
  onDismiss,
  closeLabel,
  testID,
  modalTestID,
  backdropTestID,
  style,
  backdrop,
  keyboardBehavior,
  children,
}: Props) {
  const { colors } = useTheme();
  const insets = useSheetInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);
  /** How far the panel is out of view: 1 is all of its height. */
  const away = useSharedValue(1);
  const leaving = useSharedValue(false);

  const close: CloseSheet = (then = onClose) => {
    if (leaving.get()) return;
    leaving.set(true);
    away.set(
      withTiming(1, { duration: FAST_MS }, (finished) => {
        'worklet';
        // Not finished means the sheet was already unmounted.
        if (finished) scheduleOnRN(then);
      }),
    );
  };
  const dismiss = (how: SheetDismissal) => (onDismiss ? onDismiss(how, close) : close());

  // The modal itself fades in; only the way out is ours, so the backdrop leaves together with the panel.
  const backdropStyle = useAnimatedStyle(() => {
    'worklet';
    return { opacity: leaving.get() ? 1 - away.get() : 1 };
  });

  return (
    <AppModal testID={modalTestID} transparent animationType="fade" onRequestClose={() => dismiss('back')}>
      <GestureHandlerRootView style={styles.fill}>
        <SlideIn away={away} />
        <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
          {backdrop ?? <View style={[styles.fill, styles.dim]} />}
        </Animated.View>
        <KeyboardAvoidingView style={[styles.fill, { paddingTop: insets.top }]} behavior={keyboardBehavior} enabled={keyboardBehavior !== undefined}>
          <Pressable
            testID={backdropTestID}
            style={StyleSheet.absoluteFill}
            onPress={() => dismiss('backdrop')}
            accessible={closeLabel !== undefined}
            accessibilityLabel={closeLabel}
          />
          {/* A box of its own, so a `maxHeight` in percent is of the room above the keyboard. */}
          <View style={styles.area} pointerEvents="box-none">
            <DragSheet onDismiss={() => dismiss('drag')} away={away} style={[styles.panel, style]} testID={testID}>
              {children(close)}
            </DragSheet>
          </View>
        </KeyboardAvoidingView>
        <ModalToastHost />
      </GestureHandlerRootView>
    </AppModal>
  );
}

/** Inside the modal, so the slide starts when the sheet shows: on iOS that can be later than when it was asked for. */
function SlideIn({ away }: { away: SharedValue<number> }) {
  useEffect(() => {
    away.set(withTiming(0, { duration: NORMAL_MS }));
  }, [away]);
  return null;
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    fill: { flex: 1 },
    dim: { backgroundColor: colors.backdrop },
    area: { flex: 1, justifyContent: 'flex-end' },
    panel: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      borderTopWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: spacing.screen, // the drag handle gives the space at the top
    },
  });
