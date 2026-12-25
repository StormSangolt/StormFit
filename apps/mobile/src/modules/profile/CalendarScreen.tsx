/** The training calendar screen: picks month, year or multi-year view and shows stats or the open day's workouts. */
import { SymbolView } from 'expo-symbols';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useDbQuery } from '@/db/useDbQuery';
import { attempt } from '@/lib/result';
import { notify } from '@/lib/ErrorView';
import { safeBack, safePush } from '@/lib/navigation';
import { usePreferences } from '@/lib/preferences';
import { radius, spacing, useTheme } from '@/lib/theme';
import { SegmentedControl } from '@/lib/ui';
import { useToday } from '@/lib/useToday';
import { formatVolume } from '@/lib/weight';
import { useAuth } from '@/modules/auth';
import {
  deleteWorkout,
  getWorkoutViews,
  type RepositoryDeps,
  WORKOUT_ERRORS,
  WorkoutHistoryCard,
  type WorkoutView,
} from '@/modules/workout';

import {
  type CalendarWorkout,
  computeWeekStreaks,
  countWorkoutsByYear,
  loadCalendarWorkouts,
  parseDateKey,
  summarizeCalendarMonth,
  summarizeCalendarYear,
} from './calendar';
import { formatCompactDuration } from './calendarFormat';
import { CalendarMonthView } from './CalendarMonthView';
import { CalendarMultiYearView } from './CalendarMultiYearView';
import { type CalendarStat, CalendarStatsCard } from './CalendarStatsCard';
import { CalendarYearView } from './CalendarYearView';
import { useMonthPager } from './useMonthPager';

type CalendarZoom = 'month' | 'year' | 'multi';

const EMPTY_WORKOUTS: CalendarWorkout[] = [];
const EMPTY_VIEWS: WorkoutView[] = [];
const WORKOUT_TABLES = ['workouts', 'workout_exercises', 'sets', 'body_measurements'] as const;

interface CalendarScreenProps {
  deps: RepositoryDeps;
  /** YYYY-MM-DD to open with: that month with the day selected. */
  initialDate?: string;
  /** Optional clock override for deterministic tests. */
  today?: Date;
}

/**
 * Training calendar (`/calendar`, #119): seamless zoom between Month, Year (3×4 Hevy-style)
 * and Multi-year (52-week dots), with a dynamic 2×2 stats card and day-level workout inspection.
 * Works 100% offline from local SQLite.
 */
export function CalendarScreen({ deps, initialDate, today: todayProp }: CalendarScreenProps) {
  const { t, i18n } = useTranslation('profile');
  const { session } = useAuth();
  const { colors } = useTheme();
  const { weightUnit } = usePreferences().preferences;
  const userId = session?.user.id;

  const today = useToday(todayProp, deps.now);
  const [zoom, setZoom] = useState<CalendarZoom>('month');
  const [openedOn] = useState(() => parseDateKey(initialDate));
  const [cursorYear, setCursorYear] = useState((openedOn ?? today).getFullYear());
  const [cursorMonth, setCursorMonth] = useState((openedOn ?? today).getMonth());
  const [previewDelta, setPreviewDelta] = useState<-1 | 0 | 1>(0);
  const [selectedDay, setSelectedDay] = useState<number | null>(openedOn?.getDate() ?? null);

  const workouts = useDbQuery(
    () => (userId ? loadCalendarWorkouts(deps.db, userId) : EMPTY_WORKOUTS),
    [userId],
    WORKOUT_TABLES,
  );

  const monthSummary = useMemo(
    () => summarizeCalendarMonth(workouts, cursorYear, cursorMonth),
    [workouts, cursorYear, cursorMonth],
  );
  const yearSummary = useMemo(
    () => summarizeCalendarYear(zoom === 'year' ? workouts : EMPTY_WORKOUTS, cursorYear, today),
    [zoom, workouts, cursorYear, today],
  );
  const allStreaks = useMemo(
    () => (zoom === 'multi' ? computeWeekStreaks(workouts, today) : { currentStreakWeeks: 0, bestStreakWeeks: 0 }),
    [zoom, workouts, today],
  );
  const selectedDayIds = useMemo(
    () => (selectedDay !== null ? (monthSummary.workoutsByDay.get(selectedDay) ?? []).map((w) => w.id) : []),
    [monthSummary, selectedDay],
  );
  // Full workouts (exercises and sets) are read only for the day that is open.
  const selectedDayWorkouts = useDbQuery(
    () => (selectedDayIds.length > 0 ? getWorkoutViews(deps.db, selectedDayIds) : EMPTY_VIEWS),
    [selectedDayIds],
    WORKOUT_TABLES,
  );

  const multiYears = useMemo(() => {
    const base = today.getFullYear();
    return [base, base - 1, base - 2];
  }, [today]);

  const yearCounts = useMemo(
    () => countWorkoutsByYear(zoom === 'multi' ? workouts : EMPTY_WORKOUTS, today.getFullYear()),
    [zoom, workouts, today],
  );

  const todayMonthIndex = today.getFullYear() * 12 + today.getMonth();
  const monthIndex = cursorYear * 12 + cursorMonth;
  const displayedMonthIndex = Math.min(todayMonthIndex, monthIndex + previewDelta);
  const displayedMonthDate = useMemo(
    () => new Date(Math.floor(displayedMonthIndex / 12), ((displayedMonthIndex % 12) + 12) % 12, 1),
    [displayedMonthIndex],
  );
  const displayedMonthSummary = useMemo(
    () =>
      previewDelta === 0
        ? monthSummary
        : summarizeCalendarMonth(workouts, displayedMonthDate.getFullYear(), displayedMonthDate.getMonth()),
    [previewDelta, monthSummary, workouts, displayedMonthDate],
  );

  const monthTitle = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(i18n.language, { month: 'long', year: 'numeric' });
    const raw = fmt.format(displayedMonthDate);
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }, [displayedMonthDate, i18n.language]);

  const handleSwipeCommit = useCallback((targetIndex: number) => {
    setPreviewDelta(0);
    setCursorYear(Math.floor(targetIndex / 12));
    setCursorMonth(((targetIndex % 12) + 12) % 12);
    setSelectedDay(null);
  }, []);
  // Lives here, not in the month view, so the pager keeps its place when the zoom changes.
  const pager = useMonthPager({
    monthIndex,
    todayMonthIndex,
    onPreview: setPreviewDelta,
    onCommit: handleSwipeCommit,
  });

  const isCurrentMonth =
    cursorYear > today.getFullYear() || (cursorYear === today.getFullYear() && cursorMonth >= today.getMonth());

  const stepMonth = (delta: number) => {
    if (delta > 0 && isCurrentMonth) return;
    const next = new Date(cursorYear, cursorMonth + delta, 1);
    const todayMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const clamped = next.getTime() > todayMonth.getTime() ? todayMonth : next;
    setPreviewDelta(0);
    setCursorYear(clamped.getFullYear());
    setCursorMonth(clamped.getMonth());
    setSelectedDay(null);
  };

  const handlePressDay = useCallback((day: number) => {
    setSelectedDay((curr) => (curr === day ? null : day));
  }, []);

  // Months after the current one are never opened, so the title, the grid and the stats always agree (#258).
  const moveTo = (year: number, month: number) => {
    const index = Math.min(todayMonthIndex, year * 12 + month);
    setCursorYear(Math.floor(index / 12));
    setCursorMonth(index % 12);
    setSelectedDay(null);
  };

  const stepYear = (delta: number) => moveTo(cursorYear + delta, cursorMonth);

  const removeWorkout = (workoutId: string) => {
    if (!userId) return;
    const result = attempt(() => deleteWorkout(deps, userId, workoutId), WORKOUT_ERRORS.saveFailed, {
      flow: 'workout',
      operation: 'delete',
    });
    if (!result.ok) notify(t('error.withCode', { ns: 'common', code: result.code }));
  };

  const zoomOptions: { value: CalendarZoom; label: string }[] = [
    { value: 'month', label: t('calendar.zoom.month') },
    { value: 'year', label: t('calendar.zoom.year') },
    { value: 'multi', label: t('calendar.zoom.multi') },
  ];

  const dynamicStats = useMemo<CalendarStat[]>(() => {
    if (zoom === 'month') {
      return [
        { value: String(monthSummary.workoutCount), label: t('calendar.stats.monthWorkouts'), accent: true },
        { value: formatCompactDuration(monthSummary.totalDurationS, t), label: t('calendar.stats.totalTime') },
        { value: formatVolume(monthSummary.totalVolumeKg, weightUnit, i18n.language), label: t('calendar.stats.volume') },
        { value: formatCompactDuration(monthSummary.avgDurationS, t), label: t('calendar.stats.avgWorkout') },
      ];
    }
    if (zoom === 'year') {
      const avgFmt = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(yearSummary.avgPerWeek);
      return [
        { value: String(yearSummary.workoutCount), label: t('calendar.stats.yearWorkouts', { year: cursorYear }), accent: true },
        { value: formatCompactDuration(yearSummary.totalDurationS, t), label: t('calendar.stats.totalTime') },
        { value: t('calendar.stats.perWeekValue', { count: avgFmt }), label: t('calendar.stats.avgPerWeek') },
        { value: t('calendar.stats.weeksValue', { count: yearSummary.bestStreakWeeks }), label: t('calendar.stats.bestStreak') },
      ];
    }
    return [
      { value: String(workouts.length), label: t('calendar.stats.totalWorkouts'), accent: true },
      {
        value: yearCounts.best.count > 0 ? `${yearCounts.best.year} (${yearCounts.best.count})` : '–',
        label: t('calendar.stats.bestYear'),
      },
      { value: t('calendar.stats.weeksValue', { count: allStreaks.currentStreakWeeks }), label: t('calendar.stats.currentStreak') },
      { value: t('calendar.stats.weeksValue', { count: allStreaks.bestStreakWeeks }), label: t('calendar.stats.bestStreak') },
    ];
  }, [zoom, monthSummary, yearSummary, workouts.length, yearCounts, allStreaks, cursorYear, weightUnit, i18n.language, t]);

  const isCurrentYear = cursorYear >= today.getFullYear();

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <View style={[styles.topBar, { borderBottomColor: colors.border }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('settings.back')}
          onPress={() => safeBack()}
          hitSlop={10}
          style={({ pressed }) => [
            styles.backButton,
            { backgroundColor: colors.surface, borderColor: colors.border },
            pressed && styles.pressed,
          ]}
        >
          <SymbolView
            name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }}
            tintColor={colors.text}
            size={18}
          />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>{t('calendar.title')}</Text>
        <View style={styles.zoomWrap}>
          <SegmentedControl
            testID="calendar-zoom-control"
            options={zoomOptions}
            value={zoom}
            onChange={(next) => {
              setZoom(next);
              setSelectedDay(null);
            }}
          />
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.calendarCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {zoom === 'month' ? (
            <CalendarMonthView
              workouts={workouts}
              year={cursorYear}
              month={cursorMonth}
              today={today}
              selectedDay={selectedDay}
              pager={pager}
              monthTitle={monthTitle}
              summary={displayedMonthSummary}
              isCurrentMonth={isCurrentMonth}
              onStepMonth={stepMonth}
              onPressDay={handlePressDay}
            />
          ) : zoom === 'year' ? (
            <CalendarYearView
              year={cursorYear}
              trainedDateKeys={yearSummary.trainedDateKeys}
              isCurrentYear={isCurrentYear}
              onStepYear={stepYear}
              onSelectMonth={(month) => {
                moveTo(cursorYear, month);
                setZoom('month');
              }}
            />
          ) : (
            <CalendarMultiYearView
              workouts={workouts}
              years={multiYears}
              countsByYear={yearCounts.countsByYear}
              onSelectYear={(year) => {
                moveTo(year, cursorMonth);
                setZoom('year');
              }}
            />
          )}
        </View>

        {zoom === 'month' && selectedDay !== null && selectedDayWorkouts.length > 0 ? (
          <View style={styles.dayWorkoutsSection} testID="calendar-selected-day-workouts">
            <View style={styles.dayWorkoutsHeader}>
              <Text style={[styles.dayWorkoutsTitle, { color: colors.textMuted }]}>
                {`${selectedDay}. ${monthTitle}`}
              </Text>
              <Pressable onPress={() => setSelectedDay(null)} accessibilityRole="button">
                <Text style={[styles.clearSelection, { color: colors.primary }]}>{t('calendar.showStats')}</Text>
              </Pressable>
            </View>
            {selectedDayWorkouts.map((w) => (
              <WorkoutHistoryCard
                key={w.id}
                workout={w}
                onPress={(id) => safePush({ pathname: '/workout/[id]', params: { id } })}
                onDelete={removeWorkout}
              />
            ))}
          </View>
        ) : (
          <CalendarStatsCard stats={dynamicStats} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: spacing.screen,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  zoomWrap: { flex: 1 },
  content: { padding: spacing.screen, gap: 16, paddingBottom: 32 },
  calendarCard: {
    padding: spacing.card,
    borderRadius: radius.xl,
    borderWidth: 1,
    gap: 12,
  },
  dayWorkoutsSection: { gap: 10 },
  dayWorkoutsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 },
  dayWorkoutsTitle: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  clearSelection: { fontSize: 12, fontWeight: '700' },
  pressed: { opacity: 0.8 },
});
