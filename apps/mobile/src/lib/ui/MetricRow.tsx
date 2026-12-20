import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/lib/theme';

export interface MetricItem {
  label: string;
  value: string;
  accent?: boolean;
}

/** Shared horizontal row of evenly-spaced metrics separated by subtle dividers. */
export function MetricRow({ items, testID }: { items: readonly MetricItem[]; testID?: string }) {
  const { colors } = useTheme();

  return (
    <View style={styles.row} testID={testID}>
      {items.map((item, idx) => (
        <View
          key={item.label}
          style={[
            styles.cell,
            idx > 0 && { borderLeftWidth: 1, borderLeftColor: colors.border },
          ]}
        >
          <Text
            style={[styles.value, { color: item.accent ? colors.primary : colors.text }]}
            numberOfLines={1}
          >
            {item.value}
          </Text>
          <Text style={[styles.label, { color: colors.textMuted }]} numberOfLines={1}>
            {item.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cell: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 6,
    gap: 2,
  },
  value: {
    fontSize: 17,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
  },
});
