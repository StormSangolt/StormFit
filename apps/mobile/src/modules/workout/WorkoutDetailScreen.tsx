/** Read-only view of a finished workout with edit, repeat, save as routine and delete. */
import { SymbolView } from 'expo-symbols';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { usePreferences } from '@/lib/preferences';
import { setNumbers, isAssisted } from '@/lib/setRules';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { confirm } from '@/lib/ui';
import { formatVolume } from '@/lib/weight';
import { ExerciseArtwork } from '@/modules/exercises';

import { capitalizeFirst, formatElapsed } from './format';
import type { WorkoutView } from './storage';
import { formatPreviousSet, setFieldsFor } from './setFields';
import { summarizeWorkout } from './summary';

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

  if (!workout) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable onPress={onBack} hitSlop={12} style={({ pressed }) => pressed && styles.pressedSoft}>
            <Text style={styles.link}>{t('detail.back')}</Text>
          </Pressable>
        </View>
        <View style={styles.centered}>
          <Text style={styles.empty}>{t('detail.notFound')}</Text>
        </View>
      </SafeAreaView>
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
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={onBack} hitSlop={12} style={({ pressed }) => pressed && styles.pressedSoft}>
          <Text style={styles.link}>{t('detail.back')}</Text>
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {workout.title ?? t('finish.summaryTitle')}
        </Text>
        {onEdit ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('edit.open')}
            onPress={() => onEdit(workout.id)}
            hitSlop={8}
            style={({ pressed }) => [styles.deleteButton, pressed && styles.pressedSoft]}
          >
            <SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} tintColor={colors.primary} size={20} />
          </Pressable>
        ) : null}
        {onDelete ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('history.deleteLabel', { date: date.format(workout.startedAt) })}
            onPress={confirmDelete}
            hitSlop={8}
            style={({ pressed }) => [styles.deleteButton, pressed && styles.pressedSoft]}
          >
            <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} tintColor={colors.danger} size={20} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
        <View style={styles.card}>
          {workout.title ? <Text style={styles.title}>{workout.title}</Text> : null}
          <Text style={styles.date}>{capitalizeFirst(date.format(workout.startedAt))}</Text>
          {workout.notes ? <Text style={styles.workoutNote}>{workout.notes}</Text> : null}
          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <Text style={styles.statValue}>{formatElapsed(new Date(0), new Date(summary.durationS * 1000))}</Text>
              <Text style={styles.statLabel}>{t('field.duration')}</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statValue}>
                {formatVolume(summary.volumeKg, weightUnit, i18n.language)}
              </Text>
              <Text style={styles.statLabel}>{t('active.volumeLabel')}</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statValue}>{summary.workingSets}</Text>
              <Text style={styles.statLabel}>{t('active.setsLabel')}</Text>
            </View>
          </View>
        </View>

        {onRepeat ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => onRepeat(workout.id)}
            style={({ pressed }) => [styles.repeatButton, pressed && styles.repeatPressed]}
          >
            <Text style={styles.repeatText}>{t('detail.trainAgain')}</Text>
          </Pressable>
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
    </SafeAreaView>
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
    centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
    empty: { color: colors.textMuted, fontSize: 15 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      paddingHorizontal: spacing.screen,
      paddingVertical: 12,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    link: { color: colors.primary, fontSize: 15, fontWeight: '600' },
    headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700', color: colors.text },
    deleteButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
    content: { padding: spacing.screen, gap: 12 },
    card: {
      padding: spacing.card,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 8,
    },
    title: { fontSize: 22, fontWeight: '700', color: colors.text },
    date: { fontSize: 14, color: colors.textMuted },
    workoutNote: { fontSize: 15, color: colors.text, lineHeight: 21 },
    statsRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
    statBox: {
      flex: 1,
      paddingVertical: 10,
      paddingHorizontal: 8,
      borderRadius: radius.md,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      gap: 2,
    },
    statValue: { fontSize: 15, fontWeight: '700', color: colors.primary, fontVariant: ['tabular-nums'] },
    statLabel: { fontSize: 11, fontWeight: '600', color: colors.textMuted, textTransform: 'uppercase' },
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
      borderWidth: 1,
      borderColor: colors.primary,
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
    pressedSoft: { opacity: 0.72 },
  });

  return { styles, badgeBg, badgeText };
}
