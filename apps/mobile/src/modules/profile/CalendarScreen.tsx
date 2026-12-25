import { SymbolView } from 'expo-symbols';
import type { TFunction } from 'i18next';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { GestureDetector, type PanGestureConfig, usePanGesture } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { useDbQuery } from '@/db/useDbQuery';
import { attempt } from '@/lib/result';
import { notify } from '@/lib/ErrorView';
import { safeBack, safePush } from '@/lib/navigation';
import { usePreferences } from '@/lib/preferences';
import { radius, spacing, useTheme } from '@/lib/theme';
import { SegmentedControl, SPRING } from '@/lib/ui';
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
  buildMonthGrid,
  buildYearWeekMatrix,
  computeWeekStreaks,
  type CalendarWorkout,
  loadCalendarWorkouts,
  localDateKey,
  parseDateKey,
  resolveMonthSwipeDelta,
  summarizeCalendarMonth,
  summarizeCalendarYear,
} from './calendar';
import { DotGrid, wrapFlags } from './dotGrid';
import { MONTH_ROW_HEIGHT, MonthPage } from './MonthPage';

type CalendarZoom = 'month' | 'year' | 'multi';

const RUBBER_BAND_FACTOR = 0.2;
const RUBBER_BAND_MAX_PX = 36;

const EMPTY_WORKOUTS: CalendarWorkout[] = [];
const EMPTY_VIEWS: WorkoutView[] = [];
const WORKOUT_TABLES = ['workouts', 'workout_exercises', 'sets', 'body_measurements'] as const;
const MINI_DOT_COLUMNS = 7;
/** Months span 4–6 week rows; always reserve 6 so the card and stats below never jump when paging. */
const MONTH_VIEW_ROWS = 6;

interface MiniMonthData {
  monthIndex: number;
  name: string;
  rows: readonly (readonly boolean[])[];
}

interface YearMiniMonthsGridProps {
  months: readonly MiniMonthData[];
  textColor: string;
  trainedColor: string;
  restColor: string;
  onSelectMonth: (monthIndex: number) => void;
}

const YearMiniMonthsGrid = memo(function YearMiniMonthsGrid({
  months,
  textColor,
  trainedColor,
  restColor,
  onSelectMonth,
}: YearMiniMonthsGridProps) {
  return (
    <View style={styles.yearGrid}>
      {months.map((m) => (
        <Pressable
          key={m.monthIndex}
          testID={`calendar-mini-month-${m.monthIndex}`}
          accessibilityRole="button"
          onPress={() => onSelectMonth(m.monthIndex)}
          style={({ pressed }) => [styles.miniMonth, pressed && styles.pressed]}
        >
          <Text style={[styles.miniMonthTitle, { color: textColor }]}>{m.name}</Text>
          <DotGrid rows={m.rows} size={9} gap={3} trainedColor={trainedColor} restColor={restColor} restOpacity={0.45} />
        </Pressable>
      ))}
    </View>
  );
});

interface MultiYearBlockData {
  year: number;
  workoutCount: number;
  matrix: readonly (readonly boolean[])[];
}

interface MultiYearBlockProps {
  block: MultiYearBlockData;
  countLabel: string;
  showDivider: boolean;
  borderColor: string;
  textColor: string;
  mutedColor: string;
  trainedColor: string;
  restColor: string;
  onSelectYear: (year: number) => void;
}

const MULTI_CELL_SIZE = 4;
const MULTI_CELL_GAP = 2;
const MULTI_REST_OPACITY = 0.55;

const MultiYearBlock = memo(function MultiYearBlock({
  block,
  countLabel,
  showDivider,
  borderColor,
  textColor,
  mutedColor,
  trainedColor,
  restColor,
  onSelectYear,
}: MultiYearBlockProps) {
  return (
    <Pressable
      testID={`calendar-multi-year-${block.year}`}
      accessibilityRole="button"
      accessibilityLabel={`${block.year}, ${countLabel}`}
      onPress={() => onSelectYear(block.year)}
      style={({ pressed }) => [
        styles.yearBlock,
        showDivider && { borderTopWidth: 1, borderTopColor: borderColor, paddingTop: 12 },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.yearBlockHeader}>
        <Text style={[styles.yearBlockTitle, { color: textColor }]}>{block.year}</Text>
        <Text style={[styles.yearBlockCount, { color: mutedColor }]}>{countLabel}</Text>
      </View>
      <DotGrid
        rows={block.matrix}
        size={MULTI_CELL_SIZE}
        gap={MULTI_CELL_GAP}
        trainedColor={trainedColor}
        restColor={restColor}
        restOpacity={MULTI_REST_OPACITY}
      />
    </Pressable>
  );
});

function formatCompactDuration(totalSeconds: number, t: TFunction<'profile'>): string {
  const totalMinutes = Math.round(totalSeconds / 60);
  if (totalMinutes < 60) return t('calendar.minutes', { count: totalMinutes });
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes > 0 ? t('calendar.hoursMinutes', { hours, minutes }) : t('calendar.hours', { count: hours });
}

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
  const allTrainedKeys = useMemo(
    () => (zoom === 'multi' ? new Set(workouts.map((w) => localDateKey(w.startedAt))) : new Set<string>()),
    [zoom, workouts],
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

  const multiYearStats = useMemo(() => {
    if (zoom !== 'multi') return { total: 0, best: { year: multiYears[0]!, count: 0 } };
    const byYear = new Map<number, number>();
    for (const w of workouts) {
      const y = w.startedAt.getFullYear();
      byYear.set(y, (byYear.get(y) ?? 0) + 1);
    }
    let best = { year: multiYears[0]!, count: byYear.get(multiYears[0]!) ?? 0 };
    for (const [year, count] of byYear) {
      if (count > best.count || (count === best.count && year > best.year)) {
        best = { year, count };
      }
    }
    return { total: workouts.length, best };
  }, [zoom, workouts, multiYears]);

  const multiYearBlocks = useMemo<MultiYearBlockData[]>(() => {
    if (zoom !== 'multi') return [];
    const countsByYear = new Map<number, number>();
    for (const w of workouts) {
      const y = w.startedAt.getFullYear();
      countsByYear.set(y, (countsByYear.get(y) ?? 0) + 1);
    }
    return multiYears.map((yr) => ({
      year: yr,
      workoutCount: countsByYear.get(yr) ?? 0,
      matrix: buildYearWeekMatrix(allTrainedKeys, yr),
    }));
  }, [zoom, workouts, multiYears, allTrainedKeys]);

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

  const shortMonthNames = useMemo(() => {
    if (zoom === 'month') return [];
    const fmt = new Intl.DateTimeFormat(i18n.language, { month: 'short' });
    return Array.from({ length: 12 }, (_, m) => {
      const s = fmt.format(new Date(2026, m, 1)).replace(/\.$/, '');
      return s.charAt(0).toUpperCase() + s.slice(1);
    });
  }, [zoom, i18n.language]);

  const yearMiniMonths = useMemo<MiniMonthData[]>(
    () =>
      zoom !== 'year' ? [] : shortMonthNames.map((name, mIdx) => {
        const daysCount = new Date(cursorYear, mIdx + 1, 0).getDate();
        const flags = Array.from({ length: daysCount }, (_, dIdx) =>
          yearSummary.trainedDateKeys.has(localDateKey(new Date(cursorYear, mIdx, dIdx + 1))),
        );
        return { monthIndex: mIdx, name, rows: wrapFlags(flags, MINI_DOT_COLUMNS) };
      }),
    [zoom, shortMonthNames, cursorYear, yearSummary.trainedDateKeys],
  );

  const weekdayLabels = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(i18n.language, { weekday: 'short' });
    // 2026-01-05 is a Monday.
    return Array.from({ length: 7 }, (_, i) => {
      const s = fmt.format(new Date(2026, 0, 5 + i)).replace(/\.$/, '');
      return s.charAt(0).toUpperCase() + s.slice(1, 3);
    });
  }, [i18n.language]);

  // Month pager: the three months around the open one sit side by side at fixed positions
  // (left = relative month index × width). Pan tracking and spring settling run directly on
  // the UI thread in pixel coordinates so swiping follows the finger 1:1 with zero title lag.
  const [anchorIndex] = useState(monthIndex);
  const openRel = monthIndex - anchorIndex;
  const maxRel = todayMonthIndex - anchorIndex;
  const { width: windowWidth } = useWindowDimensions();
  const [pagerWidth, setPagerWidth] = useState(() =>
    Math.max(0, Math.round(windowWidth - (spacing.screen + spacing.card + 1) * 2)),
  );
  // Mount only the visible month on frame 1 (~67% fewer native views and SVGs before the
  // push animation starts), then mount the off-screen prev/next pages one frame later.
  const [neighborsReady, setNeighborsReady] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setNeighborsReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const trackX = useSharedValue(-openRel * pagerWidth);
  const dragStartX = useSharedValue(0);
  const draggingSV = useSharedValue(false);
  const openRelSV = useSharedValue(openRel);
  const maxRelSV = useSharedValue(maxRel);
  const widthSV = useSharedValue(pagerWidth);
  const previewSV = useSharedValue<-1 | 0 | 1>(0);

  // The month a swipe last committed: the track is already on its way there (or past it).
  const swipedRelRef = useRef<number | null>(null);

  // Arrow buttons and zoom jumps move the open month; follow it unless a swipe already did.
  useLayoutEffect(() => {
    maxRelSV.set(maxRel);
    // A new swipe may have moved the track on before this commit rendered; do not pull it back.
    if (swipedRelRef.current === openRel) return;
    swipedRelRef.current = null;
    const prevRel = openRelSV.get();
    if (prevRel === openRel) return;
    const distance = Math.abs(openRel - prevRel);
    openRelSV.set(openRel);
    const w = widthSV.get();
    if (w > 0) {
      trackX.set(distance === 1 ? withSpring(-openRel * w, SPRING) : -openRel * w);
    }
  }, [openRel, maxRel, maxRelSV, openRelSV, trackX, widthSV]);

  const monthPages = useMemo(
    () =>
      (neighborsReady ? ([-1, 0, 1] as const) : ([0] as const)).map((offset) => {
        const date = new Date(cursorYear, cursorMonth + offset, 1);
        return {
          offset,
          index: monthIndex + offset,
          year: date.getFullYear(),
          month: date.getMonth(),
          grid: buildMonthGrid(date.getFullYear(), date.getMonth()),
          trainedDays: summarizeCalendarMonth(workouts, date.getFullYear(), date.getMonth()).trainedDays,
        };
      }),
    [neighborsReady, workouts, cursorYear, cursorMonth, monthIndex],
  );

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

  // Reads the latest target instead of taking it as an argument: a newer swipe or arrow press
  // may have moved on while this call was waiting for the JS thread.
  const commitSwipe = useCallback(() => {
    const rel = openRelSV.get();
    swipedRelRef.current = rel;
    const targetIndex = anchorIndex + rel;
    setPreviewDelta(0);
    setCursorYear(Math.floor(targetIndex / 12));
    setCursorMonth(((targetIndex % 12) + 12) % 12);
    setSelectedDay(null);
  }, [anchorIndex, openRelSV]);

  const handlePagerLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > 0 && w !== pagerWidth) {
      widthSV.set(w);
      trackX.set(-openRelSV.get() * w);
      setPagerWidth(w);
    }
    if (w > 0 && !neighborsReady) setNeighborsReady(true);
  };

  const handlePressDay = useCallback((day: number) => {
    setSelectedDay((curr) => (curr === day ? null : day));
  }, []);

  const dayLabelFor = useCallback(
    (day: number, trained: boolean) => `${day} ${monthTitle}, ${trained ? t('calendar.trained') : t('calendar.restDay')}`,
    [monthTitle, t],
  );

  const monthTrackStyle = useAnimatedStyle(() => {
    'worklet';
    return { transform: [{ translateX: trackX.get() }] };
  });

  const monthPanConfig = useMemo<PanGestureConfig>(
    () => ({
      activeOffsetX: [-12, 12],
      failOffsetY: [-15, 15],
      onActivate: () => {
        'worklet';
        // Grab the track where it is, also in the middle of a spring.
        cancelAnimation(trackX);
        draggingSV.set(true);
        dragStartX.set(trackX.get());
      },
      onUpdate: (e) => {
        'worklet';
        const w = widthSV.get() > 0 ? widthSV.get() : 300;
        const curRel = openRelSV.get();
        const curMaxRel = maxRelSV.get();
        const anchorX = -curRel * w;
        const baseX = draggingSV.get() ? dragStartX.get() : anchorX;
        const rawX = baseX + e.translationX;
        const futureBoundX = -curMaxRel * w;
        let nextX: number;
        if (rawX < futureBoundX) {
          nextX = futureBoundX + Math.max(-RUBBER_BAND_MAX_PX, (rawX - futureBoundX) * RUBBER_BAND_FACTOR);
        } else {
          const minX = Math.max(futureBoundX, -(curRel + 1) * w);
          const maxX = -(curRel - 1) * w;
          nextX = Math.min(maxX, Math.max(minX, rawX));
        }
        trackX.set(nextX);

        const diffX = nextX - anchorX;
        const nextPreview: -1 | 0 | 1 =
          diffX >= w * 0.5 ? -1 : diffX <= -w * 0.5 && curRel < curMaxRel ? 1 : 0;
        if (nextPreview !== previewSV.get()) {
          previewSV.set(nextPreview);
          scheduleOnRN(setPreviewDelta, nextPreview);
        }
      },
      onDeactivate: (e) => {
        'worklet';
        draggingSV.set(false);
        const w = widthSV.get() > 0 ? widthSV.get() : 300;
        const curRel = openRelSV.get();
        const curMaxRel = maxRelSV.get();
        const delta = e.canceled ? 0 : resolveMonthSwipeDelta(e.translationX, e.velocityX, w);
        const canStep = delta !== 0 && !(delta > 0 && curRel >= curMaxRel);
        const targetRel = canStep ? Math.min(curMaxRel, curRel + delta) : curRel;
        const targetX = -targetRel * w;

        openRelSV.set(targetRel);
        previewSV.set(0);
        trackX.set(
          withSpring(targetX, {
            ...SPRING,
            velocity: e.velocityX,
          }),
        );
        // A swipe that stays on the month keeps the selected day.
        if (targetRel === curRel) scheduleOnRN(setPreviewDelta, 0);
        else scheduleOnRN(commitSwipe);
      },
    }),
    [commitSwipe, dragStartX, draggingSV, maxRelSV, openRelSV, previewSV, trackX, widthSV],
  );

  const monthSwipeGesture = usePanGesture(monthPanConfig);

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

  const dynamicStats = useMemo(() => {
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
      { value: String(multiYearStats.total), label: t('calendar.stats.totalWorkouts'), accent: true },
      {
        value: multiYearStats.best.count > 0 ? `${multiYearStats.best.year} (${multiYearStats.best.count})` : '–',
        label: t('calendar.stats.bestYear'),
      },
      { value: t('calendar.stats.weeksValue', { count: allStreaks.currentStreakWeeks }), label: t('calendar.stats.currentStreak') },
      { value: t('calendar.stats.weeksValue', { count: allStreaks.bestStreakWeeks }), label: t('calendar.stats.bestStreak') },
    ];
  }, [zoom, monthSummary, yearSummary, multiYearStats, allStreaks, cursorYear, weightUnit, i18n.language, t]);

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
            <>
              <View style={styles.navRow}>
                <Pressable
                  testID="calendar-prev-month"
                  accessibilityRole="button"
                  accessibilityLabel={t('calendar.prevMonth')}
                  onPress={() => stepMonth(-1)}
                  style={({ pressed }) => [
                    styles.navButton,
                    { backgroundColor: colors.neutral },
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.navArrow, { color: colors.text }]}>‹</Text>
                </Pressable>
                <View style={styles.navCenter}>
                  <Text style={[styles.navTitle, { color: colors.text }]} testID="calendar-month-title">
                    {monthTitle}
                  </Text>
                  <Text style={[styles.navSubtitle, { color: colors.textMuted }]}>
                    {t('calendar.monthSubtitle', {
                      count: displayedMonthSummary.workoutCount,
                      duration: formatCompactDuration(displayedMonthSummary.totalDurationS, t),
                    })}
                  </Text>
                </View>
                <Pressable
                  testID="calendar-next-month"
                  accessibilityRole="button"
                  accessibilityLabel={t('calendar.nextMonth')}
                  disabled={isCurrentMonth}
                  onPress={() => stepMonth(1)}
                  style={({ pressed }) => [
                    styles.navButton,
                    { backgroundColor: colors.neutral, opacity: isCurrentMonth ? 0.35 : 1 },
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.navArrow, { color: colors.text }]}>›</Text>
                </Pressable>
              </View>

              <View style={styles.weekdayRow}>
                {weekdayLabels.map((lbl) => (
                  <Text key={lbl} style={[styles.weekdayText, { color: colors.textMuted }]}>
                    {lbl}
                  </Text>
                ))}
              </View>

              <GestureDetector gesture={monthSwipeGesture}>
                <View
                  style={[styles.monthViewport, { height: MONTH_VIEW_ROWS * MONTH_ROW_HEIGHT }]}
                  onLayout={handlePagerLayout}
                  testID="calendar-month-swipe-area"
                >
                  <Animated.View style={[styles.monthPagerTrack, monthTrackStyle]}>
                    {monthPages.map((page) => (
                      <View
                        key={page.index}
                        style={[styles.monthPagePos, { left: (page.index - anchorIndex) * pagerWidth }]}
                      >
                        <MonthPage
                          width={pagerWidth}
                          grid={page.grid}
                          trainedDays={page.trainedDays}
                          selectedDay={page.offset === 0 ? selectedDay : null}
                          todayDay={
                            page.year === today.getFullYear() && page.month === today.getMonth() ? today.getDate() : null
                          }
                          primaryColor={colors.primary}
                          textColor={colors.text}
                          onPrimaryColor={colors.onPrimary}
                          onPressDay={page.offset === 0 ? handlePressDay : undefined}
                          labelFor={dayLabelFor}
                          testID={
                            page.offset === 0
                              ? undefined
                              : page.offset < 0
                                ? 'calendar-prev-month-page'
                                : 'calendar-next-month-page'
                          }
                        />
                      </View>
                    ))}
                  </Animated.View>
                </View>
              </GestureDetector>
            </>
          ) : zoom === 'year' ? (
            <>
              <View style={styles.navRow}>
                <Pressable
                  testID="calendar-prev-year"
                  accessibilityRole="button"
                  accessibilityLabel={t('calendar.prevYear')}
                  onPress={() => stepYear(-1)}
                  style={({ pressed }) => [
                    styles.navButton,
                    { backgroundColor: colors.neutral },
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.navArrow, { color: colors.text }]}>‹</Text>
                </Pressable>
                <View style={styles.navCenter}>
                  <Text style={[styles.navTitle, { color: colors.text }]} testID="calendar-year-title">
                    {cursorYear}
                  </Text>
                  <Text style={[styles.navSubtitle, { color: colors.textMuted }]}>
                    {t('calendar.yearHint')}
                  </Text>
                </View>
                <Pressable
                  testID="calendar-next-year"
                  accessibilityRole="button"
                  accessibilityLabel={t('calendar.nextYear')}
                  disabled={isCurrentYear}
                  onPress={() => stepYear(1)}
                  style={({ pressed }) => [
                    styles.navButton,
                    { backgroundColor: colors.neutral, opacity: isCurrentYear ? 0.35 : 1 },
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.navArrow, { color: colors.text }]}>›</Text>
                </Pressable>
              </View>

              <YearMiniMonthsGrid
                months={yearMiniMonths}
                textColor={colors.text}
                trainedColor={colors.primary}
                restColor={colors.neutral}
                onSelectMonth={(mIdx) => {
                  moveTo(cursorYear, mIdx);
                  setZoom('month');
                }}
              />
            </>
          ) : (
            <View style={styles.multiContainer} testID="calendar-multi-view">
              <View style={styles.multiHeader}>
                <Text style={[styles.navTitle, { color: colors.text }]}>
                  {`${multiYears[multiYears.length - 1]} – ${multiYears[0]}`}
                </Text>
                <View style={styles.legendRow}>
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: colors.primary }]} />
                    <Text style={[styles.legendText, { color: colors.textMuted }]}>{t('calendar.trained')}</Text>
                  </View>
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: colors.neutral, opacity: MULTI_REST_OPACITY }]} />
                    <Text style={[styles.legendText, { color: colors.textMuted }]}>{t('calendar.restDay')}</Text>
                  </View>
                </View>
              </View>

              <View style={styles.monthLettersRow} testID="calendar-multi-month-letters">
                {shortMonthNames.map((name, idx) => (
                  <Text key={idx} style={[styles.monthLetter, { color: colors.textMuted }]}>
                    {name.charAt(0)}
                  </Text>
                ))}
              </View>

              {multiYearBlocks.map((block, index) => (
                <MultiYearBlock
                  key={block.year}
                  block={block}
                  countLabel={t('calendar.workoutCount', { count: block.workoutCount })}
                  showDivider={index > 0}
                  borderColor={colors.border}
                  textColor={colors.text}
                  mutedColor={colors.textMuted}
                  trainedColor={colors.primary}
                  restColor={colors.neutral}
                  onSelectYear={(yr) => {
                    moveTo(yr, cursorMonth);
                    setZoom('year');
                  }}
                />
              ))}
            </View>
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
          <View
            style={[styles.statsCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
            testID="calendar-stats-card"
          >
            {dynamicStats.map((item) => (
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
  weekdayRow: { flexDirection: 'row', paddingTop: 4 },
  weekdayText: { flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '600' },
  monthViewport: { overflow: 'hidden' },
  monthPagerTrack: { flex: 1 },
  monthPagePos: { position: 'absolute', top: 0 },
  dayCell: { width: '14.2857%', height: 42, alignItems: 'center', justifyContent: 'center' },
  dayCircle: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontSize: 13, fontWeight: '500', fontVariant: ['tabular-nums'] },
  dayTextBold: { fontWeight: '700' },
  yearGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: 4 },
  miniMonth: { width: '31.5%', padding: 6, gap: 5 },
  miniMonthTitle: { fontSize: 11, fontWeight: '700' },
  multiContainer: { gap: 14 },
  multiHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  legendRow: { flexDirection: 'row', gap: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11, fontWeight: '600' },
  monthLettersRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 1 },
  monthLetter: { fontSize: 10, fontWeight: '600', textAlign: 'center', flex: 1 },
  yearBlock: { gap: 8 },
  yearBlockHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  yearBlockTitle: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  yearBlockCount: { fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  dayWorkoutsSection: { gap: 10 },
  dayWorkoutsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 },
  dayWorkoutsTitle: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  clearSelection: { fontSize: 12, fontWeight: '700' },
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
  pressed: { opacity: 0.8 },
});
