/** Sheet shown before finishing: workout summary, comparison with earlier sessions and the save button. */
import { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import type { Visibility } from '@/db/schema';
import { usePreferences } from '@/lib/preferences';
import type { Result } from '@/lib/result';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { AppModal, ClearableTextInput, DismissKeyboard, DragSheet, ModalToastHost, PressableScale, ShakeView, useSheetInsets } from '@/lib/ui';
import { formatVolume, type WeightUnit } from '@/lib/weight';

import { formatElapsed } from './format';
import type { ExerciseComparison, FinishDetails, WorkoutComparison, WorkoutView } from './storage';
import { summarizeWorkout } from './summary';
import { VisibilityPicker } from './VisibilityPicker';

interface Props {
  workout: WorkoutView;
  /** Compares with earlier workouts (#154); null when that could not be read. */
  compare?: (workout: WorkoutView) => WorkoutComparison | null;
  onBack: () => void;
  onSave: (details: FinishDetails) => void;
  /** Keeps the choice of who can see the workout when the sheet is closed without finishing (#12). */
  onChangeVisibility?: (visibility: Visibility) => void;
  /** «Lagre som rutine»: saves this workout as a new routine inline without leaving the summary (#292). */
  onSaveAsRoutine?: (workout: WorkoutView, name: string) => Result<unknown>;
  /** Set when this workout was already saved as a routine, so reopening the sheet cannot save it twice. */
  savedRoutineName?: string | null;
  /** The `onSaveAsRoutine` code for a name already in use (#74); routines owns it, so it is passed in. */
  routineNameTakenCode?: string;
  /** Shows «Fullfør og oppdater rutinen» when the workout changed its routine (#110). */
  onSaveAndUpdateRoutine?: (details: FinishDetails) => void;
}

/**
 * Shown on «Fullfør» before saving (#24): duration, volume, sets, exercises,
 * plus optional title and session note, and who can see it (#12). Back keeps the workout active.
 */
export function FinishSummarySheet({
  workout,
  compare,
  onBack,
  onSave,
  onChangeVisibility,
  onSaveAsRoutine,
  savedRoutineName: alreadySavedName = null,
  routineNameTakenCode,
  onSaveAndUpdateRoutine,
}: Props) {
  const { t, i18n } = useTranslation('workout');
  const { colors } = useTheme();
  const insets = useSheetInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { weightUnit } = usePreferences().preferences;
  const [title, setTitle] = useState(workout.title ?? '');
  const [notes, setNotes] = useState(workout.notes ?? '');
  const [visibility, setVisibility] = useState(workout.visibility);
  const [savingRoutine, setSavingRoutine] = useState(false);
  const [routineName, setRoutineName] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  // On iOS the sheet must fit above the keyboard: while typing it shows only the fields and the main buttons (#301).
  const [typing, setTyping] = useState(false);
  const bodyRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const fieldY = useRef({ title: 0, notes: 0 });
  const focusedField = useRef<'title' | 'notes' | null>(null);
  const showFocused = () => {
    if (focusedField.current) bodyRef.current?.scrollTo({ y: fieldY.current[focusedField.current], animated: true });
  };
  const focusField = (field: 'title' | 'notes') => {
    focusedField.current = field;
    if (typing) showFocused();
  };
  const blurField = (field: 'title' | 'notes') => {
    if (focusedField.current === field) focusedField.current = null;
  };
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const subscriptions = [
      Keyboard.addListener('keyboardWillShow', () => setTyping(true)),
      Keyboard.addListener('keyboardDidShow', showFocused),
      Keyboard.addListener('keyboardWillHide', () => setTyping(false)),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);
  const [routineError, setRoutineError] = useState<string | null>(null);
  const [savedRoutineName, setSavedRoutineName] = useState<string | null>(alreadySavedName);
  const comparison = useMemo(() => compare?.(workout) ?? null, [compare, workout]);

  const changeVisibility = (next: Visibility) => {
    setVisibility(next);
    onChangeVisibility?.(next);
  };

  const openSaveRoutine = () => {
    const suggestedDate = new Intl.DateTimeFormat(i18n.language, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(workout.startedAt);
    setRoutineName(title.trim() || t('suggestedName', { ns: 'routines', date: suggestedDate }));
    setRoutineError(null);
    setSavingRoutine(true);
  };

  const submitSaveRoutine = () => {
    if (!onSaveAsRoutine) return;
    const trimmed = routineName.trim();
    if (!trimmed) {
      setRoutineError(t('error.nameMissing', { ns: 'routines' }));
      setShakeKey((key) => key + 1);
      return;
    }
    const result = onSaveAsRoutine(workout, trimmed);
    if (!result.ok) {
      setRoutineError(
        result.code === routineNameTakenCode
          ? t('error.nameTaken', { ns: 'routines', name: trimmed })
          : t('error.withCode', { ns: 'common', code: result.code }),
      );
      setShakeKey((key) => key + 1);
      return;
    }
    setRoutineError(null);
    setSavingRoutine(false);
    setSavedRoutineName(trimmed);
  };

  const summary = summarizeWorkout(workout, new Date());
  const doneExercises = workout.exercises
    .map((e) => ({ ...e, doneCount: e.sets.filter((s) => s.completedAt !== null).length }))
    .filter((e) => e.doneCount > 0);

  return (
    <AppModal transparent animationType="fade" onRequestClose={onBack}>
      <GestureHandlerRootView style={styles.root}>
      <KeyboardAvoidingView
        style={[styles.backdrop, { paddingTop: insets.top }]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onBack} accessibilityLabel={t('finish.back')} />
        <View style={styles.sheetArea} pointerEvents="box-none">
        <DragSheet onDismiss={onBack} style={styles.sheet} testID="finish-summary">
          <DismissKeyboard style={[styles.sheetContent, { paddingBottom: typing ? 12 : Math.max(28, insets.bottom + 12) }]}>
            <Text style={styles.title}>{t('finish.summaryTitle')}</Text>
            {typing ? null : (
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
            )}

            <ScrollView
              ref={bodyRef}
              style={styles.body}
              contentContainerStyle={styles.bodyContent}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              {comparison && (
                <ComparisonSection
                  comparison={comparison}
                  weightUnit={weightUnit}
                  locale={i18n.language}
                  styles={styles}
                />
              )}

              <View style={styles.field} onLayout={(e) => (fieldY.current.title = e.nativeEvent.layout.y)}>
                <Text style={styles.label}>{t('finish.titleLabel')}</Text>
                <ClearableTextInput
                  onFocus={() => focusField('title')}
                  onBlur={() => blurField('title')}
                  style={styles.input}
                  placeholder={t('finish.titlePlaceholder')}
                  placeholderTextColor={colors.placeholder}
                  value={title}
                  onChangeText={setTitle}
                  maxLength={200}
                />
              </View>

              <View style={styles.field} onLayout={(e) => (fieldY.current.notes = e.nativeEvent.layout.y)}>
                <Text style={styles.label}>{t('finish.notesLabel')}</Text>
                <ClearableTextInput
                  onFocus={() => focusField('notes')}
                  onBlur={() => blurField('notes')}
                  style={[styles.input, styles.notesInput]}
                  placeholder={t('finish.notesPlaceholder')}
                  placeholderTextColor={colors.placeholder}
                  value={notes}
                  onChangeText={setNotes}
                  multiline
                  textAlignVertical="top"
                />
              </View>

              <VisibilityPicker value={visibility} onChange={changeVisibility} />

              <View style={styles.exerciseList}>
                {doneExercises.map((e) => (
                  <Text key={e.id} style={styles.exerciseLine}>
                    {e.doneCount} × {e.name}
                  </Text>
                ))}
              </View>
            </ScrollView>

            {onSaveAsRoutine ? (
              savedRoutineName ? (
                <View style={styles.routineSavedBanner} testID="save-routine-saved">
                  <Text style={styles.routineSavedText}>
                    ✓ {t('finish.saveRoutine.saved', { name: savedRoutineName })}
                  </Text>
                </View>
              ) : savingRoutine ? (
                <View style={styles.routineForm} testID="save-routine-form">
                  <Text style={styles.label}>{t('finish.saveRoutine.nameLabel')}</Text>
                  <ClearableTextInput
                    testID="save-routine-name-input"
                    style={styles.input}
                    placeholder={t('editor.namePlaceholder', { ns: 'routines' })}
                    placeholderTextColor={colors.placeholder}
                    value={routineName}
                    onChangeText={(value) => {
                      setRoutineName(value);
                      if (routineError) setRoutineError(null);
                    }}
                    maxLength={100}
                    returnKeyType="done"
                    onSubmitEditing={submitSaveRoutine}
                    autoFocus
                  />
                  {routineError ? (
                    <ShakeView shakeKey={shakeKey}>
                      <Text style={styles.routineError}>{routineError}</Text>
                    </ShakeView>
                  ) : null}
                  <View style={styles.routineFormActions}>
                    <Pressable
                      testID="save-routine-cancel"
                      style={({ pressed }) => [styles.routineFormButton, styles.secondary, pressed && styles.pressedSoft]}
                      onPress={() => {
                        setSavingRoutine(false);
                        setRoutineError(null);
                      }}
                      accessibilityRole="button"
                    >
                      <Text style={styles.secondaryText}>{t('editor.cancel', { ns: 'routines' })}</Text>
                    </Pressable>
                    <Pressable
                      testID="save-routine-submit"
                      style={({ pressed }) => [styles.routineFormButton, styles.primary, pressed && styles.primaryPressed]}
                      onPress={submitSaveRoutine}
                      accessibilityRole="button"
                    >
                      <Text style={styles.primaryText}>{t('editor.save', { ns: 'routines' })}</Text>
                    </Pressable>
                  </View>
                </View>
              ) : typing ? null : (
                <Pressable
                  style={({ pressed }) => [styles.routineButton, pressed && styles.pressedSoft]}
                  onPress={openSaveRoutine}
                  accessibilityRole="button"
                >
                  <Text style={styles.routineButtonText}>{t('saveFromWorkout', { ns: 'routines' })}</Text>
                </Pressable>
              )
            ) : null}

            {onSaveAndUpdateRoutine && !typing ? (
              <Pressable
                style={({ pressed }) => [styles.updateRoutineButton, pressed && styles.pressedSoft]}
                onPress={() => onSaveAndUpdateRoutine({ title, notes, visibility })}
                accessibilityRole="button"
              >
                <Text style={styles.updateRoutineText}>{t('finish.finishAndUpdateRoutine')}</Text>
              </Pressable>
            ) : null}

            <View style={styles.buttons}>
              <Pressable
                style={({ pressed }) => [styles.button, styles.secondary, pressed && styles.pressedSoft]}
                onPress={onBack}
                accessibilityRole="button"
              >
                <Text style={styles.secondaryText}>{t('finish.back')}</Text>
              </Pressable>
              <PressableScale
                style={({ pressed }) => [styles.button, styles.primary, pressed && styles.primaryPressed]}
                onPress={() => onSave({ title, notes, visibility })}
                accessibilityRole="button"
              >
                <Text style={styles.primaryText}>{t('finish.button')}</Text>
              </PressableScale>
            </View>
          </DismissKeyboard>
        </DragSheet>
        </View>
      </KeyboardAvoidingView>
      <ModalToastHost />
      </GestureHandlerRootView>
    </AppModal>
  );
}

/** Volume against last time, then the exercises that moved forward. Hidden when there is no history. */
function ComparisonSection({
  comparison,
  weightUnit,
  locale,
  styles,
}: {
  comparison: WorkoutComparison;
  weightUnit: WeightUnit;
  locale: string;
  styles: ReturnType<typeof createStyles>;
}) {
  const { t } = useTranslation('workout');
  const { volumeDeltaKg, volumeDeltaPct, progressedExercises } = comparison;
  if (volumeDeltaKg === null) return null;

  const sign = volumeDeltaKg > 0 ? '+' : volumeDeltaKg < 0 ? '−' : '±';
  const volume = `${sign}${formatVolume(Math.abs(volumeDeltaKg), weightUnit, locale)}`;
  const percent = volumeDeltaPct === null ? '' : ` (${sign}${Math.abs(volumeDeltaPct)} %)`;

  const records = (e: ExerciseComparison) =>
    [
      e.isTopWeightPr && t('finish.compare.recordWeight'),
      e.isE1rmPr && t('finish.compare.recordE1rm'),
      e.isSessionVolumePr && t('finish.compare.recordVolume'),
    ].filter(Boolean);

  return (
    <View style={styles.comparison} testID="finish-comparison">
      <Text style={styles.label}>{t('finish.compare.title')}</Text>
      <Text style={styles.comparisonVolume}>{t('finish.compare.volume', { delta: volume + percent })}</Text>
      {progressedExercises.map((e) => {
        const found = records(e);
        return (
          <Text key={e.exerciseId} style={styles.exerciseLine}>
            {found.length > 0
              ? t('finish.compare.record', { name: e.exerciseName, records: found.join(', ') })
              : t('finish.compare.progress', { name: e.exerciseName })}
          </Text>
        );
      })}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: colors.overlayTint,
  },
  sheetArea: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '85%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  sheetContent: { padding: spacing.screen, paddingBottom: 28, gap: 12, flexShrink: 1 },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  statsRow: { flexDirection: 'row', gap: 8 },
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
  body: { flexGrow: 0 },
  bodyContent: { gap: 12 },
  field: { gap: 5 },
  label: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  input: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontSize: 15,
  },
  notesInput: { minHeight: 72 },
  comparison: { gap: 4 },
  comparisonVolume: { fontSize: 15, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  exerciseList: { gap: 4, paddingTop: 2 },
  exerciseLine: { fontSize: 14, color: colors.textMuted },
  updateRoutineButton: {
    minHeight: 46,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  updateRoutineText: { color: colors.primary, fontWeight: '700', fontSize: 15 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 4 },
  routineButton: {
    minHeight: 46,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  routineButtonText: { color: colors.primary, fontWeight: '700', fontSize: 15 },
  routineForm: {
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  routineFormActions: { flexDirection: 'row', gap: 8 },
  routineFormButton: {
    flex: 1,
    minHeight: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  root: { flex: 1 },
  routineError: { color: colors.danger, fontSize: 13, fontWeight: '600' },
  routineSavedBanner: {
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    backgroundColor: colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  routineSavedText: { color: colors.success, fontWeight: '700', fontSize: 14, textAlign: 'center' },
  button: { flex: 1, minHeight: 46, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  secondary: { backgroundColor: colors.neutral },
  secondaryText: { color: colors.neutralText, fontWeight: '700', fontSize: 15 },
  primary: { backgroundColor: colors.primary },
  primaryPressed: { backgroundColor: colors.primaryPressed },
  primaryText: { color: colors.onPrimary, fontWeight: '700', fontSize: 15 },
  pressedSoft: { opacity: 0.75 },
});
