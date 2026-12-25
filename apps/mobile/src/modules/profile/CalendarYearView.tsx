/** Year view of the calendar: twelve small months, where a tap opens the month. */
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/lib/theme';
import { PRESSED } from '@/lib/ui';

import { localDateKey } from './calendar';
import { shortMonthNames } from './calendarFormat';
import { CalendarNav } from './CalendarNav';
import { DotGrid, wrapFlags } from './dotGrid';

const MINI_DOT_COLUMNS = 7;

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

interface CalendarYearViewProps {
  year: number;
  trainedDateKeys: ReadonlySet<string>;
  isCurrentYear: boolean;
  onStepYear: (delta: number) => void;
  onSelectMonth: (monthIndex: number) => void;
}

export function CalendarYearView({ year, trainedDateKeys, isCurrentYear, onStepYear, onSelectMonth }: CalendarYearViewProps) {
  const { t, i18n } = useTranslation('profile');
  const { colors } = useTheme();

  const months = useMemo<MiniMonthData[]>(
    () =>
      shortMonthNames(i18n.language).map((name, mIdx) => {
        const daysCount = new Date(year, mIdx + 1, 0).getDate();
        const flags = Array.from({ length: daysCount }, (_, dIdx) =>
          trainedDateKeys.has(localDateKey(new Date(year, mIdx, dIdx + 1))),
        );
        return { monthIndex: mIdx, name, rows: wrapFlags(flags, MINI_DOT_COLUMNS) };
      }),
    [i18n.language, year, trainedDateKeys],
  );

  return (
    <>
      <CalendarNav
        title={year}
        titleTestID="calendar-year-title"
        subtitle={t('calendar.yearHint')}
        previous={{ testID: 'calendar-prev-year', label: t('calendar.prevYear'), onPress: () => onStepYear(-1) }}
        next={{
          testID: 'calendar-next-year',
          label: t('calendar.nextYear'),
          onPress: () => onStepYear(1),
          disabled: isCurrentYear,
        }}
      />

      <YearMiniMonthsGrid
        months={months}
        textColor={colors.text}
        trainedColor={colors.primary}
        restColor={colors.neutral}
        onSelectMonth={onSelectMonth}
      />
    </>
  );
}

const styles = StyleSheet.create({
  yearGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: 4 },
  miniMonth: { width: '31.5%', padding: 6, gap: 5 },
  miniMonthTitle: { fontSize: 11, fontWeight: '700' },
  pressed: PRESSED,
});
