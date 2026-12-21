/** Records card on the exercise page: best set, estimated 1RM, best set volume and best session volume. */
import { and, eq, isNotNull } from 'drizzle-orm';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import type { AppDb } from '@/db';
import { exercises, workoutExercises, workouts } from '@/db/schema';
import { usePreferences } from '@/lib/preferences';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { kgToDisplayVolume, kgToDisplayWeight } from '@/lib/weight';
import { getWorkoutViews } from '@/modules/workout';

import { type ExerciseHistorySummary, summarizeExerciseHistory } from './exerciseStats';

/**
 * All-time summary of one exercise from the user's finished workouts with it, read from local
 * SQLite (works offline). Null when the exercise has no ticked working sets yet, and for assisted
 * exercises, whose logged weight is help rather than load.
 */
export function loadExerciseRecordsSummary(
  db: AppDb,
  userId: string,
  exerciseId: string,
): ExerciseHistorySummary | null {
  const type = db.select({ type: exercises.type }).from(exercises).where(eq(exercises.id, exerciseId)).get()?.type;
  if (type === 'bodyweight_assisted') return null;
  const ids = db
    .selectDistinct({ id: workouts.id })
    .from(workouts)
    .innerJoin(workoutExercises, eq(workoutExercises.workoutId, workouts.id))
    .where(
      and(eq(workouts.userId, userId), isNotNull(workouts.endedAt), eq(workoutExercises.exerciseId, exerciseId)),
    )
    .all()
    .map((row) => row.id);
  return ids.length > 0 ? summarizeExerciseHistory(getWorkoutViews(db, ids), exerciseId) : null;
}

interface Props {
  summary: ExerciseHistorySummary | null;
}

type RecordKey = 'bestSet' | 'e1rm' | 'bestSetVolume' | 'bestSessionVolume';

/** Four record tiles; warmups never count (the rules live in `summarizeExerciseHistory`). */
export function ExerciseRecordsCard({ summary }: Props) {
  const { t, i18n } = useTranslation('stats');
  const { weightUnit } = usePreferences().preferences;
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const number = useMemo(
    () => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }),
    [i18n.language],
  );

  const weight = (kg: number) => `${number.format(kgToDisplayWeight(kg, weightUnit))} ${weightUnit}`;
  const volume = (kg: number) => `${number.format(kgToDisplayVolume(kg, weightUnit))} ${weightUnit}`;
  const bestSet = summary?.bestSet ?? null;

  const values: Record<RecordKey, string | null> = {
    bestSet: bestSet ? t('exerciseRecords.set', { weight: weight(bestSet.weightKg), reps: bestSet.reps }) : null,
    e1rm: summary?.bestE1rmKg != null ? weight(summary.bestE1rmKg) : null,
    bestSetVolume: summary && summary.bestSetVolumeKg > 0 ? volume(summary.bestSetVolumeKg) : null,
    bestSessionVolume: summary && summary.bestSessionVolumeKg > 0 ? volume(summary.bestSessionVolumeKg) : null,
  };
  const keys: RecordKey[] = ['bestSet', 'e1rm', 'bestSetVolume', 'bestSessionVolume'];

  return (
    <View style={styles.grid}>
      {keys.map((key) => {
        const label = t(`exerciseRecords.${key}`);
        const value = values[key] ?? t('exerciseRecords.none');
        return (
          <View
            key={key}
            style={styles.tile}
            testID={`exercise-record-${key}`}
            accessible
            accessibilityLabel={t('exerciseRecords.a11y', { label, value })}
          >
            <Text style={styles.label} numberOfLines={2}>
              {label}
            </Text>
            <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit>
              {value}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    tile: {
      flexGrow: 1,
      flexBasis: '45%',
      gap: 4,
      paddingVertical: 10,
      paddingHorizontal: spacing.card,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    label: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
    value: { fontSize: 17, fontWeight: '700', color: colors.text },
  });
