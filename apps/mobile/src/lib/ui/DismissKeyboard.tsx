import type { PropsWithChildren } from 'react';
import { Keyboard, Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

interface Props {
  /** Overrides the default full-screen style, e.g. inside a bottom sheet. */
  style?: StyleProp<ViewStyle>;
}

/**
 * Wraps screen content so a tap outside a text field dismisses the keyboard
 * (#286). Taps on buttons and fields still go to them first; the wrapper is
 * not exposed to accessibility.
 */
export function DismissKeyboard({ children, style }: PropsWithChildren<Props>) {
  return (
    <Pressable style={style ?? styles.fill} onPress={() => Keyboard.dismiss()} accessible={false}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
