/** Compact strip of the latest personal records at the top of the Øvelser list (#123); tapping one opens its exercise. */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { usePreferences } from '@/lib/preferences';
import { radius, type ThemeColors, useTheme } from '@/lib/theme';
import { kgToDisplayVolume, kgToDisplayWeight } from '@/lib/weight';

import type { LatestRecord } from './latestRecords';

interface Props {
  records: readonly LatestRecord[];
  onOpenExercise: (exerciseId: string) => void;
}

export function LatestRecordsStrip({ records, onOpenExercise }: Props) {
  const { t, i18n } = useTranslation('stats');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const unit = usePreferences().preferences.weightUnit;
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  const day = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' });
  if (records.length === 0) return null;

  // `unitLabel` is «kg»/«lbs» on screen and «kilo»/«pund» for the screen reader, like the rows.
  const valueOf = (r: LatestRecord, unitLabel: string): string => {
    const weight = (kg: number) => number.format(kgToDisplayWeight(kg, unit));
    if (r.kind === 'best_session_volume') {
      return t('latestRecords.weight', { value: number.format(Math.round(kgToDisplayVolume(r.value, unit))), unit: unitLabel });
    }
    if (r.kind === 'most_reps_without_weight') return t('latestRecords.reps', { count: r.value });
    if (r.kind === 'best_e1rm') return t('latestRecords.weight', { value: weight(r.value), unit: unitLabel });
    if (r.weightKg !== null && r.reps !== null) {
      return t('latestRecords.set', { weight: weight(r.weightKg), unit: unitLabel, reps: r.reps });
    }
    return t('latestRecords.weight', { value: weight(r.value), unit: unitLabel });
  };

  return (
    <View style={styles.wrap} testID="stats-latest-records">
      <Text style={styles.title} accessibilityRole="header">
        {t('latestRecords.title')}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.items}>
        {records.map((r) => {
          const kind = t(`latestRecords.kind.${r.kind}`);
          const value = valueOf(r, unit);
          const spokenValue = valueOf(r, t(`row.unitSpoken.${unit}`));
          const date = day.format(r.date);
          return (
            <Pressable
              key={`${r.workoutId}:${r.exerciseId}`}
              testID={`stats-latest-record-${r.exerciseId}`}
              style={({ pressed }) => [styles.item, pressed && styles.itemPressed]}
              onPress={() => onOpenExercise(r.exerciseId)}
              accessibilityRole="button"
              accessibilityLabel={t('latestRecords.a11y', { name: r.exerciseName, kind, value: spokenValue, date })}
            >
              <Text style={styles.name} numberOfLines={1}>
                {r.exerciseName}
              </Text>
              <Text style={styles.value} numberOfLines={1}>
                {value}
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                {`${kind} · ${date}`}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrap: { gap: 6 },
    title: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
    items: { gap: 8 },
    item: {
      width: 140,
      paddingVertical: 8,
      paddingHorizontal: 10,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 1,
    },
    itemPressed: { backgroundColor: colors.surfaceMuted },
    name: { fontSize: 13, fontWeight: '700', color: colors.text },
    value: { fontSize: 15, fontWeight: '700', color: colors.primary },
    meta: { fontSize: 12, color: colors.textMuted },
  });
