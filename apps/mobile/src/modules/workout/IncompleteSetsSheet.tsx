/** Sheet from «Fullfør» listing unfinished sets so each can be filled, ticked or removed. */
import { BlurView } from 'expo-blur';
import { SymbolView } from 'expo-symbols';
import { useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';

import type { Result } from '@/lib/result';
import { isAssisted } from '@/lib/setRules';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { AppModal, DismissKeyboard, DragSheet, LIST_EXITING, LIST_LAYOUT, ModalToastHost, PressableScale, useSheetInsets } from '@/lib/ui';
import { ExerciseArtwork } from '@/modules/exercises';

import type { SetValues, WorkoutSet, WorkoutView } from './storage';
import { SetRow } from './SetRow';
import { requiredFieldsFor, type SetField, setFieldsFor } from './setFields';

interface Props {
  workout: WorkoutView;
  previousSets: Map<string, SetValues[]>;
  onChangeSet: (setId: string, values: Partial<SetValues>, completed?: boolean) => Result;
  /** Leaves a set out of the finished workout; the workout itself keeps it until «Fullfør». */
  onDeleteSet: (setId: string) => void;
  /** ✕ on an exercise: leaves it out with all its sets, at once and without a question. */
  onRemoveExercise?: (workoutExerciseId: string) => void;
  /** «Fortsett økten»: closes the sheet; whatever was removed here comes back. */
  onClose: () => void;
  /** «Fullfør økt»: saves; sets still not done are dropped. */
  onFinish: () => void;
}

/**
 * Opens from «Fullfør» when sets are not done: only those sets, per exercise,
 * so each can be filled and ticked (it leaves the list) or removed.
 */
export function IncompleteSetsSheet({
  workout,
  previousSets,
  onChangeSet,
  onDeleteSet,
  onRemoveExercise,
  onClose,
  onFinish,
}: Props) {
  const { t } = useTranslation('workout');
  const { colors, scheme } = useTheme();
  const insets = useSheetInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const flushersRef = useRef(new Map<string, () => boolean>());
  const registerFlusher = useCallback((setId: string, flush: (() => boolean) | null) => {
    if (flush) flushersRef.current.set(setId, flush);
    else flushersRef.current.delete(setId);
  }, []);
  const flushPendingEdits = (): boolean => {
    let allOk = true;
    for (const flush of flushersRef.current.values()) {
      if (!flush()) allOk = false;
    }
    if (allOk) Keyboard.dismiss();
    return allOk;
  };
  const handleClose = () => {
    if (!flushPendingEdits()) return;
    onClose();
  };
  const handleFinish = () => {
    if (!flushPendingEdits()) return;
    onFinish();
  };
  const groups = workout.exercises
    .map((e) => ({ exercise: e, open: e.sets.map((s, i) => ({ set: s, i })).filter(({ set }) => set.completedAt === null) }))
    .filter((g) => g.open.length > 0);
  const count = groups.reduce((n, g) => n + g.open.length, 0);
  const completedCount = workout.exercises.reduce(
    (n, e) => n + e.sets.filter((s) => s.completedAt !== null).length,
    0,
  );
  const title =
    count > 0
      ? t('finish.incompleteTitle', { count })
      : completedCount > 0
        ? t('finish.allDone')
        : t('finish.emptyTitle');
  const subtitle =
    count > 0
      ? t('finish.incompleteMessage', { count })
      : completedCount === 0
        ? t('finish.emptyMessage')
        : null;

  return (
    <AppModal transparent animationType="fade" onRequestClose={handleClose}>
      <GestureHandlerRootView style={styles.root}>
      {/* Same frosted look as moving exercises; Android's blur hides what is under it, so a tint there. */}
      {Platform.OS === 'ios' ? (
        <BlurView intensity={30} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.tint]} />
      )}
      <KeyboardAvoidingView
        style={[styles.backdrop, { paddingTop: insets.top }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} accessibilityLabel={t('finish.continue')} />
        <View style={styles.sheetArea} pointerEvents="box-none">
        <DragSheet onDismiss={handleClose} style={styles.sheet} testID="incomplete-sets">
          <DismissKeyboard style={[styles.sheetContent, { paddingBottom: Math.max(24, insets.bottom + 12) }]}>
            <Text style={styles.title}>{title}</Text>
            {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
            <ScrollView
              style={styles.list}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              {/* Removed sets and exercises fade out and the rest glides up, instead of vanishing at once. */}
              {groups.map(({ exercise, open }) => {
                const fields = setFieldsFor(exercise.type);
                const previous = previousSets.get(exercise.exerciseId) ?? [];
                return (
                  <Animated.View key={exercise.id} style={styles.card} layout={LIST_LAYOUT} exiting={LIST_EXITING}>
                    <View style={styles.exerciseHeader}>
                      <ExerciseArtwork {...exercise.artwork} size={40} />
                      <Text style={styles.exerciseName}>{exercise.name}</Text>
                      {onRemoveExercise && (
                        <Pressable
                          style={({ pressed }) => [styles.exerciseRemove, pressed && styles.removePressed]}
                          onPress={() => onRemoveExercise(exercise.id)}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel={t('finish.removeExerciseLabel', { name: exercise.name })}
                        >
                          <SymbolView
                            name={{ ios: 'xmark', android: 'close', web: 'close' }}
                            tintColor={colors.danger}
                            size={18}
                          />
                        </Pressable>
                      )}
                    </View>
                    {open.map(({ set, i }) => (
                      <Animated.View key={set.id} layout={LIST_LAYOUT} exiting={LIST_EXITING}>
                        <IncompleteSetRow
                          index={i}
                          set={set}
                          fields={fields}
                          required={requiredFieldsFor(exercise.type)}
                          assisted={isAssisted(exercise.type)}
                          previous={previous[i] ?? null}
                          onChangeSet={onChangeSet}
                          onDeleteSet={onDeleteSet}
                          onRegisterFlusher={registerFlusher}
                        />
                      </Animated.View>
                    ))}
                  </Animated.View>
                );
              })}
            </ScrollView>
            <View style={styles.buttons}>
              <Pressable style={[styles.button, styles.secondary]} onPress={handleClose} accessibilityRole="button">
                <Text style={styles.secondaryText}>{t('finish.continue')}</Text>
              </Pressable>
              <PressableScale
                style={({ pressed }) => [styles.button, styles.primary, pressed && styles.primaryPressed]}
                onPress={handleFinish}
                accessibilityRole="button"
              >
                <Text style={styles.primaryText}>{t('finish.confirm')}</Text>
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

function IncompleteSetRow({
  index,
  set,
  fields,
  required,
  assisted,
  previous,
  onChangeSet,
  onDeleteSet,
  onRegisterFlusher,
}: {
  index: number;
  set: WorkoutSet;
  fields: SetField[];
  required: SetField[];
  assisted: boolean;
  previous: SetValues | null;
  onChangeSet: (setId: string, values: Partial<SetValues>, completed?: boolean) => Result;
  onDeleteSet: (setId: string) => void;
  onRegisterFlusher: (setId: string, flush: (() => boolean) | null) => void;
}) {
  const onChange = useCallback(
    (values: Partial<SetValues>, completed?: boolean) => onChangeSet(set.id, values, completed),
    [onChangeSet, set.id],
  );
  // Every set here can go, also an exercise's last one: it is only left out until «Fullfør».
  const onDelete = useCallback(() => onDeleteSet(set.id), [onDeleteSet, set.id]);
  const registerFlush = useCallback(
    (flush: (() => boolean) | null) => onRegisterFlusher(set.id, flush),
    [onRegisterFlusher, set.id],
  );
  return (
    <SetRow
      index={index}
      set={set}
      fields={fields}
      required={required}
      assisted={assisted}
      previous={previous}
      canDelete
      onChange={onChange}
      onDelete={onDelete}
      registerFlush={registerFlush}
    />
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  root: { flex: 1 },
  tint: { backgroundColor: colors.overlayTint },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheetArea: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '80%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderTopWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.text,
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 12,
  },
  sheetContent: { padding: spacing.screen, paddingBottom: 24, gap: 8, flexShrink: 1 },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  subtitle: { color: colors.textMuted, fontSize: 13 },
  list: { flexGrow: 0 },
  listContent: { gap: 8, paddingVertical: 6 },
  card: {
    padding: spacing.compact,
    borderRadius: radius.lg,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 2,
  },
  exerciseHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 2 },
  exerciseName: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 2 },
  exerciseRemove: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 15 },
  removePressed: { opacity: 0.6 },
  buttons: { flexDirection: 'row', gap: 8, marginTop: 6 },
  button: { flex: 1, minHeight: 46, paddingVertical: 12, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  secondary: { backgroundColor: colors.neutral },
  secondaryText: { fontWeight: '700', color: colors.text },
  primary: { backgroundColor: colors.primary },
  primaryPressed: { backgroundColor: colors.primaryPressed },
  primaryText: { fontWeight: '700', color: colors.onPrimary },
});
