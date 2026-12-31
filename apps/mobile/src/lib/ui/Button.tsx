/** The app's button: filled for the main action, text only for the rest, in two sizes (#224). */
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Pressable, type StyleProp, StyleSheet, type ViewStyle } from 'react-native';

import { radius, TOUCH_TARGET, typography, useTheme } from '@/lib/theme';

import { PRESSED } from './motion';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  /** `filled` for the one main action of a screen, `text` for the others. */
  variant?: 'filled' | 'text';
  /** `large` at the bottom of a screen, `small` in a top bar or a row. */
  size?: 'large' | 'small';
  icon?: SymbolViewProps['name'];
  disabled?: boolean;
  /** Read instead of the label when the label alone is unclear. */
  accessibilityLabel?: string;
  /** Placement only (margin, flex, alignSelf); the look comes from the theme. */
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Button({
  label,
  onPress,
  variant = 'filled',
  size = 'large',
  icon,
  disabled = false,
  accessibilityLabel,
  style,
  testID,
}: ButtonProps) {
  const { colors } = useTheme();
  const filled = variant === 'filled';
  const color = filled ? colors.onPrimary : colors.primary;

  // The main action gives a little under the finger, like the app's other filled buttons (#214).
  const Press = filled ? PressableScale : Pressable;

  return (
    <Press
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        size === 'large' ? styles.large : styles.small,
        filled
          ? [styles.filled, { backgroundColor: pressed ? colors.primaryPressed : colors.primary }]
          : pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      {icon ? <SymbolView name={icon} tintColor={color} size={18} /> : null}
      <Text
        numberOfLines={size === 'small' ? 1 : 2}
        style={[size === 'large' ? typography.body : typography.label, filled ? styles.filledText : styles.text, { color }]}
      >
        {label}
      </Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minWidth: TOUCH_TARGET,
    minHeight: TOUCH_TARGET,
  },
  large: { minHeight: 52, paddingVertical: 10 },
  small: {},
  filled: { paddingHorizontal: 14, borderRadius: radius.md },
  pressed: PRESSED,
  disabled: { opacity: 0.5 },
  filledText: { fontWeight: '700', textAlign: 'center' },
  text: { fontWeight: '500' },
});
