/** Editor for creating or changing a workout routine, with unsaved-change confirmation on both platforms. */
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, FlatList, Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { AppDb } from '@/db';
import type { Result } from '@/lib/result';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { AppModal, ClearableTextInput, ConfirmDialog, DismissKeyboard, ShakeView, ModalSafeArea } from '@/lib/ui';
import type { GuardedCancel } from '@/lib/useLeaveGuard';
import { ExerciseArtwork, ExerciseDetailScreen, ExercisePickerList, ExercisePickerScreen, getExerciseListItem } from '@/modules/exercises';
import {
  DragHandle,
  DragOverlay,
  type ExerciseArtworkData,
  moveItem,
  useExerciseDrag,
  useFullListStyle,
} from '@/modules/workout';

import { addToDraft, MAX_SETS, MIN_SETS, stepSets, type RoutineDraft } from './draft';
import { ROUTINE_ERRORS } from './errors';
import type { ExerciseDetails, RoutineView } from './routineStorage';

interface Props {
  /** The routine to edit, or null for a new one. */
  routine: RoutineView | null;
  /** Prefills a new routine, e.g. from a finished workout (#95). Ignored when `routine` is set. */
  initialDraft?: RoutineDraft;
  /** For the exercise picker. */
  db: AppDb;
  /** Signed-in (or offline) user id, for scoping recent exercises in the picker. */
  userId?: string;
  /** Names and picture data of exercises the user just picked, by id. */
  exerciseDetails: (ids: readonly string[]) => Map<string, ExerciseDetails>;
  onSave: (draft: RoutineDraft) => Result<string>;
  onDelete?: () => void;
  onClose: () => void;
  /** Reports whether the draft differs from its initial state, so the modal route can guard iOS pull-down. */
  onUnsavedChange?: (unsaved: boolean) => void;
  /** Exposes the guarded cancel flow so route-level leave prevention can ask before discarding. */
  cancelRef?: RefObject<GuardedCancel | null>;
}

interface Item {
  /** Stable key for the list and the drag, also for exercises not saved yet. */
  key: string;
  id?: string;
  exerciseId: string;
  name: string;
  artwork: ExerciseArtworkData;
  targetSets: number;
}

const NO_ARTWORK: ExerciseArtworkData = { hevyTemplateId: null, primaryMuscles: [], secondaryMuscles: [], equipment: null };

/** Name and picture of a picked exercise; blank if the library no longer has it. */
function detailsOf(details: Map<string, ExerciseDetails>, exerciseId: string) {
  const d = details.get(exerciseId);
  return { name: d?.name ?? '', artwork: d?.artwork ?? NO_ARTWORK };
}

let nextKey = 0;
const newKey = () => `new-${++nextKey}`;

/** True while the keyboard is up. Listens to `will` events on iOS too so layout follows the animation. */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const subs = [
      Keyboard.addListener('keyboardDidShow', () => setOpen(true)),
      Keyboard.addListener('keyboardDidHide', () => setOpen(false)),
    ];
    if (Platform.OS === 'ios') {
      subs.push(
        Keyboard.addListener('keyboardWillShow', () => setOpen(true)),
        Keyboard.addListener('keyboardWillHide', () => setOpen(false)),
      );
    }
    return () => {
      for (const sub of subs) sub.remove();
    };
  }, []);
  return open;
}

interface Snapshot {
  name: string;
  exercises: { exerciseId: string; targetSets: number }[];
}

function isSnapshotDirty(initial: Snapshot, name: string, items: readonly Item[]): boolean {
  if (name !== initial.name || items.length !== initial.exercises.length) return true;
  return items.some(
    (item, idx) =>
      item.exerciseId !== initial.exercises[idx]?.exerciseId ||
      item.targetSets !== initial.exercises[idx]?.targetSets,
  );
}

/** Make or change a routine: name, exercises in order (hold ≡ and drag) and sets per exercise. Saved on «Lagre». */
export function RoutineEditorScreen({
  routine,
  initialDraft,
  db,
  userId,
  exerciseDetails,
  onSave,
  onDelete,
  onClose,
  onUnsavedChange,
  cancelRef,
}: Props) {
  const { t } = useTranslation('routines');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [name, setName] = useState(routine?.name ?? initialDraft?.name ?? '');
  const [items, setItems] = useState<Item[]>(() => {
    if (routine) {
      return routine.exercises.map((e) => ({
        key: e.id,
        id: e.id,
        exerciseId: e.exerciseId,
        name: e.name,
        artwork: e.artwork,
        targetSets: e.targetSets,
      }));
    }
    if (!initialDraft) return [];
    const details = exerciseDetails(initialDraft.exercises.map((e) => e.exerciseId));
    return initialDraft.exercises.map((e) => ({
      key: newKey(),
      exerciseId: e.exerciseId,
      ...detailsOf(details, e.exerciseId),
      targetSets: e.targetSets,
    }));
  });
  const [picking, setPicking] = useState(false);
  const [previewExerciseId, setPreviewExerciseId] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [pendingDiscard, setPendingDiscard] = useState<{ proceed: () => void } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const [initial] = useState<Snapshot>(() => ({
    name,
    exercises: items.map(({ exerciseId, targetSets }) => ({ exerciseId, targetSets })),
  }));
  const hasUnsaved = isSnapshotDirty(initial, name, items);

  useEffect(() => {
    onUnsavedChange?.(hasUnsaved);
  }, [hasUnsaved, onUnsavedChange]);

  const cancel = useCallback(
    (proceed?: () => void) => {
      const finishClose = proceed ?? onClose;
      if (!hasUnsaved) return finishClose();
      setPendingDiscard((current) => current ?? { proceed: finishClose });
    },
    [hasUnsaved, onClose],
  );

  useEffect(() => {
    if (!cancelRef) return;
    cancelRef.current = cancel;
    return () => {
      cancelRef.current = null;
    };
  }, [cancel, cancelRef]);

  // Android back asks before throwing edits away when no child modal is open on top.
  const modalOpen = picking || previewExerciseId !== null || confirmingDelete || pendingDiscard !== null;
  useEffect(() => {
    if (modalOpen || !hasUnsaved) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      cancel();
      return true;
    });
    return () => sub.remove();
  }, [cancel, hasUnsaved, modalOpen]);

  const drag = useExerciseDrag(
    items.map((i) => ({ id: i.key, name: i.name })),
    (key, toIndex) =>
      setItems((prev) => {
        const from = prev.findIndex((i) => i.key === key);
        return from < 0 ? prev : moveItem(prev, from, toIndex);
      }),
  );
  const fullListStyle = useFullListStyle(drag);
  // A new, empty routine has the picker on the screen itself (#72); decided once, so it stays while exercises are added.
  const [embedded] = useState(() => !routine && !initialDraft);
  const keyboardOpen = useKeyboardOpen();
  const chosenList = useRef<FlatList<Item>>(null);
  const justPicked = useRef(false);

  const save = () => {
    const draft: RoutineDraft = {
      id: routine?.id,
      name,
      exercises: items.map(({ id, exerciseId, targetSets }) => ({ id, exerciseId, targetSets })),
    };
    const result = onSave(draft);
    if (result.ok) return onClose();
    setShakeKey((key) => key + 1);
    if (result.code === ROUTINE_ERRORS.nameMissing.code) setError(t('error.nameMissing'));
    else if (result.code === ROUTINE_ERRORS.nameTaken.code) setError(t('error.nameTaken', { name: name.trim() }));
    else if (result.code === ROUTINE_ERRORS.noExercises.code) setError(t('error.noExercises'));
    else setError(t('error.withCode', { ns: 'common', code: result.code }));
  };

  const addPicked = (exerciseIds: string[]) => {
    setPicking(false);
    const details = exerciseDetails(exerciseIds);
    const added = addToDraft({ name: '', exercises: [] }, exerciseIds).exercises;
    setItems((prev) => [
      ...prev,
      ...added.map((e) => ({ ...e, key: newKey(), ...detailsOf(details, e.exerciseId) })),
    ]);
    setError(null);
  };

  const togglePicked = (exerciseId: string) => {
    if (items.some((i) => i.exerciseId === exerciseId)) {
      setItems((prev) => prev.filter((i) => i.exerciseId !== exerciseId));
    } else {
      justPicked.current = true;
      addPicked([exerciseId]);
    }
  };

  const changeSets = (key: string, delta: number) =>
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, targetSets: stepSets(i.targetSets, delta) } : i)));

  return (
    <DismissKeyboard>
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable onPress={() => cancel()} hitSlop={12}>
            <Text style={styles.link}>{t('editor.cancel')}</Text>
          </Pressable>
          <Text style={styles.title}>{routine ? t('editor.editTitle') : t('editor.newTitle')}</Text>
          <Pressable onPress={save} hitSlop={12} style={({ pressed }) => [styles.save, pressed && styles.savePressed]}>
            <Text style={styles.saveText}>{t('editor.save')}</Text>
          </Pressable>
        </View>

        <ClearableTextInput
          style={styles.name}
          placeholder={t('editor.namePlaceholder')}
          placeholderTextColor={colors.placeholder}
          value={name}
          onChangeText={(v) => {
            setName(v);
            setError(null);
          }}
          maxLength={200}
        />
        {error && (
          <ShakeView shakeKey={shakeKey}>
            <Text style={styles.error}>{error}</Text>
          </ShakeView>
        )}

        <View style={embedded ? [styles.chosen, keyboardOpen && styles.chosenKeyboard] : styles.flex}>
          <Animated.View style={[embedded ? styles.shrink : styles.flex, fullListStyle]}>
            <FlatList
              ref={chosenList}
              style={embedded ? styles.shrink : styles.flex}
              onContentSizeChange={() => {
                // Keep the exercise just picked in view in the short list.
                if (!embedded || !justPicked.current) return;
                justPicked.current = false;
                chosenList.current?.scrollToEnd();
              }}
              scrollEnabled={!drag.dragging}
              contentContainerStyle={styles.list}
              data={items}
              keyExtractor={(i) => i.key}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              renderItem={({ item, index }) => (
                <View style={styles.row}>
                  <View style={styles.rowLine}>
                    <DragHandle drag={drag} index={index}>
                      <View accessibilityLabel={t('reorder.handle', { ns: 'workout' })} style={styles.move}>
                        <Text style={styles.moveText}>≡</Text>
                      </View>
                    </DragHandle>
                    <ExerciseArtwork {...item.artwork} size={36} />
                    <Text style={[styles.exerciseName, styles.flex]} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('editor.remove', { name: item.name })}
                      onPress={() => setItems((prev) => prev.filter((i) => i.key !== item.key))}
                      hitSlop={6}
                      style={styles.remove}
                    >
                      <Text style={styles.removeText}>✕</Text>
                    </Pressable>
                  </View>
                  <View style={[styles.rowLine, styles.goal]}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('editor.fewerSets')}
                      disabled={item.targetSets <= MIN_SETS}
                      onPress={() => changeSets(item.key, -1)}
                      hitSlop={6}
                      style={styles.step}
                    >
                      <Text style={[styles.stepText, item.targetSets <= MIN_SETS && styles.disabled]}>−</Text>
                    </Pressable>
                    <Text style={styles.sets}>{t('editor.sets', { count: item.targetSets })}</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('editor.moreSets')}
                      disabled={item.targetSets >= MAX_SETS}
                      onPress={() => changeSets(item.key, 1)}
                      hitSlop={6}
                      style={styles.step}
                    >
                      <Text style={[styles.stepText, item.targetSets >= MAX_SETS && styles.disabled]}>+</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            />
          </Animated.View>
          <DragOverlay drag={drag} />
        </View>

        {embedded ? (
          <View style={styles.picker}>
            <ExercisePickerList
              db={db}
              userId={userId}
              selected={items.map((i) => i.exerciseId)}
              onToggle={togglePicked}
              onCreated={togglePicked}
              hideFilters={keyboardOpen}
              onShowExercise={(exerciseId) => {
                Keyboard.dismiss();
                setPreviewExerciseId(exerciseId);
              }}
            />
          </View>
        ) : (
          <View style={styles.bottomBar}>
            <Pressable
              testID="routine-add-exercises"
              style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
              onPress={() => setPicking(true)}
              accessibilityRole="button"
            >
              <Text style={styles.addText}>{t('editor.addExercises')}</Text>
            </Pressable>
            {/* Outside the list, so it can be reached however many exercises there are (#76). */}
            {routine && onDelete ? (
              <Pressable
                style={({ pressed }) => [styles.deleteButton, pressed && styles.pressed]}
                onPress={() => setConfirmingDelete(true)}
                accessibilityRole="button"
              >
                <Text style={styles.deleteText}>{t('editor.delete')}</Text>
              </Pressable>
            ) : null}
          </View>
        )}

        <AppModal
          visible={picking || previewExerciseId !== null}
          animationType="slide"
          onRequestClose={() => {
            if (previewExerciseId) setPreviewExerciseId(null);
            else setPicking(false);
          }}
        >
          <ModalSafeArea>
            {/* Stays mounted while the modal closes, so iOS does not slide down an empty sheet. */}
            {embedded ? null : (
              <View style={[styles.flex, previewExerciseId ? styles.hidden : null]}>
                <ExercisePickerScreen
                  db={db}
                  userId={userId}
                  onShowExercise={(exerciseId) => setPreviewExerciseId(exerciseId)}
                  onConfirm={(ids) => {
                    setPreviewExerciseId(null);
                    addPicked(ids);
                  }}
                  onCancel={() => {
                    setPreviewExerciseId(null);
                    setPicking(false);
                  }}
                />
              </View>
            )}
            {previewExerciseId ? (
              <ExerciseDetailScreen
                exercise={getExerciseListItem(db, previewExerciseId)}
                onBack={() => setPreviewExerciseId(null)}
              />
            ) : null}
          </ModalSafeArea>
        </AppModal>

        {/* Rendered here, not via the root-level confirm(): this screen is a native modal route, and on iOS a Modal
            from the root cannot be presented on top of it. */}
        {confirmingDelete ? (
          <ConfirmDialog
            title={t('editor.deleteTitle')}
            message={t('editor.deleteMessage', { name: routine?.name ?? '' })}
            confirmLabel={t('editor.deleteConfirm')}
            cancelLabel={t('editor.keepEditing')}
            destructive
            onConfirm={() => {
              setConfirmingDelete(false);
              onDelete?.();
            }}
            onCancel={() => setConfirmingDelete(false)}
          />
        ) : null}

        {pendingDiscard ? (
          <ConfirmDialog
            title={t('editor.discardTitle')}
            message={t('editor.discardMessage')}
            confirmLabel={t('editor.discard')}
            cancelLabel={t('editor.continueEditing')}
            destructive
            onConfirm={() => {
              const { proceed } = pendingDiscard;
              setPendingDiscard(null);
              proceed();
            }}
            onCancel={() => setPendingDiscard(null)}
          />
        ) : null}
      </SafeAreaView>
    </DismissKeyboard>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    hidden: { display: 'none' },
    shrink: { flexGrow: 0, flexShrink: 1 },
    // About two chosen exercises, one while typing, so the search results stay on screen.
    // zIndex: the dragged bubbles may reach below this short list, and must be drawn over the picker.
    chosen: { maxHeight: 210, zIndex: 1 },
    chosenKeyboard: { maxHeight: 112 },
    picker: { flex: 1, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.screen,
      paddingVertical: 12,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    link: { color: colors.primary, fontSize: 15, fontWeight: '600' },
    title: { fontSize: 17, fontWeight: '700', color: colors.text },
    save: {
      minHeight: 38,
      paddingVertical: 8,
      paddingHorizontal: 15,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
      justifyContent: 'center',
    },
    savePressed: { backgroundColor: colors.primaryPressed },
    saveText: { color: colors.onPrimary, fontWeight: '700' },
    name: {
      marginHorizontal: spacing.screen,
      marginTop: 12,
      paddingHorizontal: 14,
      paddingVertical: 11,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      fontSize: 16,
      fontWeight: '600',
      color: colors.text,
    },
    error: { marginHorizontal: spacing.screen, marginTop: 8, color: colors.danger },
    list: { padding: spacing.screen, paddingTop: 12, gap: 8 },
    row: { gap: 6, padding: 10, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
    rowLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    goal: { paddingLeft: 40 },
    move: { width: 34, height: 34, borderRadius: radius.sm, backgroundColor: colors.neutral, alignItems: 'center', justifyContent: 'center' },
    moveText: { fontSize: 18, color: colors.neutralText },
    exerciseName: { fontSize: 16, fontWeight: '700', color: colors.text },
    step: { width: 32, height: 32, borderRadius: radius.sm, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
    stepText: { fontSize: 18, fontWeight: '700', color: colors.primary },
    disabled: { color: colors.textMuted },
    sets: { minWidth: 44, textAlign: 'center', fontVariant: ['tabular-nums'], fontWeight: '600', color: colors.text },
    remove: { width: 28, alignItems: 'center' },
    removeText: { fontSize: 16, color: colors.textMuted },
    bottomBar: {
      flexDirection: 'row',
      gap: spacing.compact,
      paddingHorizontal: spacing.screen,
      paddingVertical: 10,
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    addButton: {
      flex: 1,
      minHeight: 48,
      paddingHorizontal: 16,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    addText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
    deleteButton: {
      minHeight: 46,
      paddingHorizontal: 14,
      borderRadius: radius.md,
      backgroundColor: colors.dangerSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    deleteText: { color: colors.danger, fontSize: 15, fontWeight: '700' },
    pressed: { opacity: 0.8 },
  });
