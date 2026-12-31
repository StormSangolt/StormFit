/** The app's chip: a choice that is on or off, or a filter button that opens a list and can be cleared (#224). */
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { radius, TOUCH_TARGET, typography, useTheme } from '@/lib/theme';

import { PRESSED } from './motion';
import { Text } from './Text';

interface BaseProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** Read instead of the label, such as «Muskel: Bryst». */
  accessibilityLabel?: string;
  testID?: string;
}

interface ChoiceProps extends BaseProps {
  opensMenu?: false;
  onClear?: undefined;
  clearLabel?: undefined;
}

interface FilterProps extends BaseProps {
  /** Shows an arrow while nothing is chosen: pressing the chip opens a list. */
  opensMenu: true;
  /** Shows an × while something is chosen; its own button, so the list can still be opened. */
  onClear: () => void;
  /** Name of the × for screen readers. */
  clearLabel: string;
}

export type ChipProps = ChoiceProps | FilterProps;

export function Chip({ label, selected, onPress, accessibilityLabel, opensMenu = false, onClear, clearLabel, testID }: ChipProps) {
  const { colors } = useTheme();
  const color = selected ? colors.onPrimarySoft : colors.text;
  const clearable = selected && onClear !== undefined;

  return (
    <View
      style={[
        styles.chip,
        selected
          ? { backgroundColor: colors.primarySoft, borderColor: colors.primary }
          : { backgroundColor: colors.surface, borderColor: 'transparent' },
      ]}
    >
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ selected }}
        onPress={onPress}
        style={({ pressed }) => [styles.main, clearable && styles.mainBeforeClear, pressed && styles.pressed]}
      >
        <Text numberOfLines={1} style={[typography.label, styles.label, { color }]}>
          {label}
        </Text>
        {opensMenu && !selected ? (
          <SymbolView
            name={{ ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' }}
            tintColor={colors.textMuted}
            size={16}
          />
        ) : null}
      </Pressable>
      {clearable ? (
        <Pressable
          testID={testID ? `${testID}-clear` : undefined}
          accessibilityRole="button"
          accessibilityLabel={clearLabel}
          onPress={onClear}
          style={({ pressed }) => [styles.clear, pressed && styles.pressed]}
        >
          <SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} tintColor={color} size={16} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // The border is drawn inside the 44 px, so the pressable parts are pulled out over it.
  chip: { flexDirection: 'row', flexShrink: 1, borderRadius: radius.pill, borderWidth: 1 },
  main: {
    flexDirection: 'row',
    flexShrink: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minWidth: TOUCH_TARGET,
    minHeight: TOUCH_TARGET,
    marginVertical: -1,
    paddingHorizontal: 14,
  },
  mainBeforeClear: { paddingRight: 0 },
  label: { flexShrink: 1 },
  clear: {
    width: TOUCH_TARGET,
    minHeight: TOUCH_TARGET,
    marginVertical: -1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: PRESSED,
});
