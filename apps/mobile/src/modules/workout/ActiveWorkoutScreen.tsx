/** The active workout screen: exercises, set rows, rest timer, notes, reorder and finish. */
import { type ComponentRef, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, FlatList, Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { SetKind } from '@/db/schema';
import type { Result } from '@/lib/result';
import { usePreferences } from '@/lib/preferences';
import { setNumbers, isAssisted } from '@/lib/setRules';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { ClearableTextInput, confirm, DismissKeyboard, LIST_ENTERING, LIST_EXITING, LIST_LAYOUT, PressableScale } from '@/lib/ui';
import { formatVolume } from '@/lib/weight';
import { ExerciseArtwork } from '@/modules/exercises';

import { confirmDiscardWorkout } from './confirmDiscard';
import { confirmFinishWorkout, finishWithReceipt } from './confirmFinish';
import { DragHandle, DragOverlay, type ExerciseDrag, useExerciseDrag, useFullListStyle } from './ExerciseDrag';
import { ElapsedClock } from './ElapsedClock';
import { ExerciseMenu } from './ExerciseMenu';
import { KeypadPanel } from './KeypadPanel';
import { FinishSummarySheet } from './FinishSummarySheet';
import type { DeletedSet, FinishDetails, SetValues, WorkoutComparison, WorkoutExerciseView, WorkoutSet, WorkoutView } from './storage';
import { IncompleteSetsSheet } from './IncompleteSetsSheet';
import { NumberKeypad, type NumberKeypadProps } from './NumberKeypad';
import { leaveOutExercise, leaveOutSet, type LeftOut, NOTHING_LEFT_OUT, withoutLeftOut } from './leftOut';
import { formatRest, RestPicker } from './RestPicker';
import type { RestTimer } from './restTimer';
import { RestTimerBar } from './RestTimerBar';
import { SetKindPicker } from './SetKindPicker';
import { SetRow } from './SetRow';
import { hasRequiredValues, requiredFieldsFor, type SetField, setFieldsFor } from './setFields';
import type { WeightSuggestion } from './weightSuggestion';
import { summarizeWorkout } from './summary';
import { PrNotice, type PrNoticeData } from './PrNotice';
import { UndoBar } from './UndoBar';

type TextInputHandle = ComponentRef<typeof TextInput>;

const EMPTY_PREVIOUS: SetValues[] = [];
const NO_PR_SETS: ReadonlySet<string> = new Set();

/** Applies a just-committed set edit to an in-memory WorkoutView so finish checks see flushed changes immediately. */
function applySetChange(
  workout: WorkoutView,
  setId: string,
  values: Partial<SetValues>,
  completed?: boolean,
): WorkoutView {
  return {
    ...workout,
    exercises: workout.exercises.map((ex) => ({
      ...ex,
      sets: ex.sets.map((s) => {
        if (s.id !== setId) return s;
        const next: WorkoutSet = {
          ...s,
          ...values,
          completedAt: completed === undefined ? s.completedAt : completed ? (s.completedAt ?? new Date()) : null,
        };
        if (completed === undefined && next.completedAt !== null && !hasRequiredValues(ex.type, next)) {
          next.completedAt = null;
        }
        return next;
      }),
    })),
  };
}

interface BoundSetRowProps {
  exerciseIndex: number;
  index: number;
  displayNumber: number;
  set: WorkoutSet;
  fields: SetField[];
  required: SetField[];
  assisted: boolean;
  previous: SetValues | null;
  suggestedKg: number | null;
  canDelete: boolean;
  hasNextSet: boolean;
  isPr: boolean;
  onChangeSet: (setId: string, values: Partial<SetValues>, completed?: boolean) => Result;
  onOpenSetKind?: (setId: string, kind: SetKind) => void;
  onDeleteSet: (setId: string, n: number, undoable: boolean) => void;
  onRegisterInput: (setId: string, fieldIndex: number, input: TextInputHandle | null) => void;
  onRegisterFlusher: (key: string, flush: (() => boolean) | null) => void;
  onFocusExercise: (exerciseIndex: number) => void;
  onAdvanceInput: (setId: string, fieldIndex: number) => void;
  onSetCompleted: (setId: string) => void;
  onKeypad: (setId: string, keypad: NumberKeypadProps | null) => void;
}

const BoundSetRow = memo(
  function BoundSetRow({
    exerciseIndex,
    index,
    displayNumber,
    set,
    fields,
    required,
    assisted,
    previous,
    suggestedKg,
    canDelete,
    hasNextSet,
    isPr,
    onChangeSet,
    onOpenSetKind,
    onDeleteSet,
    onRegisterInput,
    onRegisterFlusher,
    onFocusExercise,
    onAdvanceInput,
    onSetCompleted,
    onKeypad,
  }: BoundSetRowProps) {
    const onChange = useCallback(
      (values: Partial<SetValues>, completed?: boolean) => onChangeSet(set.id, values, completed),
      [onChangeSet, set.id],
    );
    const onDelete = useCallback(
      (undoable: boolean) => onDeleteSet(set.id, index + 1, undoable),
      [onDeleteSet, set.id, index],
    );
    const onPressSetKind = useCallback(
      () => onOpenSetKind?.(set.id, set.setKind),
      [onOpenSetKind, set.id, set.setKind],
    );
    const registerInput = useCallback(
      (fieldIndex: number, input: TextInputHandle | null) => onRegisterInput(set.id, fieldIndex, input),
      [onRegisterInput, set.id],
    );
    const registerFlush = useCallback(
      (flush: (() => boolean) | null) => onRegisterFlusher(`set:${set.id}`, flush),
      [onRegisterFlusher, set.id],
    );
    const onFocusInput = useCallback(() => onFocusExercise(exerciseIndex), [onFocusExercise, exerciseIndex]);
    const onSubmitField = useCallback(
      (fieldIndex: number) => onAdvanceInput(set.id, fieldIndex),
      [onAdvanceInput, set.id],
    );
    const onCompleted = useCallback(() => onSetCompleted(set.id), [onSetCompleted, set.id]);

    return (
      <SetRow
        index={index}
        displayNumber={displayNumber}
        set={set}
        fields={fields}
        required={required}
        assisted={assisted}
        previous={previous}
        suggestedKg={suggestedKg}
        canDelete={canDelete}
        hasNextSet={hasNextSet}
        isPr={isPr}
        onChange={onChange}
        onPressSetKind={onOpenSetKind ? onPressSetKind : undefined}
        onDelete={onDelete}
        registerInput={registerInput}
        registerFlush={registerFlush}
        onFocusInput={onFocusInput}
        onSubmitField={onSubmitField}
        onCompleted={onCompleted}
        onKeypad={onKeypad}
      />
    );
  });

interface ExerciseCardProps {
  item: WorkoutExerciseView;
  index: number;
  exerciseOrderKey: string;
  previous: SetValues[];
  /** Weights from the exercise this one replaced (#80). */
  suggestion: WeightSuggestion | undefined;
  restSec: number | undefined;
  /** Sets that are personal records (#30). */
  prSetIds: ReadonlySet<string>;
  drag: ExerciseDrag;
  onOpenRest: (exerciseId: string, name: string) => void;
  /** Opens the exercise page (#33); without it, the name toggles the sets like the chevron. */
  onOpenExercise?: (exerciseId: string) => void;
  /** Opens the «⋯» menu; left out when it would be empty. */
  onOpenMenu?: (workoutExerciseId: string, name: string) => void;
  onRemoveExercise?: (workoutExerciseId: string, name: string) => void;
  onChangeSet: (setId: string, values: Partial<SetValues>, completed?: boolean) => Result;
  onOpenSetKind?: (setId: string, kind: SetKind) => void;
  onChangeExerciseNotes?: (workoutExerciseId: string, notes: string) => Result;
  onDeleteSet: (setId: string, n: number, undoable: boolean) => void;
  onAddSet: (workoutExerciseId: string) => void;
  onRegisterInput: (setId: string, fieldIndex: number, input: TextInputHandle | null) => void;
  onRegisterFlusher: (key: string, flush: (() => boolean) | null) => void;
  onFocusExercise: (exerciseIndex: number) => void;
  onAdvanceInput: (setId: string, fieldIndex: number) => void;
  onSetCompleted: (setId: string) => void;
  onKeypad: (setId: string, keypad: NumberKeypadProps | null) => void;
}

const ExerciseCard = memo(
  function ExerciseCard({
    item,
    index,
    previous,
    suggestion,
    restSec,
    prSetIds,
    drag,
    onOpenRest,
    onOpenExercise,
    onOpenMenu,
    onRemoveExercise,
    onChangeSet,
    onOpenSetKind,
    onChangeExerciseNotes,
    onDeleteSet,
    onAddSet,
    onRegisterInput,
    onRegisterFlusher,
    onFocusExercise,
    onAdvanceInput,
    onSetCompleted,
    onKeypad,
  }: ExerciseCardProps) {
    const { t } = useTranslation('workout');
    const { weightUnit } = usePreferences().preferences;
    const { colors } = useTheme();
    const styles = useMemo(() => createStyles(colors), [colors]);
    const fields = setFieldsFor(item.type);
    const required = requiredFieldsFor(item.type);
    const displayNumbers = setNumbers(item.sets);

    const storedNote = item.notes ?? '';
    const [collapsed, setCollapsed] = useState(false);
    // Collapsing unmounts the set rows, so their drafts must be committed first (otherwise a focused field loses its text).
    const cardFlushersRef = useRef(new Map<string, () => boolean>());
    const registerCardFlusher = useCallback(
      (key: string, flush: (() => boolean) | null) => {
        if (flush) cardFlushersRef.current.set(key, flush);
        else cardFlushersRef.current.delete(key);
        onRegisterFlusher(key, flush);
      },
      [onRegisterFlusher],
    );
    const toggleCollapsed = () => {
      if (!collapsed) {
        let allOk = true;
        for (const flush of cardFlushersRef.current.values()) {
          if (!flush()) allOk = false;
        }
        // An invalid draft stays visible so its field can show the error.
        if (!allOk) return;
      }
      setCollapsed((c) => !c);
    };
    const [noteDraft, setNoteDraft] = useState(storedNote);
    const lastCommittedNoteRef = useRef(storedNote.trim());
    useEffect(() => {
      lastCommittedNoteRef.current = storedNote.trim();
    }, [storedNote]);
    const [seenNote, setSeenNote] = useState(storedNote);
    if (seenNote !== storedNote) {
      setSeenNote(storedNote);
      setNoteDraft(storedNote);
    }

    const commitNote = (): boolean => {
      if (!onChangeExerciseNotes) return true;
      const trimmed = noteDraft.trim();
      if (trimmed === storedNote.trim() || trimmed === lastCommittedNoteRef.current) return true;
      const saved = onChangeExerciseNotes(item.id, noteDraft);
      if (saved.ok) lastCommittedNoteRef.current = trimmed;
      return saved.ok;
    };
    const commitNoteRef = useRef<() => boolean>(() => true);
    useEffect(() => {
      commitNoteRef.current = commitNote;
    });
    useEffect(() => {
      const key = `note:${item.id}`;
      registerCardFlusher(key, () => commitNoteRef.current());
      return () => registerCardFlusher(key, null);
    }, [registerCardFlusher, item.id]);

    const collapseLabel = collapsed
      ? t('active.expandExercise', { name: item.name })
      : t('active.collapseExercise', { name: item.name });

    return (
      <Animated.View
        testID={`exercise-card-${item.id}`}
        exiting={LIST_EXITING}
        layout={LIST_LAYOUT}
        style={styles.card}
      >
        {/* The name has the whole line and wraps when it must, so it is never cut (#155). */}
        {onOpenExercise ? (
          // Name and artwork open the exercise page (#33); the chevron collapses, the handle drags.
          <Pressable
            testID={`exercise-name-${item.id}`}
            onPress={() => onOpenExercise(item.exerciseId)}
            accessibilityRole="link"
            accessibilityLabel={t('active.openExercise', { name: item.name })}
            style={({ pressed }) => pressed && styles.pressedSoft}
          >
            <Text style={styles.exerciseName}>{item.name}</Text>
          </Pressable>
        ) : (
          <Text style={styles.exerciseName}>{item.name}</Text>
        )}
        <View style={styles.cardActions}>
          {onOpenExercise ? (
            // Same target as the name, so screen readers only get the name.
            <Pressable
              testID={`exercise-artwork-${item.id}`}
              onPress={() => onOpenExercise(item.exerciseId)}
              accessible={false}
              style={({ pressed }) => pressed && styles.pressedSoft}
            >
              <ExerciseArtwork {...item.artwork} size={40} />
            </Pressable>
          ) : (
            <ExerciseArtwork {...item.artwork} size={40} />
          )}
          <Pressable
            accessibilityLabel={t('rest.pickerTitle')}
            onPress={() => onOpenRest(item.exerciseId, item.name)}
            hitSlop={8}
            style={({ pressed }) => [
              styles.restPill,
              restSec !== undefined && styles.restPillOn,
              pressed && styles.pressedSoft,
            ]}
          >
            <Text style={[styles.restText, restSec !== undefined && styles.restTextOn]}>
              ⏱ {restSec !== undefined ? formatRest(restSec) : t('rest.off')}
            </Text>
          </Pressable>
          {onOpenMenu ? (
            <Pressable
              testID={`exercise-menu-${item.id}`}
              onPress={() => onOpenMenu(item.id, item.name)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('menu.open', { name: item.name })}
              style={({ pressed }) => [styles.restPill, pressed && styles.pressedSoft]}
            >
              <Text style={styles.restText}>⋯</Text>
            </Pressable>
          ) : null}
          <View style={styles.flex} />
          <Pressable
            testID={`exercise-toggle-${item.id}`}
            onPress={toggleCollapsed}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityState={{ expanded: !collapsed }}
            accessibilityLabel={collapseLabel}
            style={({ pressed }) => [styles.collapseButton, pressed && styles.pressedSoft]}
          >
            <Text style={styles.collapseChevron}>{collapsed ? '▸' : '▾'}</Text>
          </Pressable>
          <DragHandle drag={drag} index={index}>
            <View accessibilityLabel={t('reorder.handle')} style={styles.move}>
              <Text style={styles.moveText}>≡</Text>
            </View>
          </DragHandle>
        </View>
        {!collapsed ? (
          <Animated.View
            testID={`exercise-body-${item.id}`}
            entering={LIST_ENTERING}
            exiting={LIST_EXITING}
            layout={LIST_LAYOUT}
          >
            {onChangeExerciseNotes ? (
              <ClearableTextInput
                clearWhileEditingOnly
                style={styles.noteInput}
                placeholder={t('notes.exercisePlaceholder')}
                placeholderTextColor={colors.placeholder}
                value={noteDraft}
                onChangeText={(text) => {
                  onFocusExercise(index);
                  setNoteDraft(text);
                }}
                onFocus={() => onFocusExercise(index)}
                onEndEditing={commitNote}
                returnKeyType="done"
              />
            ) : null}
            {suggestion && item.sets.some((s, i) => s.weightKg === null && suggestion.weightsKg[i] != null) ? (
              <Text style={styles.suggestionText}>{t('set.suggestedFrom', { name: suggestion.fromName })}</Text>
            ) : null}
            <View style={styles.headRow}>
              <View style={styles.headRemove} />
              <Text style={[styles.head, styles.headIndex]} numberOfLines={1}>{t('set.header')}</Text>
              <Text style={[styles.head, styles.headPrevious]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {t('set.previous')}
              </Text>
              {fields.map((f) => (
                <Text key={f} style={[styles.head, styles.flex]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                  {f !== 'weight' ? t(`field.${f}`) : isAssisted(item.type) ? t('field.assist', { unit: weightUnit }) : weightUnit}
                </Text>
              ))}
              <Text style={[styles.head, styles.headCheck]}>✓</Text>
            </View>
            {item.sets.map((set, i) => (
              <Animated.View
                key={set.id}
                testID={`set-row-anim-${set.id}`}
                entering={LIST_ENTERING}
                exiting={LIST_EXITING}
                layout={LIST_LAYOUT}
              >
                <BoundSetRow
                  exerciseIndex={index}
                  index={i}
                  displayNumber={displayNumbers[i]!}
                  set={set}
                  fields={fields}
                  required={required}
                  assisted={isAssisted(item.type)}
                  previous={previous[i] ?? null}
                  suggestedKg={suggestion?.weightsKg[i] ?? null}
                  canDelete={item.sets.length > 1}
                  hasNextSet={i < item.sets.length - 1}
                  isPr={prSetIds.has(set.id)}
                  onChangeSet={onChangeSet}
                  onOpenSetKind={onOpenSetKind}
                  onDeleteSet={onDeleteSet}
                  onRegisterInput={onRegisterInput}
                  onRegisterFlusher={registerCardFlusher}
                  onFocusExercise={onFocusExercise}
                  onAdvanceInput={onAdvanceInput}
                  onSetCompleted={onSetCompleted}
                  onKeypad={onKeypad}
                />
              </Animated.View>
            ))}
            <Animated.View layout={LIST_LAYOUT}>
              <PressableScale
                style={({ pressed }) => [styles.addSet, pressed && styles.pressedSoft]}
                onPress={() => onAddSet(item.id)}
              >
                <Text style={styles.addSetText}>{t('set.add')}</Text>
              </PressableScale>
            </Animated.View>
          </Animated.View>
        ) : null}
      </Animated.View>
    );
  });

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
  const { t, i18n } = useTranslation('workout');
  const { colors: themeColors } = useTheme();
  const styles = useMemo(() => createStyles(themeColors), [themeColors]);
  const { weightUnit } = usePreferences().preferences;
  const [menuFor, setMenuFor] = useState<{ workoutExerciseId: string; name: string } | null>(null);
  const [undo, setUndo] = useState<Undo | null>(null);
  const drag = useExerciseDrag(
    workout.exercises.map((e) => ({ id: e.id, name: e.name })),
    (workoutExerciseId, toIndex) => {
      // A new order by hand makes the old place from «Opptatt» meaningless.
      setUndo((current) => (current?.kind === 'move' ? null : current));
      onMoveExercise(workoutExerciseId, toIndex);
    },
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
  const [showIncomplete, setShowIncomplete] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  // Removed in the incomplete-sets sheet; the workout changes only when it is saved.
  const [leftOut, setLeftOut] = useState<LeftOut>(NOTHING_LEFT_OUT);
  const finishView = useMemo(() => withoutLeftOut(workout, leftOut), [workout, leftOut]);
  const backToWorkout = () => setLeftOut(NOTHING_LEFT_OUT);
  const finishDetails = (details: FinishDetails): FinishDetails =>
    leftOut.exercises.size > 0 ? { ...details, removedExerciseIds: [...leftOut.exercises] } : details;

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

  const focusExercise = useCallback((exerciseIndex: number) => {
    flatListRef.current?.scrollToIndex({ index: exerciseIndex, viewPosition: 0.25, animated: true });
  }, []);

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

  // Ticking a set complete should not jump the cursor to the next set; just dismiss the keyboard.
  const onSetCompleted = useCallback(() => {
    Keyboard.dismiss();
  }, []);

  // The app's keypad for the focused weight or reps field (#48); the set row owns the text.
  const [keypad, setKeypad] = useState<{ setId: string; props: NumberKeypadProps } | null>(null);
  const onKeypad = useCallback((setId: string, props: NumberKeypadProps | null) => {
    setKeypad((current) => (props ? { setId, props } : current?.setId === setId ? null : current));
  }, []);
  const keypadOpen = keypad !== null;
  // Back closes the keypad, as it does the system keyboard. Blurring the field saves it.
  useEffect(() => {
    if (!keypadOpen) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      Keyboard.dismiss();
      return true;
    });
    return () => subscription.remove();
  }, [keypadOpen]);

  // Leaving for the exercise picker blurs the field, so the keypad does not take its back button.
  const replaceRef = useRef(onReplaceExercise);
  useEffect(() => {
    replaceRef.current = onReplaceExercise;
  });
  const replaceExercise = useCallback((workoutExerciseId: string) => {
    Keyboard.dismiss();
    replaceRef.current?.(workoutExerciseId);
  }, []);
  const addExercises = () => {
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

  const liveStats = summarizeWorkout(workout, new Date());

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
    if (!flushPendingEdits()) return;
    // Every «Fullfør» on the workout starts with nothing left out, whatever happened after an earlier sheet.
    setLeftOut(NOTHING_LEFT_OUT);
    // Compute summary from workoutRef after flush so just-committed edits (e.g. cleared reps) take effect immediately.
    const latestStats = summarizeWorkout(workoutRef.current, new Date());
    confirmFinishWorkout(t, latestStats, {
      onReady: () => setShowSummary(true),
      onDiscard,
      onIncomplete: () => setShowIncomplete(true),
    });
  };

  return (
    <DismissKeyboard>
      <SafeAreaView style={[styles.screen, { backgroundColor: themeColors.background }]} edges={['top', 'bottom']}>
        <View style={[styles.header, { backgroundColor: themeColors.surface, borderBottomColor: themeColors.border }]}>
          <Pressable onPress={handleMinimize} hitSlop={12} style={({ pressed }) => pressed && styles.pressedSoft}>
            <Text style={[styles.link, { color: themeColors.primary }]}>{t('minimize')}</Text>
          </Pressable>
          <ElapsedClock from={workout.startedAt} style={[styles.clock, { color: themeColors.text }]} />
          <PressableScale
            style={({ pressed }) => [
              styles.finish,
              { backgroundColor: pressed ? themeColors.primaryPressed : themeColors.primary },
            ]}
            onPress={confirmFinish}
          >
            <Text style={[styles.finishText, { color: themeColors.onPrimary }]}>{t('finish.button')}</Text>
          </PressableScale>
        </View>

        <View
          style={[styles.liveStats, { backgroundColor: themeColors.surface, borderBottomColor: themeColors.border }]}
          testID="active-live-stats"
        >
          <View style={styles.liveStatItem}>
            <Text style={[styles.liveStatLabel, { color: themeColors.textMuted }]}>{t('active.volumeLabel')}</Text>
            <Text style={[styles.liveStatValue, { color: themeColors.text }]}>
              {formatVolume(liveStats.volumeKg, weightUnit, i18n.language)}
            </Text>
          </View>
          <View style={[styles.liveStatDivider, { backgroundColor: themeColors.border }]} />
          <View style={styles.liveStatItem}>
            <Text style={[styles.liveStatLabel, { color: themeColors.textMuted }]}>{t('active.setsLabel')}</Text>
            <Text style={[styles.liveStatValue, { color: themeColors.text }]}>{liveStats.workingSets}</Text>
          </View>
        </View>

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
          <KeypadPanel>
            <NumberKeypad {...keypad.props} />
          </KeypadPanel>
        ) : null}
        {showIncomplete && (
          <IncompleteSetsSheet
            workout={finishView}
            previousSets={previousSets}
            onChangeSet={handleChangeSet}
            onDeleteSet={(setId) => setLeftOut((current) => leaveOutSet(current, setId))}
            onRemoveExercise={(workoutExerciseId) => setLeftOut((current) => leaveOutExercise(current, workoutExerciseId))}
            onClose={() => {
              setShowIncomplete(false);
              backToWorkout();
            }}
            onFinish={() => {
              setShowIncomplete(false);
              const stats = summarizeWorkout(withoutLeftOut(workoutRef.current, leftOut), new Date());
              if (stats.completedSets === 0) {
                // Everything finished was removed: same question as finishing without done sets.
                // «Avbryt» there goes back to the workout with everything in it.
                backToWorkout();
                confirmFinishWorkout(t, stats, {
                  onReady: () => setShowSummary(true),
                  onDiscard,
                  onIncomplete: () => setShowIncomplete(true),
                });
                return;
              }
              setShowSummary(true);
            }}
          />
        )}
        {showSummary && (
          <FinishSummarySheet
            workout={finishView}
            compare={compareWorkout}
            onBack={() => {
              setShowSummary(false);
              backToWorkout();
            }}
            onSave={(details) => {
              setShowSummary(false);
              finishWithReceipt(t, () => onFinish(finishDetails(details)));
            }}
            onSaveAsRoutine={onSaveAsRoutine}
            savedRoutineName={savedRoutineName}
            routineNameTakenCode={routineNameTakenCode}
            onSaveAndUpdateRoutine={
              onFinishAndUpdateRoutine
                ? (details) => {
                    setShowSummary(false);
                    finishWithReceipt(t, () => onFinishAndUpdateRoutine(finishDetails(details)));
                  }
                : undefined
            }
          />
        )}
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
      </SafeAreaView>
    </DismissKeyboard>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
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
    liveStats: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.screen,
      paddingVertical: 8,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    liveStatItem: { flex: 1, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 6 },
    liveStatLabel: { fontSize: 12, fontWeight: '600', color: colors.textMuted, textTransform: 'uppercase' },
    liveStatValue: { fontSize: 14, fontWeight: '700', color: colors.primary, fontVariant: ['tabular-nums'] },
    liveStatDivider: { width: 1, height: 16, backgroundColor: colors.border },
    link: { color: colors.primary, fontSize: 15, fontWeight: '600' },
    clock: { fontSize: 17, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
    finish: {
      minHeight: 38,
      paddingVertical: 8,
      paddingHorizontal: 15,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
      justifyContent: 'center',
    },
    finishPressed: { backgroundColor: colors.primaryPressed },
    finishText: { color: colors.onPrimary, fontWeight: '700' },
    footer: { gap: 12 },
    discardButton: {
      minHeight: 48,
      padding: 14,
      borderRadius: radius.md,
      backgroundColor: colors.dangerSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    discardText: { color: colors.danger, fontSize: 15, fontWeight: '700' },
    list: { padding: spacing.screen, gap: 12 },
    empty: { textAlign: 'center', color: colors.textMuted, marginVertical: 24 },
    card: { padding: spacing.card, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
    cardActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
    // 28×32 plus hitSlop 10 on every side: a 48×52 dp touch target.
    collapseButton: { minWidth: 28, minHeight: 32, alignItems: 'center', justifyContent: 'center' },
    collapseChevron: { fontSize: 13, color: colors.textMuted, paddingHorizontal: 2 },
    restPill: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: radius.md, backgroundColor: colors.neutral },
    restPillOn: { backgroundColor: colors.primarySoft },
    restText: { fontSize: 12, fontWeight: '600', color: colors.neutralText, fontVariant: ['tabular-nums'] },
    restTextOn: { color: colors.primary },
    move: {
      width: 32,
      height: 32,
      borderRadius: radius.sm,
      backgroundColor: colors.neutral,
      alignItems: 'center',
      justifyContent: 'center',
    },
    moveText: { fontSize: 18, color: colors.neutralText },
    exerciseName: { fontSize: 17, fontWeight: '700', color: colors.text },
    suggestionText: { fontSize: 12, color: colors.textMuted },
    noteInput: {
      marginTop: 2,
      paddingVertical: 3,
      paddingHorizontal: 0,
      color: colors.textMuted,
      fontSize: 13,
    },
    headRow: { flexDirection: 'row', gap: 5, paddingHorizontal: 2, marginTop: 10, marginBottom: 4 },
    head: { fontSize: 11, fontWeight: '700', color: colors.textMuted, textAlign: 'center', textTransform: 'uppercase' },
    headIndex: { width: 38 },
    headPrevious: { width: 56, fontSize: 10, textAlign: 'center' },
    headCheck: { width: 36 },
    headRemove: { width: 20 },
    addSet: {
      marginTop: 8,
      minHeight: 42,
      paddingVertical: 10,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    addSetText: { color: colors.primary, fontWeight: '700' },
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
    pressedSoft: { opacity: 0.72, transform: [{ scale: 0.98 }] },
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
