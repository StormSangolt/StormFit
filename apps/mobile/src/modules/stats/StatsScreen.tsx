/** Stats overview screen: one row per exercise with heaviest set and best estimated 1RM; tapping opens that exercise. */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { usePreferences } from '@/lib/preferences';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { EmptyState, SegmentedControl } from '@/lib/ui';
import { kgToDisplayVolume } from '@/lib/weight';
import type { WorkoutView } from '@/modules/workout';

import { type BucketMetric, BUCKET_METRICS, bucketTotals } from './bucketTotals';
import type { ExerciseRecord } from './exerciseRecords';
import { PeriodPicker, type PeriodRange } from './PeriodPicker';
import { resolveDateRange, type StatsPeriod } from './periods';
import { TrendChart } from './TrendChart';

interface Props {
  records: ExerciseRecord[];
  /** Finished workouts the main graph is built from. */
  workouts?: readonly WorkoutView[];
  /** Clock override so tests get a fixed period. */
  today?: Date;
  onBack: () => void;
  onOpenExercise: (exerciseId: string) => void;
  onStartWorkout?: () => void;
}

/** Statistikk: every exercise lifted with weight, with heaviest lift and best estimated 1RM. Tap for the graph. */
export function StatsScreen({ records, workouts = [], today, onBack, onOpenExercise, onStartWorkout }: Props) {
  const { t, i18n } = useTranslation('stats');
  const { colors } = useTheme();
  const { preferences } = usePreferences();
  const unit = preferences.weightUnit;
  const [period, setPeriod] = useState<StatsPeriod>('3m');
  const [customRange, setCustomRange] = useState<PeriodRange | undefined>();
  const [metric, setMetric] = useState<BucketMetric>('volume');
  const now = useMemo(() => today ?? new Date(), [today]);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const number = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 1,
  });

  const points = useMemo(() => {
    const earliest = workouts.reduce<Date | null>(
      (min, w) => (min === null || w.startedAt < min ? w.startedAt : min),
      null,
    );
    const range = resolveDateRange(period, now, {
      customFrom: customRange?.from,
      customTo: customRange?.to,
      earliestWorkout: earliest,
    });
    return bucketTotals(workouts, range, metric, i18n.language).map(({ label, value }) => ({
      label,
      value:
        metric === 'volume'
          ? kgToDisplayVolume(value, unit)
          : metric === 'duration'
            ? Math.round(value / 60)
            : value,
    }));
  }, [workouts, period, customRange, metric, now, unit, i18n.language]);

  const formatValue = (value: number) =>
    metric === 'volume'
      ? `${number.format(value)} ${unit}`
      : metric === 'duration'
        ? t('trend.minutes', { value: number.format(value) })
        : number.format(value);

  const metricOptions = BUCKET_METRICS.map((value) => ({ value, label: t(`trend.metric.${value}`) }));

  const chart =
    workouts.length > 0 ? (
      <View style={styles.chartCard} testID="stats-main-chart">
        <View style={styles.chartHeader}>
          <Text style={styles.chartTitle}>{t('trend.title')}</Text>
          <PeriodPicker
            value={period}
            customRange={customRange}
            today={now}
            onChange={(next, range) => {
              setPeriod(next);
              if (range) setCustomRange(range);
            }}
          />
        </View>
        <SegmentedControl testID="stats-metric" options={metricOptions} value={metric} onChange={setMetric} />
        <TrendChart points={points} formatValue={formatValue} />
      </View>
    ) : null;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={onBack} hitSlop={12} accessibilityRole="button">
          <Text style={styles.link}>{t('back')}</Text>
        </Pressable>
        <Text style={styles.headerTitle}>{t('title')}</Text>
        <View style={styles.headerSide} />
      </View>
      <FlatList
        testID="stats-exercises"
        data={records}
        keyExtractor={(r) => r.exerciseId}
        contentContainerStyle={styles.container}
        ListHeaderComponent={chart ?? undefined}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <EmptyState
              testID="stats-empty-state"
              icon={{ ios: 'chart.bar', android: 'bar_chart', web: 'bar_chart' }}
              title={t('emptyTitle')}
              description={t('empty')}
              actionLabel={onStartWorkout ? t('emptyAction') : undefined}
              onAction={onStartWorkout}
              actionTestID="stats-empty-action"
            />
          </View>
        }
        renderItem={({ item }) => {
          const set = t('heaviestSet', {
            kg: number.format(item.heaviestKg),
            reps: item.heaviestReps,
          });
          const e1rm = number.format(item.bestE1rmKg);
          return (
            <Pressable
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              onPress={() => onOpenExercise(item.exerciseId)}
              accessibilityRole="button"
              accessibilityLabel={t('row.a11y', {
                name: item.name,
                set,
                value: e1rm,
              })}
            >
              <View style={styles.flex}>
                <Text style={styles.name} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.sub}>
                  {t('row.heaviest', { set })} · {t('row.e1rm', { value: e1rm })}
                </Text>
              </View>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

export function createStatsHeaderStyles(colors: ThemeColors) {
  return {
    header: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      paddingHorizontal: spacing.screen,
      paddingVertical: 12,
      gap: 8,
    },
    link: {
      color: colors.primary,
      fontSize: 15,
      fontWeight: '600' as const,
      minWidth: 64,
    },
    headerTitle: {
      flex: 1,
      textAlign: 'center' as const,
      fontSize: 17,
      fontWeight: '700' as const,
      color: colors.text,
    },
    headerSide: { minWidth: 64 },
  };
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    ...createStatsHeaderStyles(colors),
    screen: { flex: 1, backgroundColor: colors.background },
    container: {
      paddingHorizontal: spacing.screen,
      paddingBottom: spacing.screen,
      gap: 8,
    },
    flex: { flex: 1 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 12,
      paddingHorizontal: 14,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    rowPressed: { backgroundColor: colors.surfaceMuted },
    name: { fontSize: 15, fontWeight: '700', color: colors.text },
    sub: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
    chevron: { color: colors.primary, fontSize: 20, fontWeight: '600' },
    chartCard: {
      gap: 12,
      padding: 14,
      marginBottom: 4,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    chartHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    chartTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
    emptyWrap: {
      marginTop: 12,
    },
  });
