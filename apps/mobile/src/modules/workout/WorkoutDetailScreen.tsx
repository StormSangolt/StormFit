/** Read-only view of a finished workout with edit, repeat, save as routine and delete. */
import { SymbolView } from 'expo-symbols';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { usePreferences } from '@/lib/preferences';
import { setNumbers, isAssisted } from '@/lib/setRules';
import { radius, spacing, type ThemeColors, TOUCH_TARGET, useTheme } from '@/lib/theme';
import { confirm, EmptyState, MetricRow, PressableScale, PRESSED, ScreenHeader, ScreenSafeArea, Text } from '@/lib/ui';
import { formatVolume } from '@/lib/weight';
import { ExerciseArtwork } from '@/modules/exercises';

import { capitalizeFirst, formatElapsed } from './format';
import type { WorkoutView } from './storage';
import { formatPreviousSet, setFieldsFor } from './setFields';
import { ShareWorkoutSheet } from './ShareWorkoutSheet';
import { summarizeWorkout } from './summary';
import { WorkoutWind } from './WorkoutWind';

interface Props {
  workout: WorkoutView | null;
  onBack: () => void;
  /** Left out, there is no delete button. */
  onDelete?: (workoutId: string) => void;
  /** Opens the editor (#23). */
  onEdit?: (workoutId: string) => void;
  /** Starts a new workout with the same exercises (#84). */
  onRepeat?: (workoutId: string) => void;
  /** Opens a new routine prefilled from this workout (#95). */
  onSaveAsRoutine?: (workoutId: string) => void;
  /** Opens the exercise page when the exercise name is tapped (#33); left out, the name is plain text. */
  onOpenExercise?: (exerciseId: string) => void;
}

/** Read-only detail screen for a finished workout opened from Profile history. */
export function WorkoutDetailScreen({
  workout,
  onBack,
  onDelete,
  onEdit,
  onRepeat,
  onSaveAsRoutine,
  onOpenExercise,
}: Props) {
  const { t, i18n } = useTranslation('workout');
  const { colors } = useTheme();
  const { styles, badgeBg, badgeText } = useMemo(() => createStyles(colors), [colors]);
  const { weightUnit } = usePreferences().preferences;
  const [sharing, setSharing] = useState(false);

  if (!workout) {
    return (
      <ScreenSafeArea style={styles.screen} edges={['top', 'bottom']}>
        <ScreenHeader title={t('finish.summaryTitle')} onBack={onBack} />
        <View style={styles.content}>
          <EmptyState
            icon={{ ios: 'questionmark', android: 'question_mark', web: 'question_mark' }}
            title={t('detail.notFound')}
          />
        </View>
      </ScreenSafeArea>
    );
  }

  const separator = i18n.language === 'nb' ? ',' : '.';
  const date = new Intl.DateTimeFormat(i18n.language, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
  const summary = summarizeWorkout(workout, workout.endedAt ?? workout.startedAt);

  const confirmDelete = () =>
    void confirm({
      title: t('history.deleteTitle'),
      message: t('history.deleteMessage', { date: date.format(workout.startedAt) }),
      confirmLabel: t('history.delete'),
      cancelLabel: t('set.cancel'),
      destructive: true,
    }).then((confirmed) => {
      if (confirmed) onDelete?.(workout.id);
    });

  return (
    <ScreenSafeArea style={styles.screen} edges={['top', 'bottom']}>
      <ScreenHeader
        title={t('finish.summaryTitle')}
        onBack={onBack}
        right={
          <View style={styles.actions}>
            {workout.endedAt ? (
              <Pressable
                testID="detail-share"
                accessibilityRole="button"
                accessibilityLabel={t('share.open')}
                onPress={() => setSharing(true)}
                hitSlop={4}
                style={({ pressed }) => [styles.action, pressed && styles.pressedSoft]}
              >
                <SymbolView name={{ ios: 'square.and.arrow.up', android: 'share', web: 'share' }} tintColor={colors.primary} size={20} />
              </Pressable>
            ) : null}
            {onEdit ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('edit.open')}
                onPress={() => onEdit(workout.id)}
                hitSlop={4}
                style={({ pressed }) => [styles.action, pressed && styles.pressedSoft]}
              >
                <SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} tintColor={colors.primary} size={20} />
              </Pressable>
            ) : null}
            {onDelete ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('history.deleteLabel', { date: date.format(workout.startedAt) })}
                onPress={confirmDelete}
                hitSlop={4}
                style={({ pressed }) => [styles.action, pressed && styles.pressedSoft]}
              >
                <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} tintColor={colors.danger} size={20} />
              </Pressable>
            ) : null}
          </View>
        }
      />

      <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
        <View style={styles.card}>
          {workout.title ? <Text style={styles.title}>{workout.title}</Text> : null}
          <View style={styles.dateRow}>
            <Text style={styles.date}>{capitalizeFirst(date.format(workout.startedAt))}</Text>
            <WorkoutWind workingSets={summary.workingSets} />
          </View>
          {workout.notes ? <Text style={styles.workoutNote}>{workout.notes}</Text> : null}
          <MetricRow
              items={[
                { label: t('field.duration'), value: formatElapsed(new Date(0), new Date(summary.durationS * 1000)) },
                { label: t('active.volumeLabel'), value: formatVolume(summary.volumeKg, weightUnit, i18n.language) },
                { label: t('active.setsLabel'), value: String(summary.workingSets) },
              ]}
            />
        </View>

        {onRepeat ? (
          <PressableScale
            accessibilityRole="button"
            onPress={() => onRepeat(workout.id)}
            style={({ pressed }) => [styles.repeatButton, pressed && styles.repeatPressed]}
          >
            <Text style={styles.repeatText}>{t('detail.trainAgain')}</Text>
          </PressableScale>
        ) : null}

        {onSaveAsRoutine ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => onSaveAsRoutine(workout.id)}
            style={({ pressed }) => [styles.routineButton, pressed && styles.pressedSoft]}
          >
            <Text style={styles.routineButtonText}>{t('saveFromWorkout', { ns: 'routines' })}</Text>
          </Pressable>
        ) : null}

        {workout.exercises.map((exercise) => {
          const fields = setFieldsFor(exercise.type);
          const numbers = setNumbers(exercise.sets);
          return (
            <View key={exercise.id} style={styles.card}>
              <Pressable
                testID={`detail-exercise-name-${exercise.id}`}
                disabled={!onOpenExercise}
                onPress={() => onOpenExercise?.(exercise.exerciseId)}
                accessibilityRole={onOpenExercise ? 'link' : undefined}
                accessibilityLabel={
                  onOpenExercise ? t('detail.openExercise', { name: exercise.name }) : undefined
                }
                style={({ pressed }) => [styles.exerciseHeader, pressed && styles.pressedSoft]}
              >
                <ExerciseArtwork {...exercise.artwork} size={40} />
                <Text style={styles.exerciseName}>{exercise.name}</Text>
              </Pressable>
              {exercise.notes ? <Text style={styles.exerciseNote}>{exercise.notes}</Text> : null}
              <View style={styles.setList}>
                {exercise.sets.map((s, i) => {
                  const badge = s.setKind === 'normal' ? String(numbers[i]) : t(`set.kindShort.${s.setKind}`);
                  const formatted = formatPreviousSet(fields, s, separator, true, weightUnit, isAssisted(exercise.type)) || '–';
                  return (
                    <View key={s.id} style={styles.setRow}>
                      <View style={[styles.badge, badgeBg[s.setKind]]}>
                        <Text style={[styles.badgeText, badgeText[s.setKind]]}>{badge}</Text>
                      </View>
                      <Text style={styles.setValue}>{formatted}</Text>
                    </View>
                  );
                })}
              </View>
            </View>
          );
        })}
      </ScrollView>
      {sharing ? <ShareWorkoutSheet workout={workout} onClose={() => setSharing(false)} /> : null}
    </ScreenSafeArea>
  );
}

function createStyles(colors: ThemeColors) {
  const badgeBg = StyleSheet.create({
    normal: { backgroundColor: colors.neutral },
    warmup: { backgroundColor: colors.warningSoft },
    drop: { backgroundColor: colors.primarySoft },
    failure: { backgroundColor: colors.dangerSoft },
  });

  const badgeText = StyleSheet.create({
    normal: { color: colors.neutralText },
    warmup: { color: colors.warningText },
    drop: { color: colors.primary },
    failure: { color: colors.danger },
  });

  const styles = StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    actions: { flexDirection: 'row', marginRight: -10 },
    action: { width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
    content: { padding: spacing.screen, paddingTop: 8, gap: 12 },
    card: {
      padding: spacing.card,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      gap: 8,
    },
    title: { fontSize: 22, fontWeight: '700', color: colors.text },
    dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
    date: { flexShrink: 1, fontSize: 14, color: colors.textMuted },
    workoutNote: { fontSize: 15, color: colors.text, lineHeight: 21 },
    repeatButton: {
      minHeight: 52,
      padding: 14,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    repeatPressed: { backgroundColor: colors.primaryPressed },
    repeatText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
    routineButton: {
      minHeight: 48,
      padding: 14,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    routineButtonText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
    exerciseHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    exerciseName: { fontSize: 16, fontWeight: '700', color: colors.text },
    exerciseNote: { fontSize: 13, fontStyle: 'italic', color: colors.textMuted },
    setList: { gap: 6, marginTop: 2 },
    setRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
    badge: { width: 28, height: 28, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
    badgeText: { fontSize: 13, fontWeight: '800' },
    setValue: { fontSize: 15, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
    pressedSoft: PRESSED,
  });

  return { styles, badgeBg, badgeText };
}
