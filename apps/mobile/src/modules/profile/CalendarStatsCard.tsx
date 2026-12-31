/** The four stat tiles under the calendar. */
import { StyleSheet, View } from 'react-native';

import { radius, spacing, useTheme } from '@/lib/theme';
import { Text } from '@/lib/ui';

export interface CalendarStat {
  value: string;
  label: string;
  accent?: boolean;
}

export function CalendarStatsCard({ stats }: { stats: readonly CalendarStat[] }) {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.statsCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
      testID="calendar-stats-card"
    >
      {stats.map((item) => (
        <View key={item.label} style={[styles.statTile, { backgroundColor: colors.neutral }]}>
          <Text
            style={[styles.statValue, { color: item.accent ? colors.primary : colors.text }]}
            numberOfLines={1}
          >
            {item.value}
          </Text>
          <Text style={[styles.statLabel, { color: colors.textMuted }]} numberOfLines={1}>
            {item.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  statsCard: {
    padding: spacing.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  statTile: {
    width: '48%',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    alignItems: 'center',
    gap: 2,
  },
  statValue: { fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 11, fontWeight: '600' },
});
