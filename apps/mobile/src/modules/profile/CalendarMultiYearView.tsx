/** Multi-year view of the calendar: one row of week dots per year, where a tap opens the year. */
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/lib/theme';
import { PRESSED } from '@/lib/ui';

import { buildYearWeekMatrix, type CalendarWorkout, localDateKey } from './calendar';
import { shortMonthNames } from './calendarFormat';
import { DotGrid } from './dotGrid';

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

interface CalendarMultiYearViewProps {
  workouts: readonly CalendarWorkout[];
  /** Newest first. */
  years: readonly number[];
  countsByYear: ReadonlyMap<number, number>;
  onSelectYear: (year: number) => void;
}

export function CalendarMultiYearView({ workouts, years, countsByYear, onSelectYear }: CalendarMultiYearViewProps) {
  const { t, i18n } = useTranslation('profile');
  const { colors } = useTheme();
  const monthNames = useMemo(() => shortMonthNames(i18n.language), [i18n.language]);

  const blocks = useMemo<MultiYearBlockData[]>(() => {
    const trainedKeys = new Set(workouts.map((w) => localDateKey(w.startedAt)));
    return years.map((year) => ({
      year,
      workoutCount: countsByYear.get(year) ?? 0,
      matrix: buildYearWeekMatrix(trainedKeys, year),
    }));
  }, [workouts, years, countsByYear]);

  return (
    <View style={styles.multiContainer} testID="calendar-multi-view">
      <View style={styles.multiHeader}>
        <Text style={[styles.rangeTitle, { color: colors.text }]}>
          {`${years[years.length - 1]} – ${years[0]}`}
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
        {monthNames.map((name, idx) => (
          <Text key={idx} style={[styles.monthLetter, { color: colors.textMuted }]}>
            {name.charAt(0)}
          </Text>
        ))}
      </View>

      {blocks.map((block, index) => (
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
          onSelectYear={onSelectYear}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  multiContainer: { gap: 14 },
  multiHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rangeTitle: { fontSize: 15, fontWeight: '700' },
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
  pressed: PRESSED,
});
