/** Stats overview screen: one row per logged exercise with its best value (heaviest set, reps, time or least help) and best estimated 1RM; search, sort and muscle filter; tapping opens that exercise. */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useDbQuery } from '@/db/useDbQuery';
import { usePreferences } from '@/lib/preferences';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { ClearableTextInput, EmptyState, NORMAL_MS, SegmentedControl } from '@/lib/ui';
import { useToday } from '@/lib/useToday';
import { kgToDisplayVolume, kgToDisplayWeight } from '@/lib/weight';
import { MAP_MUSCLE_GROUPS, type MuscleGroup } from '@/modules/exercises';
import { formatDuration, type WorkoutView } from '@/modules/workout';

import { type BucketMetric, BUCKET_METRICS, bucketTotals } from './bucketTotals';
import type { ExerciseListEntry } from './exerciseRecords';
import { type ExerciseTrendPoint, type Sparkline, sparklineFor } from './exerciseTrends';
import type { LatestRecord } from './latestRecords';
import { LatestRecordsStrip } from './LatestRecordsStrip';
import { SparklineView } from './SparklineView';
import {
  exerciseHeadline,
  type ExerciseRow,
  type ExerciseRowSortKey,
  filterExerciseRows,
  sortExerciseRows,
} from './exerciseRows';
import { MuscleBalanceCard } from './MuscleBalanceCard';
import { BALANCE_REGIONS, muscleBalance } from './muscleBalance';
import { heatmapLevels } from './heatmap';
import { MuscleHeatmapCard } from './MuscleHeatmapCard';
import { type RangeMuscleStats, summarizeMuscleTraining } from './muscleCounts';
import { PeriodPicker, type PeriodRange } from './PeriodPicker';
import { previousDateRange, resolveDateRange, type ResolvedDateRange, type StatsPeriod } from './periods';
import { TrendChart } from './TrendChart';

interface Props {
  /** undefined while the first read is pending: no empty state is shown until then. */
  records: ExerciseListEntry[] | undefined;
  /** Latest personal records (newest first) for the strip above the list; none hides the strip. */
  latestRecords?: readonly LatestRecord[];
  /** Best values per workout per exercise, read in one query, for each row's sparkline. */
  trends?: ReadonlyMap<string, ExerciseTrendPoint[]>;
  /** Finished workouts started in a range, read locally; the main graph asks only for the chosen period. */
  loadWorkouts?: (range: PeriodRange) => WorkoutView[];
  /** Muscle set counts and the exercises behind them for a range, read locally (offline); feeds the muscle balance and the heatmap. */
  loadMuscleStats?: (range: PeriodRange) => RangeMuscleStats;
  /** Start times of all finished workouts, read when the calendar opens; marks training days there. */
  loadWorkoutDates?: () => Date[];
  /** When the first finished workout started; null or missing means no workouts, so no graph. */
  earliestWorkout?: Date | null;
  /** Clock override so tests get a fixed period; without it the day rolls over at midnight and on app resume. */
  today?: Date;
  onBack: () => void;
  /** Opens the stats page of an exercise with weighted lifts (it graphs heaviest weight and e1RM). */
  onOpenExercise: (exerciseId: string) => void;
  /** Opens the exercise page (history and records) for rows without weighted lifts and for the records strip; falls back to `onOpenExercise`. */
  onOpenExercisePage?: (exerciseId: string) => void;
  onStartWorkout?: () => void;
}

/** Statistikk: every exercise with a finished working set, with its best value and best estimated 1RM. Tap for the graph. */
export function StatsScreen({
  records,
  latestRecords,
  trends,
  loadWorkouts,
  loadMuscleStats,
  loadWorkoutDates,
  earliestWorkout,
  today,
  onBack,
  onOpenExercise,
  onOpenExercisePage,
  onStartWorkout,
}: Props) {
  const { t, i18n } = useTranslation('stats');
  const { colors } = useTheme();
  const { preferences } = usePreferences();
  const unit = preferences.weightUnit;
  const styles = useMemo(() => createStyles(colors), [colors]);
  const number = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 1,
  });
  const sparkValue = (metric: Sparkline['metric'], v: number) =>
    metric === 'reps'
      ? t('sparkline.reps', { count: v })
      : metric === 'duration'
        ? formatDuration(v)
        : `${number.format(kgToDisplayWeight(v, unit))} ${t(`row.unitSpoken.${unit}`)}`;
  const sparklineA11y = ({ metric, values }: Sparkline) =>
    t('sparkline.a11y', {
      n: values.length,
      first: sparkValue(metric, values[0]!),
      last: sparkValue(metric, values[values.length - 1]!),
    });
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<ExerciseRowSortKey>('recent');
  const [muscle, setMuscle] = useState<string | null>(null);
  const muscleName = (m: string) => t(`muscle.${m as MuscleGroup}`, { ns: 'exercises' });
  const visible = useMemo(() => visibleRecords(records ?? [], { query, muscle }, sortKey), [records, query, muscle, sortKey]);
  // Only muscles the logged exercises have, so a chip never leads to an empty list.
  const muscles = useMemo(
    () => [...new Set((records ?? []).flatMap((r) => r.primaryMuscles))],
    [records],
  );
  const hasRecords = (records?.length ?? 0) > 0;
  // One period for the graph and the muscle balance.
  const [period, setPeriod] = useState<StatsPeriod>('3m');
  const [customRange, setCustomRange] = useState<PeriodRange | undefined>();
  const now = useToday(today);
  const range = useMemo(
    () =>
      resolveDateRange(period, now, {
        customFrom: customRange?.from,
        customTo: customRange?.to,
        earliestWorkout: earliestWorkout ?? undefined,
      }),
    [period, now, customRange, earliestWorkout],
  );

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
        data={visible}
        keyExtractor={(r) => r.exerciseId}
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={
          earliestWorkout || hasRecords ? (
            <View style={styles.sections}>
              {earliestWorkout ? (
                <StatsSections
                  period={period}
                  customRange={customRange}
                  now={now}
                  range={range}
                  loadWorkouts={loadWorkouts}
                  loadMuscleStats={loadMuscleStats}
                  loadWorkoutDates={loadWorkoutDates}
                  onChangePeriod={(next, picked) => {
                    setPeriod(next);
                    if (picked) setCustomRange(picked);
                  }}
                />
              ) : null}
              {hasRecords ? (
                <View style={styles.listControls} testID="stats-exercise-controls">
                  <Text style={styles.chartTitle} accessibilityRole="header">
                    {t('list.title')}
                  </Text>
                  {latestRecords ? <LatestRecordsStrip records={latestRecords} onOpenExercise={onOpenExercisePage ?? onOpenExercise} /> : null}
                  <ClearableTextInput
                    testID="stats-exercise-search"
                    style={styles.search}
                    placeholder={t('list.search')}
                    placeholderTextColor={colors.placeholder}
                    accessibilityLabel={t('list.search')}
                    value={query}
                    onChangeText={setQuery}
                    autoCorrect={false}
                    autoCapitalize="none"
                    returnKeyType="search"
                  />
                  <ChipRow
                    testID="stats-exercise-sort"
                    label={t('list.sortLabel')}
                    options={EXERCISE_SORT_KEYS.map((key) => ({ key, label: t(`list.sort.${key}`) }))}
                    value={sortKey}
                    onChange={(next) => setSortKey(next ?? 'recent')}
                    styles={styles}
                  />
                  {muscles.length > 0 ? (
                    <ChipRow
                      testID="stats-exercise-muscle"
                      label={t('list.muscleLabel')}
                      allLabel={t('list.allMuscles')}
                      options={muscles
                        .map((key) => ({ key, label: muscleName(key) }))
                        .sort((a, b) => a.label.localeCompare(b.label, i18n.language))}
                      value={muscle}
                      onChange={setMuscle}
                      styles={styles}
                    />
                  ) : null}
                </View>
              ) : null}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          records === undefined ? undefined : hasRecords ? (
            <Text style={styles.sub} testID="stats-exercise-no-matches" accessibilityLiveRegion="polite">
              {t('list.noMatches')}
            </Text>
          ) : (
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
          )
        }
        renderItem={({ item }) => {
          const headline = exerciseHeadline(item);
          const weight = (kg: number, reps: number) =>
            t('row.set', { weight: number.format(kgToDisplayWeight(kg, unit)), unit, reps });
          const set = headline.kind === 'weight' ? weight(headline.kg, headline.reps) : '';
          const summary = (() => {
            switch (headline.kind) {
              case 'weight':
                return t('row.heaviest', { set });
              case 'load':
                return t('row.heaviestLoad', { weight: number.format(kgToDisplayWeight(headline.kg, unit)), unit });
              case 'assist':
                return t('row.assist', { set: weight(headline.kg, headline.reps) });
              case 'unassisted':
                return t('row.unassisted', { reps: headline.reps });
              case 'reps':
                return t('row.mostReps', { reps: headline.reps });
              case 'duration':
                return t('row.longest', { time: formatDuration(headline.seconds) });
              case 'distance':
                return t('row.longestDistance', { value: number.format(headline.meters / 1000) });
              case 'none':
                return t('row.workouts', { count: item.workouts });
            }
          })();
          // No e1RM above 12 reps (same rule as the exercise page, #125), nor without a load (body weight counts, #59) or for assisted exercises.
          const e1rm = item.bestE1rmKg === null ? null : number.format(kgToDisplayWeight(item.bestE1rmKg, unit));
          const a11y =
            headline.kind !== 'weight'
              ? t('row.a11yOther', {
                  name: item.name,
                  summary: e1rm === null ? summary : `${summary}, ${t('row.e1rm', { value: e1rm, unit })}`,
                })
              : e1rm === null
                ? t('row.a11yNoE1rm', { name: item.name, set })
                : t('row.a11y', { name: item.name, set, value: e1rm, unitSpoken: t(`row.unitSpoken.${unit}`) });
          const spark = sparklineFor(item, trends?.get(item.exerciseId));
          return (
            <Pressable
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              onPress={() =>
                // The stats page only has lifts with weight and reps to show (#126).
                item.heaviestKg === null && onOpenExercisePage
                  ? onOpenExercisePage(item.exerciseId)
                  : onOpenExercise(item.exerciseId)
              }
              accessibilityRole="button"
              accessibilityLabel={a11y}
              accessibilityValue={spark ? { text: sparklineA11y(spark) } : undefined}
            >
              <View style={styles.flex}>
                <Text style={styles.name} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.sub}>
                  {`${summary} · ${e1rm === null ? t('row.noE1rm') : t('row.e1rm', { value: e1rm, unit })}`}
                </Text>
              </View>
              {spark ? <SparklineView values={spark.values} testID={`stats-sparkline-${item.exerciseId}`} /> : null}
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

/** The period-bound sections above the exercise list: one period picker shared by the graph and the muscle balance. */
function StatsSections({
  period,
  customRange,
  now,
  range,
  loadWorkouts,
  loadMuscleStats,
  loadWorkoutDates,
  onChangePeriod,
}: {
  period: StatsPeriod;
  customRange: PeriodRange | undefined;
  now: Date;
  range: ResolvedDateRange;
  loadWorkouts?: (range: PeriodRange) => WorkoutView[];
  loadMuscleStats?: (range: PeriodRange) => RangeMuscleStats;
  loadWorkoutDates?: () => Date[];
  onChangePeriod: (next: StatsPeriod, picked?: PeriodRange) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <>
      <View style={styles.periodBar}>
        <PeriodPicker value={period} customRange={customRange} today={now} loadWorkoutDates={loadWorkoutDates} onChange={onChangePeriod} />
      </View>
      {loadWorkouts ? <MainTrendSection loadWorkouts={loadWorkouts} range={range} /> : null}
      {loadMuscleStats ? (
        <>
          <MuscleBalanceSection loadMuscleStats={loadMuscleStats} range={range} compare={period !== 'all'} />
          <MuscleHeatmapSection loadMuscleStats={loadMuscleStats} now={now} />
        </>
      ) : null}
    </>
  );
}

const EXERCISE_SORT_KEYS: readonly ExerciseRowSortKey[] = ['recent', 'sessions', 'e1rm', 'name'];

function toExerciseRow(record: ExerciseListEntry): ExerciseRow {
  return {
    exerciseId: record.exerciseId,
    name: record.name,
    primaryMuscles: record.primaryMuscles,
    lastTrainedAt: record.lastPerformedAt,
    sessionCount: record.workouts,
    bestE1rmKg: record.bestE1rmKg,
  };
}

/** The records to list: filtered by name and any primary muscle, then sorted, using the shared row helpers. */
function visibleRecords(
  records: readonly ExerciseListEntry[],
  filter: { query: string; muscle: string | null },
  sortKey: ExerciseRowSortKey,
): ExerciseListEntry[] {
  const byId = new Map(records.map((r) => [r.exerciseId, r]));
  return sortExerciseRows(filterExerciseRows(records.map(toExerciseRow), filter), sortKey).flatMap((row) => {
    const record = byId.get(row.exerciseId);
    return record ? [record] : [];
  });
}

/** One row of chips in a horizontal scroll (not a virtualized list, so it nests safely in the FlatList header). */
function ChipRow<K extends string>({
  testID,
  label,
  allLabel,
  options,
  value,
  onChange,
  styles,
}: {
  testID: string;
  label: string;
  /** When set, a first chip clears the choice. */
  allLabel?: string;
  options: { key: K; label: string }[];
  value: K | null;
  onChange: (next: K | null) => void;
  styles: ReturnType<typeof createStyles>;
}) {
  const chip = (key: string, text: string, active: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      testID={`${testID}-${key}`}
      style={[styles.chip, active && styles.chipActive]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{text}</Text>
    </Pressable>
  );
  return (
    <ScrollView
      testID={testID}
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.chips}
      accessibilityLabel={label}
    >
      {allLabel ? chip('all', allLabel, value === null, () => onChange(null)) : null}
      {options.map((o) =>
        chip(o.key, o.label, value === o.key, () => onChange(allLabel && value === o.key ? null : o.key)),
      )}
    </ScrollView>
  );
}

const TREND_TABLES = ['workouts', 'workout_exercises', 'sets', 'body_measurements'] as const;
const TREND_TABLES_WITH_EXERCISES = [...TREND_TABLES, 'exercises'] as const;

/** The main graph: all four metrics are computed once per period, so switching only swaps what is shown. */
function MainTrendSection({
  loadWorkouts,
  range,
}: {
  loadWorkouts: (range: PeriodRange) => WorkoutView[];
  range: ResolvedDateRange;
}) {
  const { t, i18n } = useTranslation('stats');
  const { colors } = useTheme();
  const { preferences } = usePreferences();
  const unit = preferences.weightUnit;
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [metric, setMetric] = useState<BucketMetric>('volume');
  const number = useMemo(() => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }), [i18n.language]);
  const fade = useSharedValue(1);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: fade.get() }));

  // The range travels with its workouts, so a new period never pairs with the previous period's data.
  const loaded = useDbQuery(() => ({ range, workouts: loadWorkouts(range) }), [loadWorkouts, range], TREND_TABLES);

  const series = useMemo(() => {
    const result = {} as Record<BucketMetric, { label: string; value: number }[]>;
    for (const m of BUCKET_METRICS) {
      result[m] = bucketTotals(loaded.workouts, loaded.range, m, i18n.language).map(({ label, value }) => ({
        label,
        value: m === 'volume' ? kgToDisplayVolume(value, unit) : m === 'duration' ? Math.round(value / 60) : value,
      }));
    }
    return result;
  }, [loaded, unit, i18n.language]);

  const chooseMetric = (next: BucketMetric) => {
    if (next === metric) return;
    setMetric(next);
    fade.set(0.35);
    fade.set(withTiming(1, { duration: NORMAL_MS }));
  };

  const formatValue = (value: number) =>
    metric === 'volume'
      ? `${number.format(value)} ${unit}`
      : metric === 'duration'
        ? t('trend.minutes', { value: number.format(value) })
        : number.format(value);

  const metricOptions = BUCKET_METRICS.map((value) => ({ value, label: t(`trend.metric.${value}`) }));

  return (
    <View style={styles.chartCard} testID="stats-main-chart">
      <Text style={styles.chartTitle}>{t('trend.title')}</Text>
      <SegmentedControl testID="stats-metric" options={metricOptions} value={metric} onChange={chooseMetric} />
      <Animated.View style={fadeStyle}>
        <TrendChart
          points={series[metric]}
          formatValue={formatValue}
          variant={metric === 'duration' ? 'line' : 'bar'}
        />
      </Animated.View>
    </View>
  );
}

const ZERO_REGIONS = Object.fromEntries(BALANCE_REGIONS.map((region) => [region, 0])) as Record<
  (typeof BALANCE_REGIONS)[number],
  number
>;

/** Muscle balance for the chosen period against the previous period of the same length (not for «Livstid»). */
function MuscleBalanceSection({
  loadMuscleStats,
  range,
  compare,
}: {
  loadMuscleStats: (range: PeriodRange) => RangeMuscleStats;
  range: ResolvedDateRange;
  compare: boolean;
}) {
  const { current, previous } = useDbQuery(
    () => ({
      current: muscleBalance(loadMuscleStats(range).counts),
      previous: compare ? muscleBalance(loadMuscleStats(previousDateRange(range)).counts).regions : ZERO_REGIONS,
    }),
    [loadMuscleStats, range, compare],
    TREND_TABLES_WITH_EXERCISES,
  );

  return (
    <View testID="stats-muscle-balance">
      <MuscleBalanceCard current={current.regions} previous={previous} ratios={current} />
    </View>
  );
}

const HEATMAP_PERIODS = ['7d', '30d', '3m'] as const;
type HeatmapPeriod = (typeof HEATMAP_PERIODS)[number];
const SUMMARY_SIZE = 3;

function endOfToday(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
}

function heatmapRange(period: HeatmapPeriod, now: Date): PeriodRange {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  if (period === '7d') from.setDate(from.getDate() - 6);
  else if (period === '30d') from.setDate(from.getDate() - 29);
  // This month and the two previous full months, like «3 mnd» in the shared period picker.
  else return { from: new Date(now.getFullYear(), now.getMonth() - 2, 1), to: endOfToday(now) };
  return { from, to: endOfToday(now) };
}

/** Muscle heatmap with its own 7 days | 30 days | 3 months picker; tapping a muscle lists the exercises that trained it. */
function MuscleHeatmapSection({
  loadMuscleStats,
  now,
}: {
  loadMuscleStats: (range: PeriodRange) => RangeMuscleStats;
  now: Date;
}) {
  const { t, i18n } = useTranslation('stats');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [period, setPeriod] = useState<HeatmapPeriod>('30d');
  const [selected, setSelected] = useState<string | null>(null);
  const number = useMemo(() => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }), [i18n.language]);
  const range = useMemo(() => heatmapRange(period, now), [period, now]);

  // The range travels with its data, so a new period never pairs with the previous period's map.
  const { stats } = useDbQuery(
    () => ({ range, stats: loadMuscleStats(range) }),
    [loadMuscleStats, range],
    TREND_TABLES_WITH_EXERCISES,
  );
  const levels = useMemo(() => heatmapLevels(stats.counts), [stats.counts]);
  // «Lite trent» weighs every muscle on the map, so untrained ones come first; never one already in «Mest trent».
  const { most, least } = useMemo(
    () => summarizeMuscleTraining(stats.counts, MAP_MUSCLE_GROUPS, SUMMARY_SIZE),
    [stats.counts],
  );
  const muscleName = (muscle: string) => t(`muscle.${muscle as MuscleGroup}`, { ns: 'exercises' });
  const summary = (items: { muscle: string }[]) => items.map((m) => muscleName(m.muscle)).join(', ');
  const contributions = selected ? (stats.exercisesByMuscle[selected] ?? []) : [];

  const options = HEATMAP_PERIODS.map((value) => ({ value, label: t(`heatmap.period.${value}`) }));

  return (
    <View style={styles.heatmapSection} testID="stats-heatmap">
      <Text style={styles.chartTitle} accessibilityRole="header">
        {t('heatmap.title')}
      </Text>
      <SegmentedControl
        testID="stats-heatmap-period"
        options={options}
        value={period}
        onChange={(next) => {
          setPeriod(next);
          setSelected(null);
        }}
      />
      <MuscleHeatmapCard levels={levels} onSelectMuscle={setSelected} selectedMuscle={selected} />
      {most.length > 0 ? (
        <View style={styles.summary} testID="stats-heatmap-summary">
          <Text style={styles.sub}>{t('heatmap.most', { muscles: summary(most) })}</Text>
          {least.length > 0 ? <Text style={styles.sub}>{t('heatmap.least', { muscles: summary(least) })}</Text> : null}
        </View>
      ) : null}
      {selected ? (
        <View style={styles.chartCard} testID="stats-heatmap-exercises" accessibilityLiveRegion="polite">
          <Text style={styles.chartTitle} accessibilityRole="header">
            {t('heatmap.exercisesFor', { muscle: muscleName(selected) })}
          </Text>
          {contributions.length === 0 ? <Text style={styles.sub}>{t('heatmap.noExercises')}</Text> : null}
          {contributions.map((c) => (
            <View key={c.exerciseId} style={styles.contribution}>
              <Text style={[styles.name, styles.flex]} numberOfLines={1}>
                {c.name}
              </Text>
              <Text style={styles.sub}>{t('heatmap.sets', { value: number.format(c.effectiveSets) })}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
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
    sections: { gap: 12, marginBottom: 8 },
    heatmapSection: { gap: 10 },
    summary: { gap: 2 },
    contribution: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    periodBar: { flexDirection: 'row', justifyContent: 'flex-end' },
    listControls: { gap: 10, marginTop: 4 },
    search: {
      paddingHorizontal: 14,
      paddingVertical: 11,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      color: colors.text,
      fontSize: 16,
    },
    chips: { gap: 8, alignItems: 'center' },
    chip: {
      height: 34,
      paddingHorizontal: 12,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      justifyContent: 'center',
      alignItems: 'center',
    },
    chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
    chipText: { fontSize: 13, fontWeight: '600', color: colors.text },
    chipTextActive: { color: colors.onPrimary, fontWeight: '700' },
    chartTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
    emptyWrap: {
      marginTop: 12,
    },
  });
