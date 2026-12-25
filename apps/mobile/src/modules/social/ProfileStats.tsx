/** The numbers on the profile of someone the user follows (#271): totals, workouts per week, and each exercise with its records. */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { usePreferences } from '@/lib/preferences';
import { spacing, typography, useTheme } from '@/lib/theme';
import { MetricRow } from '@/lib/ui';
import { kgToDisplayVolume } from '@/lib/weight';
import { TrendChart } from '@/modules/stats';
import { formatPreviousSet } from '@/modules/workout';

import type { ExerciseStats, ProfileStats } from './userWorkouts';

export function ProfileTotals({ stats }: { stats: ProfileStats }) {
  const { t, i18n } = useTranslation('social');
  const { weightUnit } = usePreferences().preferences;
  // Three digits, as in the feed: the volume is not exact when body weight counts (#259).
  const volume = new Intl.NumberFormat(i18n.language, { maximumSignificantDigits: 3 });
  return (
    <MetricRow
      testID="user-totals"
      items={[
        { label: t('stats.workouts'), value: new Intl.NumberFormat(i18n.language).format(stats.workouts) },
        { label: t('stats.volume'), value: `${volume.format(kgToDisplayVolume(stats.volumeKg, weightUnit))} ${weightUnit}` },
      ]}
    />
  );
}

/** Heading and bars for the workouts per week, and the heading of the exercises below when there are any. */
export function ProfileWeeks({ weeks, exercises }: Pick<ProfileStats, 'weeks' | 'exercises'>) {
  const { t, i18n } = useTranslation('social');
  const { colors } = useTheme();
  const points = useMemo(() => {
    const date = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' });
    return weeks.map((week) => ({ label: date.format(week.start), value: week.workouts }));
  }, [weeks, i18n.language]);
  const heading = [typography.body, styles.name, { color: colors.text }];
  return (
    <View style={styles.weeks}>
      <Text accessibilityRole="header" style={heading}>{t('stats.perWeek')}</Text>
      <TrendChart points={points} variant="bar" />
      {exercises.length > 0 ? <Text accessibilityRole="header" style={heading}>{t('stats.mostTrained')}</Text> : null}
    </View>
  );
}

export function ExerciseStatsRow({ exercise, first }: { exercise: ExerciseStats; first: boolean }) {
  const { t, i18n } = useTranslation('social');
  const { colors } = useTheme();
  const { weightUnit } = usePreferences().preferences;
  const separator = i18n.language === 'nb' ? ',' : '.';
  const { heaviest, mostReps } = exercise;
  const muted = [typography.caption, { color: colors.textMuted }];
  const format = (fields: ('weight' | 'reps')[], set: { weightKg: number | null; reps: number }) =>
    formatPreviousSet(fields, { ...set, durationS: null, distanceM: null }, separator, true, weightUnit);
  return (
    <View
      testID={`user-exercise-${exercise.exerciseId}`}
      accessible
      style={[styles.exercise, first ? null : [styles.divided, { borderTopColor: colors.border }]]}
    >
      <View style={styles.title}>
        <Text style={[typography.body, styles.name, styles.grow, { color: colors.text }]}>{exercise.name}</Text>
        <Text style={muted}>{t('stats.workoutCount', { count: exercise.workouts })}</Text>
      </View>
      {heaviest ? <Text style={muted}>{t('stats.heaviest', { set: format(['weight', 'reps'], heaviest) })}</Text> : null}
      {mostReps ? (
        <Text style={muted}>
          {mostReps.weightKg === null
            ? t('stats.mostReps', { reps: mostReps.reps })
            : t('stats.mostRepsAt', { reps: mostReps.reps, weight: format(['weight'], mostReps) })}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  weeks: { gap: spacing.card },
  exercise: { gap: 2, paddingVertical: 12 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth },
  title: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  name: { fontWeight: '500' },
  grow: { flex: 1 },
});
