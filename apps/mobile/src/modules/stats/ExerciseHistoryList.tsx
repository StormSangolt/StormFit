/** List of past sessions for one exercise; tapping a row opens that workout. */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { usePreferences } from '@/lib/preferences';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { kgToDisplayWeight } from '@/lib/weight';

import type { ExerciseHistoryRow, ExerciseHistorySet } from './exerciseHistory';

interface Props {
  rows: readonly ExerciseHistoryRow[];
  /** Optional tap handler to open the workout from a history row (#329). */
  onSelectWorkout?: (workoutId: string) => void;
}

/** Previous sessions for one exercise: date and working sets (weight × reps) per row. */
export function ExerciseHistoryList({ rows, onSelectWorkout }: Props) {
  const { t, i18n } = useTranslation('stats');
  const { weightUnit } = usePreferences().preferences;
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const date = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
    [i18n.language],
  );
  const number = useMemo(
    () =>
      new Intl.NumberFormat(i18n.language, {
        maximumFractionDigits: 1,
      }),
    [i18n.language],
  );

  if (rows.length === 0) {
    return <Text style={styles.empty}>{t('history.empty')}</Text>;
  }

  const formatSet = (set: ExerciseHistorySet) => {
    const reps = set.reps !== null ? String(set.reps) : '–';
    if (set.weightKg === null) {
      return set.reps !== null ? t('history.repsOnly', { reps: set.reps }) : '–';
    }
    const weight = `${number.format(kgToDisplayWeight(set.weightKg, weightUnit))} ${weightUnit}`;
    return t('history.set', { weight, reps });
  };

  return (
    <View style={styles.list}>
      {rows.map((row) =>
        onSelectWorkout ? (
          <Pressable
            key={row.workoutId}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            onPress={() => onSelectWorkout(row.workoutId)}
            accessibilityRole="button"
            testID={`exercise-history-${row.workoutId}`}
          >
            <Text style={styles.date}>{date.format(row.date)}</Text>
            <Text style={styles.sets}>{row.sets.map(formatSet).join(' · ')}</Text>
          </Pressable>
        ) : (
          <View key={row.workoutId} style={styles.row} testID={`exercise-history-${row.workoutId}`}>
            <Text style={styles.date}>{date.format(row.date)}</Text>
            <Text style={styles.sets}>{row.sets.map(formatSet).join(' · ')}</Text>
          </View>
        ),
      )}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    list: { gap: 8 },
    row: {
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 4,
    },
    rowPressed: { opacity: 0.75 },
    date: { fontSize: 14, fontWeight: '700', color: colors.text },
    sets: { fontSize: 13, color: colors.textMuted, lineHeight: 19 },
    empty: {
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 20,
      padding: spacing.card,
    },
  });
