/** The highlights under the result of a workout import, with shortcuts to make routines (#177). */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { AppDb } from '@/db';
import { useDbQuery } from '@/db/useDbQuery';
import { usePreferences } from '@/lib/preferences';
import { attempt, ok } from '@/lib/result';
import { radius, type ThemeColors, useTheme } from '@/lib/theme';
import { PRESSED } from '@/lib/ui';
import { formatVolume, kgToDisplayWeight } from '@/lib/weight';
import { isRoutineNameTaken, listRoutines } from '@/modules/routines';
import type { LatestRecord } from '@/modules/stats';

import { HEVY_IMPORT_ERRORS } from './errors';
import { loadImportHighlights, REPEATED_LIMIT, type TimelineEntry } from './highlights';

interface Props {
  db: AppDb;
  userId: string;
  importedIds: readonly string[];
  /** Opens the routine editor with a draft of this workout. */
  onMakeRoutine: (workoutId: string) => void;
}

export function ImportHighlightsView({ db, userId, importedIds, onMakeRoutine }: Props) {
  const { t, i18n } = useTranslation('hevyImport');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const unit = usePreferences().preferences.weightUnit;
  // Once: reads the whole history.
  const [loaded] = useState(() =>
    attempt(() => ok(loadImportHighlights(db, userId, importedIds)), HEVY_IMPORT_ERRORS.highlightsFailed, {
      flow: 'hevyImport',
      operation: 'highlights',
    }),
  );
  // Watched, so a routine just made leaves the list.
  const routineNames = useDbQuery(() => listRoutines(db, userId).map((r) => r.name), [db, userId], ['routines']);
  const day = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' });
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });

  if (!loaded.ok) return <Text style={styles.line}>{t('highlights.failed', { code: loaded.code })}</Text>;
  const highlights = loaded.value;
  if (!highlights) return null;

  const recordValue = (r: LatestRecord): string => {
    if (r.kind === 'best_session_volume') return t('highlights.volume', { value: formatVolume(r.value, unit, i18n.language) });
    if (r.kind === 'most_reps_without_weight') return t('highlights.reps', { count: r.value });
    const weight = (kg: number) => number.format(kgToDisplayWeight(kg, unit));
    if (r.kind === 'best_e1rm') return t('highlights.oneRepMax', { weight: weight(r.value), unit });
    // Often a light set: say what the record is, or it reads as the best weight (#373).
    if (r.kind === 'most_reps_at_weight') {
      return t('highlights.mostRepsAtWeight', { weight: weight(r.weightKg ?? 0), unit, reps: r.reps });
    }
    return t('highlights.set', { weight: weight(r.weightKg ?? r.value), unit, reps: r.reps });
  };
  const entryText = (e: TimelineEntry): string => {
    if (e.kind === 'first') return e.title ? t('highlights.first', { title: e.title }) : t('highlights.firstUntitled');
    if (e.kind === 'milestone') return t('highlights.milestone', { number: e.number });
    return t('highlights.record', { name: e.record.exerciseName, value: recordValue(e.record) });
  };
  const suggestions = highlights.repeated.filter((r) => !isRoutineNameTaken(routineNames, r.title)).slice(0, REPEATED_LIMIT);

  return (
    <View style={styles.wrap} testID="hevy-import-highlights">
      <Text style={styles.title} accessibilityRole="header">
        {t('highlights.title')}
      </Text>
      <Text style={styles.line}>
        {t('highlights.workouts', { count: highlights.workoutCount })} · {t('highlights.records', { count: highlights.recordCount })} ·{' '}
        {t('highlights.since', { date: day.format(highlights.firstDate) })}
      </Text>
      <View style={styles.timeline}>
        {highlights.timeline.map((e, i) => (
          <Text key={i} style={styles.entry}>
            <Text style={styles.date}>{day.format(e.date)}</Text> · {entryText(e)}
          </Text>
        ))}
      </View>
      {suggestions.length > 0 ? (
        <>
          <Text style={styles.title} accessibilityRole="header">
            {t('highlights.repeatedTitle')}
          </Text>
          {suggestions.map((r) => (
            <Pressable
              key={r.workoutId}
              style={({ pressed }) => [styles.routine, pressed && styles.pressed]}
              onPress={() => onMakeRoutine(r.workoutId)}
              accessibilityRole="button"
              accessibilityLabel={t('highlights.makeRoutine', { title: r.title })}
            >
              <Text style={styles.routineName} numberOfLines={1}>
                {r.title}
              </Text>
              <Text style={styles.date}>{t('highlights.times', { count: r.count })}</Text>
              <Text style={styles.action}>{t('highlights.make')}</Text>
            </Pressable>
          ))}
        </>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrap: { gap: 8 },
    title: { fontWeight: '700', color: colors.text },
    line: { color: colors.text, lineHeight: 21 },
    timeline: { gap: 4, borderLeftWidth: 2, borderLeftColor: colors.primary, paddingLeft: 10 },
    entry: { color: colors.text, fontSize: 13, lineHeight: 19 },
    date: { color: colors.textMuted, fontSize: 13 },
    routine: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 12,
      borderRadius: radius.md,
      backgroundColor: colors.neutral,
    },
    pressed: PRESSED,
    routineName: { flex: 1, color: colors.text, fontWeight: '700' },
    action: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  });
