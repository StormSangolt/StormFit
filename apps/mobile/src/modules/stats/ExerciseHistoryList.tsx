/** List of past sessions for one exercise; tapping a row opens that workout. */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { usePreferences } from '@/lib/preferences';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { PRESSED } from '@/lib/ui';
import { kgToDisplayWeight } from '@/lib/weight';
import { formatPreviousSet, setFieldsFor } from '@/modules/workout';

import type { ExerciseHistoryRow, ExerciseHistorySet } from './exerciseHistory';

interface Props {
  rows: readonly ExerciseHistoryRow[];
  /** Optional tap handler to open the workout from a history row (#329). */
  onSelectWorkout?: (workoutId: string) => void;
}

/** Previous sessions for one exercise: date and working sets per row, with the values its type has. */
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

  const formatSet = (type: ExerciseHistoryRow['type'], set: ExerciseHistorySet) => {
    const fields = setFieldsFor(type);
    // Time, distance, floors and steps are written like on the workout page (#257).
    if (fields.some((field) => field !== 'weight' && field !== 'reps')) {
      return formatPreviousSet(fields, set, i18n.language === 'nb' ? ',' : '.', true, weightUnit) || '–';
    }
    const reps = set.reps !== null ? String(set.reps) : '–';
    if (set.weightKg === null) {
      return set.reps !== null ? t('history.repsOnly', { reps: set.reps }) : '–';
    }
    const weight = `${number.format(kgToDisplayWeight(set.weightKg, weightUnit))} ${weightUnit}`;
    return t('history.set', { weight, reps });
  };

  // «PR» sits to the left of `kg × reps`, so the numbers keep their place; the label says it in words too.
  const renderSets = (row: ExerciseHistoryRow) => (
    <Text
      style={styles.sets}
      accessibilityLabel={row.sets
        .map((set) => (set.isPr ? t('history.prLabel', { set: formatSet(row.type, set) }) : formatSet(row.type, set)))
        .join(', ')}
    >
      {row.sets.map((set, i) => (
        <Text key={i}>
          {i > 0 ? ' · ' : ''}
          {set.isPr ? (
            <Text style={styles.pr} testID={`exercise-history-pr-${row.workoutId}-${i}`}>
              {`${t('history.pr')} `}
            </Text>
          ) : null}
          {formatSet(row.type, set)}
        </Text>
      ))}
    </Text>
  );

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
            {renderSets(row)}
          </Pressable>
        ) : (
          <View key={row.workoutId} style={styles.row} testID={`exercise-history-${row.workoutId}`}>
            <Text style={styles.date}>{date.format(row.date)}</Text>
            {renderSets(row)}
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
    rowPressed: PRESSED,
    date: { fontSize: 14, fontWeight: '700', color: colors.text },
    sets: { fontSize: 13, color: colors.textMuted, lineHeight: 19 },
    pr: { fontSize: 11, fontWeight: '800', color: colors.primary },
    empty: {
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 20,
      padding: spacing.card,
    },
  });
