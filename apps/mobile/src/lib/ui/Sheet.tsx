/** The one bottom sheet: the backdrop fades and the panel slides up, and back down when it is closed (#214). */
import { type ReactNode, useMemo } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';

import { AppModal } from './AppModal';
import { DragSheet } from './DragSheet';
import { FAST_MS, NORMAL_MS } from './motion';
import { useSheetInsets } from './safeArea';
import { ModalToastHost } from './Toast';
import { WeatherMap } from './WeatherMap';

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
  /** For a sheet with text fields: keeps the panel above the system keyboard. */
  avoidKeyboard?: boolean;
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
  avoidKeyboard = false,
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
  // Not before the phone says the sheet shows: on iOS that is later than when it was asked for.
  const slideIn = () => {
    if (!leaving.get()) away.set(withTiming(0, { duration: NORMAL_MS }));
  };
  const dismiss = (how: SheetDismissal) => (onDismiss ? onDismiss(how, close) : close());

  const backdropStyle = useAnimatedStyle(() => {
    'worklet';
    return { opacity: 1 - away.get() };
  });

  return (
    <AppModal testID={modalTestID} transparent animationType="none" onShow={slideIn} onRequestClose={() => dismiss('back')}>
      <GestureHandlerRootView style={styles.fill}>
        <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
          {backdrop ?? <View style={[styles.fill, styles.dim]} />}
        </Animated.View>
        {/* iOS only: Android makes the modal's window smaller itself, and doing it twice hides the buttons (#346). */}
        <KeyboardAvoidingView
          style={[styles.fill, { paddingTop: insets.top }]}
          behavior="padding"
          enabled={avoidKeyboard && Platform.OS === 'ios'}
        >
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
              <WeatherMap opacity={0.4} />
              {children(close)}
            </DragSheet>
          </View>
        </KeyboardAvoidingView>
        <ModalToastHost />
      </GestureHandlerRootView>
    </AppModal>
  );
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
      overflow: 'hidden',
      paddingHorizontal: spacing.screen, // the drag handle gives the space at the top
    },
  });
