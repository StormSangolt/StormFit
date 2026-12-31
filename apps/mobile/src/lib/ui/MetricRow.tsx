import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/lib/theme';
import { Text } from './Text';

export interface MetricItem {
  label: string;
  value: string;
  accent?: boolean;
}

/** Shared horizontal row of evenly-spaced metrics small name over big number. */
export function MetricRow({ items, testID }: { items: readonly MetricItem[]; testID?: string }) {
  const { colors } = useTheme();

  return (
    <View style={styles.row} testID={testID}>
      {items.map((item) => (
        <View key={item.label} style={styles.cell}>
          <Text style={[styles.label, { color: colors.textMuted }]} numberOfLines={1}>
            {item.label}
          </Text>
          <Text
            style={[styles.value, { color: item.accent ? colors.primary : colors.text }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
          >
            {item.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  cell: {
    flex: 1,
    gap: 1,
  },
  value: {
    fontSize: 22,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
  },
});
