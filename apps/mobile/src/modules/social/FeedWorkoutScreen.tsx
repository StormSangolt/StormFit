/** A workout opened from the feed (#270): who and when, the note and numbers, and each exercise with its sets. Read-only. */
import type { CompletedExercise, CompletedSet } from '@stormfit/contracts';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { usePreferences } from '@/lib/preferences';
import type { Result } from '@/lib/result';
import { isAssisted, setNumbers } from '@/lib/setRules';
import { spacing, typography, useTheme } from '@/lib/theme';
import { Button, EmptyState, ScreenHeader } from '@/lib/ui';
import { formatPreviousSet, setFieldsFor } from '@/modules/workout';

import { SOCIAL_ERRORS } from './errors';
import type { FeedWorkout } from './feed';
import { FeedAuthor, FeedExercises, FeedSummary } from './FeedHeading';
import { LoadFailed } from './LoadFailed';

interface FeedWorkoutScreenProps {
  /** Must keep its identity between renders: a new function loads again. */
  load: () => Promise<Result<FeedWorkout>>;
  onOpenUser: (userId: string) => void;
  onBack: () => void;
}

export function FeedWorkoutScreen({ load, onOpenUser, onBack }: FeedWorkoutScreenProps) {
  const { t } = useTranslation('social');
  const { colors } = useTheme();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result<FeedWorkout> | null>(null);

  useEffect(() => {
    let current = true;
    void load().then((next) => {
      if (current) setResult(next);
    });
    return () => {
      current = false;
    };
  }, [load, attempt]);

  const retry = () => {
    setResult(null);
    setAttempt((n) => n + 1);
  };

  let content;
  if (!result) content = <ActivityIndicator testID="feed-workout-loading" color={colors.primary} style={styles.spinner} />;
  else if (result.ok) content = <WorkoutDetails workout={result.value} onOpenUser={onOpenUser} />;
  else if (result.code === SOCIAL_ERRORS.workoutNotFound.code) {
    content = (
      <EmptyState
        testID="feed-workout-missing"
        icon={{ ios: 'magnifyingglass', android: 'search_off', web: 'search_off' }}
        title={t('workout.missing')}
        description={t('workout.missingDescription')}
      />
    );
  } else content = <LoadFailed code={result.code} onRetry={retry} />;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.surface }]} edges={['top', 'bottom']}>
      <ScreenHeader title={t('workout.title')} left={<Button label={t('back')} variant="text" size="small" onPress={onBack} />} />
      <ScrollView contentContainerStyle={styles.content}>{content}</ScrollView>
    </SafeAreaView>
  );
}

function WorkoutDetails({ workout, onOpenUser }: { workout: FeedWorkout; onOpenUser: (userId: string) => void }) {
  const { t } = useTranslation('social');
  const { colors } = useTheme();
  return (
    <>
      <View style={styles.summary}>
        <FeedAuthor item={workout} onOpenUser={onOpenUser} />
        <FeedSummary item={workout} />
      </View>
      {workout.details ? (
        // The same exercise can be in a workout twice.
        workout.details.map((exercise, index) => <ExerciseSets key={index} exercise={exercise} />)
      ) : (
        <View style={styles.summary}>
          <FeedExercises item={workout} />
          <Text style={[typography.caption, { color: colors.textMuted }]}>{t('workout.noSets')}</Text>
        </View>
      )}
    </>
  );
}

const COUNTS = ['reps', 'floors', 'steps'] as const;

function ExerciseSets({ exercise }: { exercise: CompletedExercise }) {
  const { t, i18n } = useTranslation(['workout', 'social']);
  const { colors } = useTheme();
  const { weightUnit } = usePreferences().preferences;
  const separator = i18n.language === 'nb' ? ',' : '.';
  const fields = setFieldsFor(exercise.type);
  const valueText = (set: CompletedSet): string => {
    const format = (shown: typeof fields) =>
      formatPreviousSet(shown, set, separator, true, weightUnit, isAssisted(exercise.type));
    const count = COUNTS.find((field) => fields.includes(field));
    // «100 kg × 5» says what it is; without a weight the count needs a word.
    if (!count || set.reps === null || (fields.includes('weight') && set.weightKg !== null)) return format(fields) || '–';
    const rest = format(fields.filter((field) => field !== count));
    return [t(`workout.${count}`, { ns: 'social', count: set.reps }), rest].filter(Boolean).join(' · ');
  };
  const numbers = setNumbers(exercise.sets.map((set) => ({ setKind: set.kind })));
  return (
    <View style={[styles.exercise, { borderTopColor: colors.border }]}>
      <Text accessibilityRole="header" style={[typography.body, styles.exerciseName, { color: colors.text }]}>{exercise.name}</Text>
      {exercise.sets.map((set, index) => (
        <View key={index} testID="feed-workout-set" accessible style={styles.set}>
          {/* A warm-up has no number: it does not count as a set. */}
          <Text style={[typography.body, styles.number, { color: colors.textMuted }]}>{numbers[index] || ''}</Text>
          <Text style={[typography.body, styles.value, { color: colors.text }]}>{valueText(set)}</Text>
          {set.kind === 'normal' ? null : (
            <Text style={[typography.caption, { color: set.kind === 'warmup' ? colors.warningText : colors.textMuted }]}>
              {t(`set.kind.${set.kind}`)}
            </Text>
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: spacing.screen, gap: spacing.card },
  spinner: { paddingVertical: spacing.section },
  summary: { gap: spacing.compact },
  exercise: { gap: 6, paddingTop: spacing.card, borderTopWidth: StyleSheet.hairlineWidth },
  exerciseName: { fontWeight: '500' },
  set: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  number: { width: 24, fontVariant: ['tabular-nums'] },
  value: { flex: 1, fontVariant: ['tabular-nums'] },
});
