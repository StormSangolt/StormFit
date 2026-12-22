import type { PropsWithChildren } from 'react';
import { Keyboard, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

interface Props {
  /** Overrides the default full-screen style, e.g. inside a bottom sheet. */
  style?: StyleProp<ViewStyle>;
}

/**
 * Wraps screen content so a tap outside a text field dismisses the keyboard
 * (#286). Taps on buttons and fields still go to them first; the wrapper is
 * not exposed to accessibility.
 *
 * It takes a touch only while the keyboard is open. On Android, a wrapper that
 * holds the touch also takes the drag from a list inside it, so the list cannot
 * scroll (#163). With the keyboard open, a list with
 * `keyboardShouldPersistTaps="handled"` takes the touch before the wrapper.
 */
export function DismissKeyboard({ children, style }: PropsWithChildren<Props>) {
  return (
    <View
      style={style ?? styles.fill}
      collapsable={false}
      onStartShouldSetResponder={() => Keyboard.isVisible()}
      onResponderRelease={() => Keyboard.dismiss()}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
