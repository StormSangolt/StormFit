/** The calendar's title row with arrows to the previous and next month or year. */
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/lib/theme';
import { PRESSED } from '@/lib/ui';

interface ArrowProps {
  testID: string;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}

interface CalendarNavProps {
  title: string | number;
  titleTestID: string;
  subtitle: string;
  previous: ArrowProps;
  next: ArrowProps;
}

function Arrow({ testID, label, onPress, disabled, symbol }: ArrowProps & { symbol: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.navButton,
        { backgroundColor: colors.neutral, opacity: disabled ? 0.35 : 1 },
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.navArrow, { color: colors.text }]}>{symbol}</Text>
    </Pressable>
  );
}

export function CalendarNav({ title, titleTestID, subtitle, previous, next }: CalendarNavProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.navRow}>
      <Arrow {...previous} symbol="‹" />
      <View style={styles.navCenter}>
        <Text style={[styles.navTitle, { color: colors.text }]} testID={titleTestID}>
          {title}
        </Text>
        <Text style={[styles.navSubtitle, { color: colors.textMuted }]}>{subtitle}</Text>
      </View>
      <Arrow {...next} symbol="›" />
    </View>
  );
}

const styles = StyleSheet.create({
  navRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  navButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navArrow: { fontSize: 20, fontWeight: '700', lineHeight: 22 },
  navCenter: { flex: 1, alignItems: 'center', gap: 2 },
  navTitle: { fontSize: 15, fontWeight: '700' },
  navSubtitle: { fontSize: 11, fontWeight: '500' },
  pressed: PRESSED,
});
