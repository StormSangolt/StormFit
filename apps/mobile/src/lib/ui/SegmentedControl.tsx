import { Pressable, StyleSheet, Text, View } from 'react-native';

import { radius, TOUCH_TARGET, typography, useTheme } from '@/lib/theme';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface Props<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** 44 px high with larger text, for forms (#225). */
  large?: boolean;
  testID?: string;
}

/** Shared segmented control used across Settings, Calendar and Statistics screens. */
export function SegmentedControl<T extends string>({ options, value, onChange, large = false, testID }: Props<T>) {
  const { colors } = useTheme();

  return (
    <View style={[styles.track, { backgroundColor: colors.neutral }]} testID={testID}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={({ pressed }) => [
              styles.item,
              large && styles.itemLarge,
              selected && [styles.itemSelected, { backgroundColor: colors.surface, shadowColor: colors.shadow }],
              pressed && styles.pressed,
            ]}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
              style={[
                styles.label,
                large && typography.label,
                { color: selected ? colors.text : colors.textMuted },
                selected && styles.labelSelected,
              ]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: radius.md,
    gap: 2,
  },
  item: {
    flex: 1,
    minHeight: 34,
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemLarge: { minHeight: TOUCH_TARGET, paddingHorizontal: 2 },
  itemSelected: {
        shadowOpacity: 0.08,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  labelSelected: {
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.8,
  },
});
