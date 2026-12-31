/** The app's list row: picture, title, second line and value, without a box around it (#224). */
import { SymbolView } from 'expo-symbols';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { spacing, TOUCH_TARGET, typography, useTheme } from '@/lib/theme';
import { Text } from './Text';

export interface ListRowProps {
  title: string;
  subtitle?: string;
  onPress: () => void;
  /** Picture or icon before the text. */
  leading?: ReactNode;
  /** Chosen value on the right, such as «Bryst». */
  value?: string;
  /** Mark after the text, such as a number or a tick. Not pressable; use `accessory` for that. */
  trailing?: ReactNode;
  /** A button of its own after the row, such as ⓘ. Outside the row's press area, so screen readers reach both. */
  accessory?: ReactNode;
  /** Set for rows that can be chosen; leave out for rows that only open something. */
  selected?: boolean;
  /** `button` for rows that open or toggle, `radio` for one of several, `checkbox` for many of several. */
  role?: 'button' | 'radio' | 'checkbox';
  /** Shows an arrow: the row opens something. */
  chevron?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}

export function ListRow({
  title,
  subtitle,
  onPress,
  leading,
  value,
  trailing,
  accessory,
  selected,
  role = 'button',
  chevron = false,
  disabled = false,
  accessibilityLabel,
  testID,
}: ListRowProps) {
  const { colors } = useTheme();
  const state =
    role === 'button' ? { disabled, ...(selected === undefined ? null : { selected }) } : { disabled, checked: selected ?? false };

  return (
    <View style={[styles.row, { backgroundColor: selected ? colors.primarySoft : colors.surface }]}>
      <Pressable
        testID={testID}
        accessibilityRole={role}
        accessibilityLabel={accessibilityLabel}
        accessibilityState={state}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => [
          styles.main,
          accessory ? styles.mainBeforeAccessory : null,
          pressed && { backgroundColor: colors.surfaceMuted },
        ]}
      >
        {leading ? <View style={disabled && styles.dimmed}>{leading}</View> : null}
        <View style={[styles.text, disabled && styles.dimmed]}>
          <Text style={[typography.body, styles.title, { color: colors.text }]}>{title}</Text>
          {subtitle ? <Text style={[typography.caption, { color: colors.textMuted }]}>{subtitle}</Text> : null}
        </View>
        {value ? (
          <Text numberOfLines={1} style={[typography.body, styles.value, { color: colors.onPrimarySoft }]}>
            {value}
          </Text>
        ) : null}
        {trailing}
        {chevron ? (
          <SymbolView
            name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
            tintColor={colors.textMuted}
            size={18}
          />
        ) : null}
      </Pressable>
      {accessory ? <View style={styles.accessory}>{accessory}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  main: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 56,
    paddingHorizontal: spacing.screen,
    paddingVertical: 8,
  },
  mainBeforeAccessory: { paddingRight: 4 },
  text: { flexGrow: 1, flexShrink: 1, gap: 2 },
  title: { fontWeight: '500' },
  value: { flexShrink: 1, fontWeight: '500', textAlign: 'right' },
  accessory: { minWidth: TOUCH_TARGET, minHeight: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center', paddingRight: 8 },
  dimmed: { opacity: 0.5 },
});
