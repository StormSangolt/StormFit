/** Month view of the calendar: title row, weekday names and the swipeable month pages. */
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';

import { useTheme } from '@/lib/theme';
import { Text } from '@/lib/ui';
import type { MonthPager } from '@/lib/ui';

import { buildMonthGrid, type CalendarWorkout, type MonthCalendarSummary, summarizeCalendarMonth } from './calendar';
import { formatCompactDuration } from './calendarFormat';
import { CalendarNav } from './CalendarNav';
import { MONTH_ROW_HEIGHT, MonthPage } from './MonthPage';

/** Months span 4–6 week rows; always reserve 6 so the card and stats below never jump when paging. */
const MONTH_VIEW_ROWS = 6;

interface CalendarMonthViewProps {
  workouts: readonly CalendarWorkout[];
  /** The open month. */
  year: number;
  month: number;
  today: Date;
  selectedDay: number | null;
  pager: MonthPager;
  /** Title and summary of the month shown, which follows the finger during a swipe. */
  monthTitle: string;
  summary: MonthCalendarSummary;
  isCurrentMonth: boolean;
  onStepMonth: (delta: number) => void;
  onPressDay: (day: number) => void;
}

export function CalendarMonthView({
  workouts,
  year,
  month,
  today,
  selectedDay,
  pager,
  monthTitle,
  summary,
  isCurrentMonth,
  onStepMonth,
  onPressDay,
}: CalendarMonthViewProps) {
  const { t, i18n } = useTranslation('profile');
  const { colors } = useTheme();
  const { neighborsReady } = pager;
  const monthIndex = year * 12 + month;

  const weekdayLabels = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(i18n.language, { weekday: 'short' });
    // 2026-01-05 is a Monday.
    return Array.from({ length: 7 }, (_, i) => {
      const s = fmt.format(new Date(2026, 0, 5 + i)).replace(/\.$/, '');
      return s.charAt(0).toUpperCase() + s.slice(1, 3);
    });
  }, [i18n.language]);

  const monthPages = useMemo(
    () =>
      (neighborsReady ? ([-1, 0, 1] as const) : ([0] as const)).map((offset) => {
        const date = new Date(year, month + offset, 1);
        return {
          offset,
          index: monthIndex + offset,
          year: date.getFullYear(),
          month: date.getMonth(),
          grid: buildMonthGrid(date.getFullYear(), date.getMonth()),
          trainedDays: summarizeCalendarMonth(workouts, date.getFullYear(), date.getMonth()).trainedDays,
        };
      }),
    [neighborsReady, workouts, year, month, monthIndex],
  );

  const dayLabelFor = useCallback(
    (day: number, trained: boolean) => `${day} ${monthTitle}, ${trained ? t('calendar.trained') : t('calendar.restDay')}`,
    [monthTitle, t],
  );

  return (
    <>
      <CalendarNav
        title={monthTitle}
        titleTestID="calendar-month-title"
        subtitle={t('calendar.monthSubtitle', {
          count: summary.workoutCount,
          duration: formatCompactDuration(summary.totalDurationS, t),
        })}
        previous={{ testID: 'calendar-prev-month', label: t('calendar.prevMonth'), onPress: () => onStepMonth(-1) }}
        next={{
          testID: 'calendar-next-month',
          label: t('calendar.nextMonth'),
          onPress: () => onStepMonth(1),
          disabled: isCurrentMonth,
        }}
      />

      <View style={styles.weekdayRow}>
        {weekdayLabels.map((lbl) => (
          <Text key={lbl} style={[styles.weekdayText, { color: colors.textMuted }]}>
            {lbl}
          </Text>
        ))}
      </View>

      <GestureDetector gesture={pager.monthSwipeGesture}>
        <View
          style={[styles.monthViewport, { height: MONTH_VIEW_ROWS * MONTH_ROW_HEIGHT }]}
          onLayout={pager.handlePagerLayout}
          testID="calendar-month-swipe-area"
        >
          <Animated.View style={[styles.monthPagerTrack, pager.monthTrackStyle]}>
            {monthPages.map((page) => (
              <View
                key={page.index}
                style={[styles.monthPagePos, { left: (page.index - pager.anchorIndex) * pager.pagerWidth }]}
              >
                <MonthPage
                  width={pager.pagerWidth}
                  grid={page.grid}
                  trainedDays={page.trainedDays}
                  selectedDay={page.offset === 0 ? selectedDay : null}
                  todayDay={
                    page.year === today.getFullYear() && page.month === today.getMonth() ? today.getDate() : null
                  }
                  primaryColor={colors.primary}
                  textColor={colors.text}
                  onPrimaryColor={colors.onPrimary}
                  onPressDay={page.offset === 0 ? onPressDay : undefined}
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
  );
}

const styles = StyleSheet.create({
  weekdayRow: { flexDirection: 'row', paddingTop: 4 },
  weekdayText: { flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '600' },
  monthViewport: { overflow: 'hidden' },
  monthPagerTrack: { flex: 1 },
  monthPagePos: { position: 'absolute', top: 0 },
});
