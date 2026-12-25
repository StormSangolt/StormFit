/** Wrapper that dismisses an open keyboard or custom keypad when the user taps outside a field (#286). */
import type { PropsWithChildren } from 'react';
import { Keyboard, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

interface Props {
  /** Overrides the default full-screen style, e.g. inside a bottom sheet. */
  style?: StyleProp<ViewStyle>;
  /** True while a custom in-app keypad is open (the system keyboard is hidden then, so `Keyboard.isVisible()` is false). */
  active?: boolean;
  /** Runs alongside `Keyboard.dismiss()` when tapping outside while active. */
  onDismiss?: () => void;
}

/**
 * Wraps screen content so a tap outside a text field dismisses the keyboard
 * (#286). Taps on buttons and fields still go to them first; the wrapper is
 * not exposed to accessibility.
 *
 * It takes a touch only while the keyboard or custom keypad is open. On Android,
 * a wrapper that holds the touch also takes the drag from a list inside it, so
 * the list cannot scroll (#163). With the keyboard open, a list with
 * `keyboardShouldPersistTaps="handled"` takes the touch before the wrapper.
 */
export function DismissKeyboard({ children, style, active = false, onDismiss }: PropsWithChildren<Props>) {
  return (
    <View
      style={style ?? styles.fill}
      collapsable={false}
      onStartShouldSetResponder={() => active || Keyboard.isVisible()}
      onResponderRelease={() => {
        onDismiss?.();
        Keyboard.dismiss();
      }}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
