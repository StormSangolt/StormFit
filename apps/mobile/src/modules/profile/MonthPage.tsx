import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/lib/ui';
import Svg, { Circle } from 'react-native-svg';

import { monthWeeks } from '@/lib/monthGrid';

export const MONTH_ROW_HEIGHT = 42;
const DAY_RADIUS = 17;
const COLUMNS = 7;

interface MonthPageProps {
  width: number;
  /** Day numbers with leading `null` padding so column 0 is Monday. */
  grid: readonly (number | null)[];
  trainedDays: ReadonlySet<number>;
  selectedDay: number | null;
  /** Day number of today in this month, or null. */
  todayDay: number | null;
  primaryColor: string;
  textColor: string;
  onPrimaryColor: string;
  /** Only the open month reacts to taps; neighbours are just pre-rendered. */
  onPressDay?: (day: number) => void;
  labelFor?: (day: number, trained: boolean) => string;
  testID?: string;
}

/**
 * One month as a page. The day circles are drawn in a single SVG layer (always round, no
 * per-cell rounded Views), with the numbers and tap targets on top. Memoized so a swipe never
 * re-renders the pages that did not change.
 */
export const MonthPage = memo(function MonthPage({
  width,
  grid,
  trainedDays,
  selectedDay,
  todayDay,
  primaryColor,
  textColor,
  onPrimaryColor,
  onPressDay,
  labelFor,
  testID,
}: MonthPageProps) {
  const rows = Math.ceil(grid.length / COLUMNS);
  const cell = width / COLUMNS;
  return (
    <View style={{ width, height: rows * MONTH_ROW_HEIGHT }} testID={testID}>
      <Svg width={width} height={rows * MONTH_ROW_HEIGHT} style={StyleSheet.absoluteFill} pointerEvents="none">
        {grid.map((day, idx) => {
          if (day === null) return null;
          const cx = (idx % COLUMNS) * cell + cell / 2;
          const cy = Math.floor(idx / COLUMNS) * MONTH_ROW_HEIGHT + MONTH_ROW_HEIGHT / 2;
          const trained = trainedDays.has(day);
          if (day === selectedDay) {
            return (
              <Circle
                key={day}
                cx={cx}
                cy={cy}
                r={DAY_RADIUS - 1}
                fill={trained ? primaryColor : 'none'}
                stroke={textColor}
                strokeWidth={2}
              />
            );
          }
          if (trained) return <Circle key={day} cx={cx} cy={cy} r={DAY_RADIUS} fill={primaryColor} />;
          if (day === todayDay) {
            return <Circle key={day} cx={cx} cy={cy} r={DAY_RADIUS - 0.75} fill="none" stroke={primaryColor} strokeWidth={1.5} />;
          }
          return null;
        })}
      </Svg>
      {monthWeeks(grid).map((week, row) => (
        <View key={row} testID="calendar-week" style={styles.week}>
          {week.map((day, column) => {
            if (day === null) return <View key={`pad-${column}`} style={styles.cell} />;
            const trained = trainedDays.has(day);
            const bold = trained || day === todayDay;
            const text = (
              <Text
                style={[styles.dayText, { color: trained ? onPrimaryColor : textColor }, bold && styles.dayTextBold]}
              >
                {day}
              </Text>
            );
            if (!onPressDay) {
              return (
                <View key={`day-${day}`} style={styles.cell}>
                  {text}
                </View>
              );
            }
            return (
              <Pressable
                key={`day-${day}`}
                testID={`calendar-day-${day}`}
                accessibilityRole="button"
                accessibilityState={{ selected: day === selectedDay }}
                accessibilityLabel={labelFor?.(day, trained)}
                onPress={() => onPressDay(day)}
                style={styles.cell}
              >
                {text}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  week: { flexDirection: 'row' },
  cell: { flex: 1, height: MONTH_ROW_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontSize: 13, fontWeight: '500', fontVariant: ['tabular-nums'] },
  dayTextBold: { fontWeight: '700' },
});
