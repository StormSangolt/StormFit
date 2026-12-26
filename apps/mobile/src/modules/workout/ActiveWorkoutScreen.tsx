/** The active workout screen: exercises, set rows, rest timer, notes, reorder and finish. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import type { SetKind, Visibility } from '@/db/schema';
import { PUSH_COOLDOWN_MS } from '@/lib/navigation';
import type { Result } from '@/lib/result';
import { radius, type ThemeColors, useTheme } from '@/lib/theme';
import { confirm, DismissKeyboard, LIST_LAYOUT, NORMAL_MS, PRESSED, ScreenSafeArea } from '@/lib/ui';

import { ActiveWorkoutHeader } from './ActiveWorkoutHeader';
import { applySetChange } from './applySetChange';
import { confirmDiscardWorkout } from './confirmDiscard';
import { DragOverlay, useExerciseDrag, useFullListStyle } from './ExerciseDrag';
import { ExerciseCard, type TextInputHandle } from './ExerciseCard';
import { ExerciseMenu } from './ExerciseMenu';
import { FinishSheets, useFinishFlow } from './FinishFlow';
import { KeypadPanel } from './KeypadPanel';
import type { DeletedSet, FinishDetails, SetValues, WorkoutComparison, WorkoutExerciseView, WorkoutView } from './storage';
import { NumberKeypad } from './NumberKeypad';
import { RestPicker } from './RestPicker';
import type { RestTimer } from './restTimer';
import { RestTimerBar } from './RestTimerBar';
import { SetKindPicker } from './SetKindPicker';
import { nextOpenSet, setFieldsFor } from './setFields';
import type { WeightSuggestion } from './weightSuggestion';
import { PrNotice, type PrNoticeData } from './PrNotice';
import { UndoBar } from './UndoBar';
import { useKeypad } from './useKeypad';

const EMPTY_PREVIOUS: SetValues[] = [];
const NO_PR_SETS: ReadonlySet<string> = new Set();

/** What «Angre» takes back: a deleted set, or an exercise moved by «Opptatt». */
type Undo =
  | { kind: 'set'; deleted: DeletedSet; n: number }
  | { kind: 'move'; workoutExerciseId: string; name: string; from: number };

interface Props {
  workout: WorkoutView;
  /** Last time's sets per exercise id (see getPreviousSets). */
  previousSets: Map<string, SetValues[]>;
  /** Per workout exercise id (see getWeightSuggestions). */
  weightSuggestions?: Map<string, WeightSuggestion>;
  restTimer: RestTimer;
  /** Rest seconds per exercise id; missing means the timer is off. */
  restByExercise: Record<string, number>;
  onSetRest: (exerciseId: string, restSec: number | null) => Result;
  onAddExercises: () => void;
  /** Opens the picker to replace an exercise in the workout (#28). */
  onReplaceExercise?: (workoutExerciseId: string) => void;
  /** Removes an exercise and its sets, after the user has confirmed (#161). */
  onRemoveExercise?: (workoutExerciseId: string) => void;
  /** Opens the exercise page (#33) after saving pending drafts; the workout stays open underneath. */
  onOpenExercise?: (exerciseId: string) => void;
  onMinimize: () => void;
  onChangeSet: (setId: string, values: Partial<SetValues>, completed?: boolean) => Result;
  /** Changes a set's kind (normal, warmup, drop, failure) (#150). */
  onChangeSetKind?: (setId: string, kind: SetKind) => Result;
  /** Saves an exercise note (#33). */
  onChangeExerciseNotes?: (workoutExerciseId: string, notes: string) => Result;
  onAddSet: (workoutExerciseId: string) => void;
  /** Deletes a set; returns it as it was, or null if that failed. */
  onDeleteSet: (setId: string) => DeletedSet | null;
  /** «Angre»: puts a deleted set back. */
  onRestoreSet: (deleted: DeletedSet) => void;
  /** Saves the workout (with optional title/notes from summary); «Økt lagret» shows only when it worked. */
  onFinish: (details?: FinishDetails) => Result<unknown>;
  /** Saves who can see the workout, chosen on the finish summary (#12). */
  onChangeVisibility?: (visibility: Visibility) => void;
  /** «Lagre som rutine» from the finish summary without leaving it (#292). */
  onSaveAsRoutine?: (workout: WorkoutView, name: string) => Result<unknown>;
  /** Name the workout was already saved under as a routine; the summary then shows «Lagret» instead of the button. */
  savedRoutineName?: string | null;
  routineNameTakenCode?: string;
  /** When set, the finish summary offers «Fullfør og oppdater rutinen» (#110). */
  onFinishAndUpdateRoutine?: (details?: FinishDetails) => Result<unknown>;
  /** Compares the workout with earlier ones for the finish summary (#154). */
  compareWorkout?: (workout: WorkoutView) => WorkoutComparison | null;
  /** Moves an exercise (drag, «Opptatt» and its «Angre»). */
  onMoveExercise: (workoutExerciseId: string, toIndex: number) => Result | void;
  onDiscard: () => void;
  /** Ticked sets that are personal records; they get a «PR» badge (#30). */
  prSetIds?: ReadonlySet<string>;
  /** The set that just became a personal record: shows a short live notice (#30). */
  prNotice?: PrNoticeData | null;
  onDismissPrNotice?: () => void;
}

export function ActiveWorkoutScreen({
  workout,
  previousSets,
  weightSuggestions,
  restTimer,
  restByExercise,
  onSetRest,
  onAddExercises,
  onReplaceExercise,
  onRemoveExercise,
  onOpenExercise,
  onMinimize,
  onChangeSet,
  onChangeSetKind,
  onChangeExerciseNotes,
  onAddSet,
  onDeleteSet,
  onRestoreSet,
  onFinish,
  onChangeVisibility,
  onSaveAsRoutine,
  savedRoutineName,
  routineNameTakenCode,
  onFinishAndUpdateRoutine,
  compareWorkout,
  onDiscard,
  onMoveExercise,
  prSetIds = NO_PR_SETS,
  prNotice = null,
  onDismissPrNotice,
}: Props) {
  const { t } = useTranslation('workout');
  const { colors: themeColors } = useTheme();
  const styles = useMemo(() => createStyles(themeColors), [themeColors]);
  const [menuFor, setMenuFor] = useState<{ workoutExerciseId: string; name: string } | null>(null);
  const [undo, setUndo] = useState<Undo | null>(null);
  const moveRef = useRef(onMoveExercise);
  useEffect(() => {
    moveRef.current = onMoveExercise;
  });
  // Stable for memo on ExerciseCard.
  const moveExercise = useCallback((workoutExerciseId: string, toIndex: number) => {
    // A new order by hand makes the old place from «Opptatt» meaningless.
    setUndo((current) => (current?.kind === 'move' ? null : current));
    moveRef.current(workoutExerciseId, toIndex);
  }, []);
  const drag = useExerciseDrag(
    workout.exercises.map((e) => ({ id: e.id, name: e.name })),
    moveExercise,
  );
  const fullListStyle = useFullListStyle(drag);
  const exerciseOrderKey = workout.exercises.map((e) => e.id).join(',');

  const flatListRef = useRef<FlatList<WorkoutExerciseView>>(null);
  const inputRefs = useRef(new Map<string, TextInputHandle>());
  const flushersRef = useRef(new Map<string, () => boolean>());
  const workoutRef = useRef(workout);
  const prNoticeRef = useRef(prNotice);
  const dismissPrNoticeRef = useRef(onDismissPrNotice);
  useEffect(() => {
    prNoticeRef.current = prNotice;
    dismissPrNoticeRef.current = onDismissPrNotice;
  });
  const callbacksRef = useRef({ onChangeSet, onDeleteSet, onAddSet, onChangeExerciseNotes });
  useEffect(() => {
    workoutRef.current = workout;
    callbacksRef.current = { onChangeSet, onDeleteSet, onAddSet, onChangeExerciseNotes };
  });

  // Stable callbacks so standard memo on ExerciseCard and BoundSetRow skips unchanged rows even when parent passes inline lambdas.
  const handleChangeSet = useCallback((setId: string, values: Partial<SetValues>, completed?: boolean): Result => {
    const result = callbacksRef.current.onChangeSet(setId, values, completed);
    if (result.ok) {
      workoutRef.current = applySetChange(workoutRef.current, setId, values, completed);
    }
    return result;
  }, []);

  const stableAddSet = useCallback((workoutExerciseId: string) => callbacksRef.current.onAddSet(workoutExerciseId), []);
  const hasChangeExerciseNotes = onChangeExerciseNotes !== undefined;
  const stableChangeExerciseNotes = useCallback(
    (workoutExerciseId: string, notes: string): Result =>
      callbacksRef.current.onChangeExerciseNotes?.(workoutExerciseId, notes) ?? { ok: true, value: undefined },
    [],
  );

  const [restFor, setRestFor] = useState<{ exerciseId: string; name: string } | null>(null);
  const [setKindFor, setSetKindFor] = useState<{ setId: string; kind: SetKind } | null>(null);

  const finish = useFinishFlow({ workout, workoutRef, onDiscard });
  const { showIncomplete, showSummary } = finish;

  const dismissUndo = useCallback(() => setUndo(null), []);
  const openRest = useCallback((exerciseId: string, name: string) => setRestFor({ exerciseId, name }), []);
  const openSetKind = useCallback((setId: string, kind: SetKind) => setSetKindFor({ setId, kind }), []);

  const registerInput = useCallback((setId: string, fieldIndex: number, input: TextInputHandle | null) => {
    const key = `${setId}:${fieldIndex}`;
    if (input) inputRefs.current.set(key, input);
    else inputRefs.current.delete(key);
  }, []);

  const registerFlusher = useCallback((key: string, flush: (() => boolean) | null) => {
    if (flush) flushersRef.current.set(key, flush);
    else flushersRef.current.delete(key);
  }, []);

  /** Commits any uncommitted set/note drafts and dismisses the keyboard (#179). */
  const flushPendingEdits = useCallback((): boolean => {
    let allOk = true;
    for (const flush of flushersRef.current.values()) {
      if (!flush()) allOk = false;
    }
    if (allOk) Keyboard.dismiss();
    return allOk;
  }, []);

  const focusedTargetRef = useRef<{ exerciseIndex: number; setIndex?: number; setCount?: number } | null>(null);
  const keypadScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (keypadScrollTimerRef.current !== null) clearTimeout(keypadScrollTimerRef.current);
    },
    [],
  );

  const scrollToFocused = useCallback((target: { exerciseIndex: number; setIndex?: number; setCount?: number }) => {
    const { exerciseIndex, setIndex, setCount } = target;
    if (exerciseIndex < 0 || exerciseIndex >= workoutRef.current.exercises.length) return;
    // The note: the card goes to the top, so its name and sets stay in sight above the keyboard (#378).
    if (setIndex === undefined) {
      flatListRef.current?.scrollToIndex({ index: exerciseIndex, viewPosition: 0, viewOffset: 12, animated: true });
      return;
    }
    // Android scrolls a focused field into view by itself. On iOS, earlier sets go near the top and later ones
    // near the bottom of what is visible above the keypad.
    const viewPosition =
      Platform.OS === 'ios' && setCount && setCount > 1
        ? Math.min(0.85, 0.15 + (setIndex / (setCount - 1)) * 0.7)
        : 0.25;
    flatListRef.current?.scrollToIndex({ index: exerciseIndex, viewPosition, animated: true });
  }, []);

  const focusExercise = useCallback(
    (exerciseIndex: number, setIndex?: number, setCount?: number) => {
      const target = { exerciseIndex, setIndex, setCount };
      focusedTargetRef.current = target;
      scrollToFocused(target);
    },
    [scrollToFocused],
  );

  // The list only becomes short enough to scroll the note's card to the top once the keyboard is up.
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      const target = focusedTargetRef.current;
      if (target && target.setIndex === undefined) scrollToFocused(target);
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      if (focusedTargetRef.current?.setIndex === undefined) focusedTargetRef.current = null;
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [scrollToFocused]);

  const onKeypadHeightChange = useCallback(() => {
    if (keypadScrollTimerRef.current !== null) clearTimeout(keypadScrollTimerRef.current);
    // Re-scroll once the keypad panel finishes growing and shrinks the list viewport.
    keypadScrollTimerRef.current = setTimeout(() => {
      keypadScrollTimerRef.current = null;
      if (focusedTargetRef.current) scrollToFocused(focusedTargetRef.current);
    }, NORMAL_MS);
  }, [scrollToFocused]);

  const advanceInput = useCallback((setId: string, fieldIndex: number) => {
    const exercises = workoutRef.current.exercises;
    for (let eIdx = 0; eIdx < exercises.length; eIdx++) {
      const ex = exercises[eIdx]!;
      const sIdx = ex.sets.findIndex((s) => s.id === setId);
      if (sIdx === -1) continue;
      const fields = setFieldsFor(ex.type);
      if (fieldIndex + 1 < fields.length) {
        inputRefs.current.get(`${setId}:${fieldIndex + 1}`)?.focus();
        return;
      }
      const nextSet = ex.sets[sIdx + 1];
      if (nextSet) {
        inputRefs.current.get(`${nextSet.id}:0`)?.focus();
        return;
      }
      return;
    }
  }, []);

  const { keypad, onKeypad, dismissKeypad } = useKeypad();
  const keypadOpenRef = useRef(false);
  useEffect(() => {
    keypadOpenRef.current = keypad !== null;
  });

  // With the keypad open, ticking a set goes on to the next one that is not done (#300). Otherwise the cursor never
  // jumps by itself: the keypad stays closed, and the system keyboard goes away.
  const onSetCompleted = useCallback((setId: string) => {
    const next = keypadOpenRef.current ? nextOpenSet(workoutRef.current.exercises, setId) : null;
    const input = next && inputRefs.current.get(`${next.id}:0`);
    if (input) input.focus();
    else Keyboard.dismiss();
  }, []);

  // Leaving for the exercise picker blurs the field, so the keypad does not take its back button.
  const replaceRef = useRef(onReplaceExercise);
  useEffect(() => {
    replaceRef.current = onReplaceExercise;
  });
  // The picker takes a moment to cover the screen; «Finish» tapped meanwhile would open its sheet on top of the picker.
  const leftForPickerAt = useRef(-Infinity);
  const replaceExercise = useCallback((workoutExerciseId: string) => {
    leftForPickerAt.current = Date.now();
    Keyboard.dismiss();
    replaceRef.current?.(workoutExerciseId);
  }, []);
  const addExercises = () => {
    leftForPickerAt.current = Date.now();
    Keyboard.dismiss();
    onAddExercises();
  };

  const deleteSet = useCallback((setId: string, n: number, undoable: boolean) => {
    const deleted = callbacksRef.current.onDeleteSet(setId);
    setUndo(deleted && undoable ? { kind: 'set', deleted, n } : null);
  }, []);

  const confirmDiscard = () => confirmDiscardWorkout(t, onDiscard);

  const removeRef = useRef(onRemoveExercise);
  useEffect(() => {
    removeRef.current = onRemoveExercise;
  });
  const hasRemoveExercise = onRemoveExercise !== undefined;
  // Stable for memo on ExerciseCard.
  const confirmRemoveExercise = useCallback(
    (workoutExerciseId: string, name: string) => {
      void confirm({
        title: t('active.removeTitle'),
        message: t('active.removeMessage', { name }),
        cancelLabel: t('set.cancel'),
        confirmLabel: t('active.removeConfirm'),
        destructive: true,
      }).then((confirmed) => {
        if (!confirmed) return;
        // «Angre» and the record notice must not outlive the sets they are about.
        setUndo((current) =>
          current?.kind === 'move' || current?.deleted.workoutExerciseId === workoutExerciseId ? null : current,
        );
        const removed = workoutRef.current.exercises.find((e) => e.id === workoutExerciseId);
        if (removed?.sets.some((s) => s.id === prNoticeRef.current?.setId)) dismissPrNoticeRef.current?.();
        removeRef.current?.(workoutExerciseId);
      });
    },
    [t],
  );

  const openMenu = useCallback((workoutExerciseId: string, name: string) => {
    Keyboard.dismiss();
    setMenuFor({ workoutExerciseId, name });
  }, []);
  const menuIndex = menuFor ? workout.exercises.findIndex((e) => e.id === menuFor.workoutExerciseId) : -1;
  const hasNext = menuIndex >= 0 && menuIndex < workout.exercises.length - 1;

  /** «Opptatt» (#171): the next exercise goes first. */
  const swapWithNext = (workoutExerciseId: string, name: string, index: number) => {
    if (onMoveExercise(workoutExerciseId, index + 1)?.ok === false) return;
    setUndo({ kind: 'move', workoutExerciseId, name, from: index });
  };

  const undoId = undo ? (undo.kind === 'set' ? undo.deleted.set.id : `${undo.workoutExerciseId}:${undo.from}`) : '';
  const undoBar = undo ? (
    <UndoBar
      key={undoId}
      id={undoId}
      message={undo.kind === 'set' ? t('set.deleted', { n: undo.n }) : t('menu.moved', { name: undo.name })}
      onUndo={() => {
        if (undo.kind === 'set') onRestoreSet(undo.deleted);
        else onMoveExercise(undo.workoutExerciseId, undo.from);
        setUndo(null);
      }}
      onDismiss={dismissUndo}
    />
  ) : null;

  const openExerciseRef = useRef(onOpenExercise);
  useEffect(() => {
    openExerciseRef.current = onOpenExercise;
  });
  const hasOpenExercise = onOpenExercise !== undefined;
  // Stable for memo on ExerciseCard; an invalid draft stays on screen so its field can show the error.
  const openExercise = useCallback(
    (exerciseId: string) => {
      if (!flushPendingEdits()) return;
      openExerciseRef.current?.(exerciseId);
    },
    [flushPendingEdits],
  );

  const handleMinimize = () => {
    if (!flushPendingEdits()) return;
    onMinimize();
  };

  const confirmFinish = () => {
    const sinceLeft = Date.now() - leftForPickerAt.current;
    if (sinceLeft >= 0 && sinceLeft < PUSH_COOLDOWN_MS) return;
    if (!flushPendingEdits()) return;
    finish.start();
  };

  return (
    // iOS only: on Android the wrapper would take the drag from the list while the keypad is open (#163).
    <DismissKeyboard active={Platform.OS === 'ios' && keypad !== null} onDismiss={dismissKeypad}>
      <ScreenSafeArea style={[styles.screen, { backgroundColor: themeColors.background }]} edges={['top', 'bottom']}>
        <ActiveWorkoutHeader workout={workout} onMinimize={handleMinimize} onFinish={confirmFinish} />

        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Animated.View style={[styles.flex, fullListStyle]}>
            <Animated.FlatList
              testID="active-workout-list"
              ref={flatListRef}
              style={styles.flex}
              scrollEnabled={!drag.dragging}
              contentContainerStyle={styles.list}
              data={workout.exercises}
              keyExtractor={(e) => e.id}
              itemLayoutAnimation={LIST_LAYOUT}
              ListEmptyComponent={<Text style={styles.empty}>{t('active.empty')}</Text>}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              onScrollToIndexFailed={({ averageItemLength, index }) => {
                flatListRef.current?.scrollToOffset({ offset: averageItemLength * index, animated: true });
              }}
              renderItem={({ item, index }) => (
                <ExerciseCard
                  item={item}
                  index={index}
                  exerciseOrderKey={exerciseOrderKey}
                  previous={previousSets.get(item.exerciseId) ?? EMPTY_PREVIOUS}
                  suggestion={weightSuggestions?.get(item.id)}
                  restSec={restByExercise[item.exerciseId]}
                  prSetIds={prSetIds}
                  drag={drag}
                  onOpenRest={openRest}
                  onOpenExercise={hasOpenExercise ? openExercise : undefined}
                  onOpenMenu={hasRemoveExercise || onReplaceExercise || index < workout.exercises.length - 1 ? openMenu : undefined}
                  onMove={moveExercise}
                  isLast={index === workout.exercises.length - 1}
                  onRemoveExercise={hasRemoveExercise ? confirmRemoveExercise : undefined}
                  onChangeSet={handleChangeSet}
                  onOpenSetKind={onChangeSetKind ? openSetKind : undefined}
                  onChangeExerciseNotes={hasChangeExerciseNotes ? stableChangeExerciseNotes : undefined}
                  onDeleteSet={deleteSet}
                  onAddSet={stableAddSet}
                  onRegisterInput={registerInput}
                  onRegisterFlusher={registerFlusher}
                  onFocusExercise={focusExercise}
                  onAdvanceInput={advanceInput}
                  onSetCompleted={onSetCompleted}
                  onKeypad={onKeypad}
                />
              )}
              ListFooterComponent={
                <Animated.View layout={LIST_LAYOUT} style={styles.footer}>
                  <Pressable
                    style={({ pressed }) => [styles.addButton, pressed && styles.pressedSoft]}
                    onPress={addExercises}
                  >
                    <Text style={styles.addText}>{t('active.addExercises')}</Text>
                  </Pressable>
                  <Pressable
                    style={({ pressed }) => [styles.discardButton, pressed && styles.pressedSoft]}
                    onPress={confirmDiscard}
                  >
                    <Text style={styles.discardText}>{t('discard.button')}</Text>
                  </Pressable>
                </Animated.View>
              }
            />
          </Animated.View>
          <DragOverlay drag={drag} />
          {!showIncomplete && prNotice && onDismissPrNotice ? (
            <View testID="pr-notice-overlay" style={styles.prOverlay} pointerEvents="none">
              <PrNotice key={prNotice.setId} notice={prNotice} onDismiss={onDismissPrNotice} />
            </View>
          ) : null}
        </KeyboardAvoidingView>
        {!showIncomplete && undoBar}
        <RestTimerBar timer={restTimer} />
        {keypad && !showIncomplete && !showSummary ? (
          <KeypadPanel onHeightChange={Platform.OS === 'ios' ? onKeypadHeightChange : undefined}>
            <NumberKeypad {...keypad.props} />
          </KeypadPanel>
        ) : null}
        <FinishSheets
          flow={finish}
          previousSets={previousSets}
          onChangeSet={handleChangeSet}
          onFinish={onFinish}
          onChangeVisibility={onChangeVisibility}
          onSaveAsRoutine={onSaveAsRoutine}
          savedRoutineName={savedRoutineName}
          routineNameTakenCode={routineNameTakenCode}
          onFinishAndUpdateRoutine={onFinishAndUpdateRoutine}
          compareWorkout={compareWorkout}
        />
        {restFor && (
          <RestPicker
            exerciseName={restFor.name}
            value={restByExercise[restFor.exerciseId] ?? null}
            onChange={(restSec) => onSetRest(restFor.exerciseId, restSec)}
            onClose={() => setRestFor(null)}
          />
        )}
        {menuFor && menuIndex >= 0 && (
          <ExerciseMenu
            exerciseName={menuFor.name}
            onReplace={onReplaceExercise ? () => replaceExercise(menuFor.workoutExerciseId) : undefined}
            onBusy={hasNext ? () => swapWithNext(menuFor.workoutExerciseId, menuFor.name, menuIndex) : undefined}
            onDelete={hasRemoveExercise ? () => confirmRemoveExercise(menuFor.workoutExerciseId, menuFor.name) : undefined}
            onClose={() => setMenuFor(null)}
          />
        )}
        {setKindFor && onChangeSetKind && (
          <SetKindPicker
            value={setKindFor.kind}
            onSelect={(kind) => onChangeSetKind(setKindFor.setId, kind)}
            onClose={() => setSetKindFor(null)}
          />
        )}
      </ScreenSafeArea>
    </DismissKeyboard>
  );
}


const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    footer: { gap: 12 },
    discardButton: {
      minHeight: 48,
      padding: 14,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    discardText: { color: colors.danger, fontSize: 15, fontWeight: '700' },
    list: { padding: 12, gap: 12 },
    empty: { textAlign: 'center', color: colors.textMuted, marginVertical: 24 },
    addButton: {
      marginTop: 8,
      minHeight: 48,
      padding: 14,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    addText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
    pressedSoft: PRESSED,
    prOverlay: {
      position: 'absolute',
      top: 10,
      left: 0,
      right: 0,
      zIndex: 30,
      elevation: 12,
      overflow: 'visible',
    },
  });
