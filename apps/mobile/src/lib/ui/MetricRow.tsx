import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/lib/theme';
import { Text } from './Text';

export interface MetricItem {
  label: string;
  value: string;
  accent?: boolean;
  /** Read instead of the label and value, when they are unclear alone. */
  accessibilityLabel?: string;
}

/** The app's figures: a small name over a big, wide number, evenly spaced. `columns` breaks them into more rows. */
export function MetricRow({ items, columns, testID }: { items: readonly MetricItem[]; columns?: number; testID?: string }) {
  const { colors } = useTheme();

  return (
    <View style={[styles.row, columns !== undefined && styles.wrap]} testID={testID}>
      {items.map((item) => (
        <View
          key={item.label}
          style={columns === undefined ? styles.cell : [styles.gridCell, { flexBasis: `${Math.floor(100 / columns) - 5}%` }]}
          accessible={item.accessibilityLabel !== undefined}
          accessibilityLabel={item.accessibilityLabel}
        >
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
  wrap: { flexWrap: 'wrap', rowGap: 14 },
  gridCell: { flexGrow: 1, gap: 1 },
  // Room follows the content: a long volume takes more than a short set count.
  cell: {
    flexGrow: 1,
    flexShrink: 1,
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
