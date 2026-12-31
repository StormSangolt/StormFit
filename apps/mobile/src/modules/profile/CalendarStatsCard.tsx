/** The four stat tiles under the calendar. */
import { StyleSheet, View } from 'react-native';

import { radius, spacing, useTheme } from '@/lib/theme';
import { MetricRow } from '@/lib/ui';

export interface CalendarStat {
  value: string;
  label: string;
  accent?: boolean;
}

export function CalendarStatsCard({ stats }: { stats: readonly CalendarStat[] }) {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.statsCard, { backgroundColor: colors.surface }]}
      testID="calendar-stats-card"
    >
      <MetricRow items={stats} columns={2} />
    </View>
  );
}

const styles = StyleSheet.create({
  statsCard: {
    padding: spacing.card,
    borderRadius: radius.lg,
  },
});
