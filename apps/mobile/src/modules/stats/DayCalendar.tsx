/** Calendar for choosing one day: dots on days with a workout, and a month overview behind the title (#109). */
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { buildMonthGrid, localDateKey, monthWeeks } from '@/lib/monthGrid';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { useMonthPager } from '@/lib/ui';

import { useCrossFade } from './useCrossFade';

const COLUMNS = 7;
const ROW_HEIGHT = 44;
/** Months span 4–6 weeks; always room for 6 so nothing jumps when the month changes. */
const ROWS = 6;

interface Props {
  value: Date;
  /** First and last day that can be chosen; no minimum when left out. */
  minimumDate?: Date;
  maximumDate: Date;
  /** Start times of finished workouts, for the dots and the count per month. Left out: neither is shown. */
  workoutDates?: readonly Date[];
  onPick: (day: Date) => void;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const monthNumber = (date: Date) => date.getFullYear() * 12 + date.getMonth();

export function DayCalendar({ value, minimumDate, maximumDate, workoutDates, onPick }: Props) {
  const { t, i18n } = useTranslation('stats');
  const { colors } = useTheme();
  const crossFade = useCrossFade();
  const styles = useMemo(() => createStyles(colors), [colors]);
  /** Shown month as year × 12 + month, so stepping never has to handle the turn of the year. */
  const [shown, setShown] = useState(() => monthNumber(value));
  const [choosingMonth, setChoosingMonth] = useState(false);
  const year = Math.floor(shown / 12);
  const firstMonth = minimumDate ? monthNumber(minimumDate) : -Infinity;
  const lastMonth = monthNumber(maximumDate);
  /** The month the finger is over during a swipe, relative to the shown one; the title follows it. */
  const [preview, setPreview] = useState<-1 | 0 | 1>(0);
  const show = useCallback((next: number) => {
    setPreview(0);
    setShown(next);
  }, []);
  const pager = useMonthPager({
    monthIndex: shown,
    firstMonthIndex: firstMonth,
    lastMonthIndex: lastMonth,
    sideSpace: spacing.screen,
    onPreview: setPreview,
    onCommit: show,
  });
  const titleMonth = shown + preview;

  const format = useMemo(() => {
    const make = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(i18n.language, options);
    return {
      title: make({ month: 'long', year: 'numeric' }),
      month: make({ month: 'short' }),
      weekday: make({ weekday: 'short' }),
      day: make({ dateStyle: 'full' }),
    };
  }, [i18n.language]);

  const { days, perMonth } = useMemo(() => {
    const counts = new Map<number, number>();
    for (const date of workoutDates ?? []) counts.set(monthNumber(date), (counts.get(monthNumber(date)) ?? 0) + 1);
    return { days: new Set((workoutDates ?? []).map(localDateKey)), perMonth: counts };
  }, [workoutDates]);

  const step = choosingMonth ? 12 : 1;
  const canGoBack = choosingMonth ? (year - 1) * 12 + 11 >= firstMonth : shown > firstMonth;
  const canGoOn = choosingMonth ? (year + 1) * 12 <= lastMonth : shown < lastMonth;
  // A year step can land outside the limits, so it stops at the nearest month that can be shown.
  const move = (by: number) => show(Math.min(lastMonth, Math.max(firstMonth, shown + by)));

  const minKey = minimumDate ? localDateKey(minimumDate) : '';
  const maxKey = localDateKey(maximumDate);
  const valueKey = localDateKey(value);
  const cellsOf = (pageYear: number, pageMonth: number) => buildMonthGrid(pageYear, pageMonth).map((day, index) => {
    if (day === null) return null;
    const date = new Date(pageYear, pageMonth, day);
    const key = localDateKey(date);
    return {
      day,
      date,
      selected: key === valueKey,
      trained: days.has(key),
      disabled: key < minKey || key > maxKey,
      cx: `${((index % COLUMNS) + 0.5) * (100 / COLUMNS)}%`,
      cy: (Math.floor(index / COLUMNS) + 0.5) * ROW_HEIGHT,
    };
  });
  const pages = (pager.neighborsReady ? [shown - 1, shown, shown + 1] : [shown])
    .filter((number) => number >= firstMonth && number <= lastMonth)
    .map((number) => ({ number, open: number === shown, cells: cellsOf(Math.floor(number / 12), number % 12) }));

  return (
    <View>
      <View style={styles.header}>
        <Arrow
          testID="day-calendar-prev"
          text="‹"
          label={t(choosingMonth ? 'dayCalendar.prevYear' : 'dayCalendar.prevMonth')}
          disabled={!canGoBack}
          onPress={() => move(-step)}
          styles={styles}
        />
        <Pressable
          testID="day-calendar-title"
          accessibilityRole="button"
          accessibilityHint={t(choosingMonth ? 'dayCalendar.showDays' : 'dayCalendar.showMonths')}
          onPress={() => setChoosingMonth(!choosingMonth)}
          style={({ pressed }) => [styles.titleButton, pressed && styles.pressed]}
        >
          <Text style={styles.title}>
            {choosingMonth ? `${year} ▴` : `${capitalize(format.title.format(new Date(Math.floor(titleMonth / 12), titleMonth % 12, 1)))} ▾`}
          </Text>
        </Pressable>
        <Arrow
          testID="day-calendar-next"
          text="›"
          label={t(choosingMonth ? 'dayCalendar.nextYear' : 'dayCalendar.nextMonth')}
          disabled={!canGoOn}
          onPress={() => move(step)}
          styles={styles}
        />
      </View>

      <View style={styles.body}>
        {choosingMonth ? (
          <Animated.View key="months" testID="day-calendar-months" {...crossFade} style={styles.months}>
            {Array.from({ length: 12 }, (_, index) => {
              const number = year * 12 + index;
              const disabled = number < firstMonth || number > lastMonth;
              const count = perMonth.get(number) ?? 0;
              return (
                <Pressable
                  key={index}
                  testID={`day-calendar-month-${index + 1}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: number === shown, disabled }}
                  disabled={disabled}
                  onPress={() => {
                    show(number);
                    setChoosingMonth(false);
                  }}
                  style={({ pressed }) => [styles.month, number === shown && styles.monthOn, pressed && styles.pressed, disabled && styles.disabled]}
                >
                  <Text style={styles.monthName}>
                    {capitalize(format.month.format(new Date(year, index, 1)).replace(/\.$/, ''))}
                  </Text>
                  {workoutDates ? (
                    <Text style={styles.monthCount}>{count > 0 ? t('dayCalendar.workouts', { count }) : '–'}</Text>
                  ) : null}
                </Pressable>
              );
            })}
          </Animated.View>
        ) : (
          <Animated.View key="days" {...crossFade}>
            <View style={styles.week}>
              {Array.from({ length: COLUMNS }, (_, index) => (
                // 2026-01-05 is a Monday.
                <Text key={index} testID="day-calendar-weekday" style={styles.weekday}>
                  {capitalize(format.weekday.format(new Date(2026, 0, 5 + index)).replace(/\.$/, ''))}
                </Text>
              ))}
            </View>
            <GestureDetector gesture={pager.monthSwipeGesture}>
            <View testID="day-calendar-swipe-area" style={styles.grid} onLayout={pager.handlePagerLayout}>
              <Animated.View style={[styles.track, pager.monthTrackStyle]}>
              {pages.map(({ number, open, cells }) => (
              <View
                key={number}
                testID={open ? undefined : number < shown ? 'day-calendar-prev-page' : 'day-calendar-next-page'}
                style={[styles.page, { left: (number - pager.anchorIndex) * pager.pagerWidth, width: pager.pagerWidth }]}
                accessibilityElementsHidden={!open}
                importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
              >
              {/* Circles are drawn in one SVG layer, as in the profile calendar: always round on Android. */}
              <Svg width="100%" height={ROWS * ROW_HEIGHT} style={StyleSheet.absoluteFill} pointerEvents="none">
                {cells.map((cell) => cell?.selected && <Circle key={cell.day} cx={cell.cx} cy={cell.cy} r={19} fill={colors.primary} />)}
                {cells.map(
                  (cell) =>
                    cell?.trained && (
                      <Circle key={cell.day} cx={cell.cx} cy={cell.cy + 13} r={2.5} fill={cell.selected ? colors.onPrimary : colors.primary} />
                    ),
                )}
              </Svg>
              {monthWeeks(cells).map((week, row) => (
                <View key={row} testID={open ? 'day-calendar-week' : undefined} style={styles.weekRow}>
                  {week.map((cell, column) =>
                    cell === null ? (
                      <View key={`pad-${column}`} style={styles.cell} />
                    ) : (
                      <Pressable
                        key={cell.day}
                        testID={open ? `day-calendar-day-${cell.day}` : undefined}
                        accessibilityRole="button"
                        accessibilityLabel={[format.day.format(cell.date), cell.trained && t('dayCalendar.trained')].filter(Boolean).join(', ')}
                        accessibilityState={{ selected: cell.selected, disabled: cell.disabled }}
                        disabled={cell.disabled || !open}
                        onPress={() => onPick(cell.date)}
                        style={styles.cell}
                      >
                        <Text style={[styles.day, cell.selected && styles.daySelected, cell.disabled && styles.disabled]}>{cell.day}</Text>
                      </Pressable>
                    ),
                  )}
                </View>
              ))}
              </View>
              ))}
              </Animated.View>
            </View>
            </GestureDetector>
          </Animated.View>
        )}
      </View>
    </View>
  );
}

function Arrow({
  testID,
  text,
  label,
  disabled,
  onPress,
  styles,
}: {
  testID: string;
  text: string;
  label: string;
  disabled: boolean;
  onPress: () => void;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.arrow, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <Text style={styles.arrowText}>{text}</Text>
    </Pressable>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    titleButton: { minHeight: 48, paddingHorizontal: 16, justifyContent: 'center', borderRadius: radius.md },
    title: { fontSize: 16, fontWeight: '700', color: colors.text },
    arrow: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24 },
    arrowText: { fontSize: 26, lineHeight: 30, color: colors.primary },
    pressed: { backgroundColor: colors.surfaceMuted },
    disabled: { opacity: 0.3 },
    body: { height: 24 + ROWS * ROW_HEIGHT },
    week: { flexDirection: 'row', height: 24, alignItems: 'center' },
    weekday: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '600', color: colors.textMuted },
    grid: { height: ROWS * ROW_HEIGHT, overflow: 'hidden' },
    track: { flex: 1 },
    page: { position: 'absolute', top: 0 },
    weekRow: { flexDirection: 'row' },
    cell: { flex: 1, height: ROW_HEIGHT, alignItems: 'center', justifyContent: 'center' },
    day: { fontSize: 15, fontWeight: '500', color: colors.text, fontVariant: ['tabular-nums'] },
    daySelected: { color: colors.onPrimary, fontWeight: '700' },
    months: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'space-between' },
    month: {
      width: '32%',
      marginRight: '1.33%',
      height: 64,
      borderRadius: radius.md,
      borderWidth: 1.5,
      borderColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
    },
    monthOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    monthName: { fontSize: 15, fontWeight: '600', color: colors.text },
    monthCount: { fontSize: 12, color: colors.textMuted },
  });
