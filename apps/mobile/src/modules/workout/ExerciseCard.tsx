/** One exercise in the active workout: name, rest time, note and set rows. Memoized so typing in one row skips the rest. */
import { SymbolView } from 'expo-symbols';
import { type ComponentRef, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, type TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';

import type { SetKind } from '@/db/schema';
import type { Result } from '@/lib/result';
import { usePreferences } from '@/lib/preferences';
import { setNumbers, isAssisted } from '@/lib/setRules';
import { radius, type ThemeColors, useTheme } from '@/lib/theme';
import { ClearableTextInput, LIST_ENTERING, LIST_EXITING, LIST_LAYOUT, PressableScale, PRESSED } from '@/lib/ui';
import { ExerciseArtwork } from '@/modules/exercises';

import { DragHandle, type ExerciseDrag } from './ExerciseDrag';
import type { NumberKeypadProps } from './NumberKeypad';
import { formatRest } from './RestPicker';
import { SetRow } from './SetRow';
import { requiredFieldsFor, type SetField, setFieldsFor } from './setFields';
import type { SetValues, WorkoutExerciseView, WorkoutSet } from './storage';
import type { WeightSuggestion } from './weightSuggestion';

export type TextInputHandle = ComponentRef<typeof TextInput>;

interface BoundSetRowProps {
  exerciseIndex: number;
  index: number;
  setCount: number;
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
  onFocusExercise: (exerciseIndex: number, setIndex?: number, setCount?: number) => void;
  onAdvanceInput: (setId: string, fieldIndex: number) => void;
  onSetCompleted: (setId: string) => void;
  onKeypad: (setId: string, keypad: NumberKeypadProps | null) => void;
}

const BoundSetRow = memo(
  function BoundSetRow({
    exerciseIndex,
    index,
    setCount,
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
    const onFocusInput = useCallback(
      () => onFocusExercise(exerciseIndex, index, setCount),
      [onFocusExercise, exerciseIndex, index, setCount],
    );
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
  /** Opens the exercise page (#33); without it, the name is plain text. */
  onOpenExercise?: (exerciseId: string) => void;
  /** Opens the «⋯» menu; left out when it would be empty. */
  onOpenMenu?: (workoutExerciseId: string, name: string) => void;
  /** Moves the exercise without dragging, for screen readers. */
  onMove: (workoutExerciseId: string, toIndex: number) => void;
  isLast: boolean;
  onRemoveExercise?: (workoutExerciseId: string, name: string) => void;
  onChangeSet: (setId: string, values: Partial<SetValues>, completed?: boolean) => Result;
  onOpenSetKind?: (setId: string, kind: SetKind) => void;
  onChangeExerciseNotes?: (workoutExerciseId: string, notes: string) => Result;
  onDeleteSet: (setId: string, n: number, undoable: boolean) => void;
  onAddSet: (workoutExerciseId: string) => void;
  onRegisterInput: (setId: string, fieldIndex: number, input: TextInputHandle | null) => void;
  onRegisterFlusher: (key: string, flush: (() => boolean) | null) => void;
  onFocusExercise: (exerciseIndex: number, setIndex?: number, setCount?: number) => void;
  onAdvanceInput: (setId: string, fieldIndex: number) => void;
  onSetCompleted: (setId: string) => void;
  onKeypad: (setId: string, keypad: NumberKeypadProps | null) => void;
}

export const ExerciseCard = memo(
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
    onMove,
    isLast,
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

    // Dragging is out of reach for screen readers, so the name also offers the move as actions.
    const moveActions = {
      accessibilityHint: t('reorder.handle'),
      accessibilityActions: [
        ...(index > 0 ? [{ name: 'moveUp', label: t('reorder.up') }] : []),
        ...(isLast ? [] : [{ name: 'moveDown', label: t('reorder.down') }]),
      ],
      onAccessibilityAction: (event: { nativeEvent: { actionName: string } }) => {
        if (event.nativeEvent.actionName === 'moveUp') onMove(item.id, index - 1);
        if (event.nativeEvent.actionName === 'moveDown') onMove(item.id, index + 1);
      },
    };

    return (
      <Animated.View
        testID={`exercise-card-${item.id}`}
        exiting={LIST_EXITING}
        layout={LIST_LAYOUT}
        style={styles.card}
      >
        <View style={styles.cardTop}>
          {/* Hold the artwork or the name to drag; tap to open the exercise page (#33). */}
          <DragHandle drag={drag} index={index} style={styles.identity}>
            {onOpenExercise ? (
              // Same target as the name, so screen readers only get the name.
              <Pressable
                testID={`exercise-artwork-${item.id}`}
                onPress={() => onOpenExercise(item.exerciseId)}
                accessible={false}
                style={({ pressed }) => pressed && styles.pressedSoft}
              >
                <ExerciseArtwork {...item.artwork} size={44} />
              </Pressable>
            ) : (
              <ExerciseArtwork {...item.artwork} size={44} />
            )}
            {/* The name wraps when it must, so it is never cut (#155). */}
            {onOpenExercise ? (
              <Pressable
                testID={`exercise-name-${item.id}`}
                onPress={() => onOpenExercise(item.exerciseId)}
                accessibilityRole="link"
                accessibilityLabel={t('active.openExercise', { name: item.name })}
                {...moveActions}
                style={({ pressed }) => [styles.nameButton, pressed && styles.pressedSoft]}
              >
                <Text style={styles.exerciseName}>{item.name}</Text>
              </Pressable>
            ) : (
              <View accessible accessibilityLabel={item.name} {...moveActions} style={styles.nameButton}>
                <Text style={styles.exerciseName}>{item.name}</Text>
              </View>
            )}
          </DragHandle>
          <Pressable
            testID={`exercise-toggle-${item.id}`}
            onPress={toggleCollapsed}
            accessibilityRole="button"
            accessibilityState={{ expanded: !collapsed }}
            accessibilityLabel={collapseLabel}
            style={({ pressed }) => [styles.topButton, pressed && styles.pressedSoft]}
          >
            <SymbolView
              name={
                collapsed
                  ? { ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' }
                  : { ios: 'chevron.up', android: 'keyboard_arrow_up', web: 'keyboard_arrow_up' }
              }
              tintColor={colors.neutralText}
              size={18}
            />
          </Pressable>
          {onOpenMenu ? (
            <Pressable
              testID={`exercise-menu-${item.id}`}
              onPress={() => onOpenMenu(item.id, item.name)}
              accessibilityRole="button"
              accessibilityLabel={t('menu.open', { name: item.name })}
              style={({ pressed }) => [styles.topButton, pressed && styles.pressedSoft]}
            >
              <Text style={styles.menuText}>⋯</Text>
            </Pressable>
          ) : null}
        </View>
        {!collapsed ? (
          <Animated.View
            testID={`exercise-body-${item.id}`}
            entering={LIST_ENTERING}
            exiting={LIST_EXITING}
            layout={LIST_LAYOUT}
          >
            {onChangeExerciseNotes ? (
              <View style={styles.note}>
                <ClearableTextInput
                  clearWhileEditingOnly
                  style={styles.noteInput}
                  placeholder={t('notes.exercisePlaceholder')}
                  placeholderTextColor={colors.textMuted}
                  value={noteDraft}
                  onChangeText={(text) => {
                    onFocusExercise(index);
                    setNoteDraft(text);
                  }}
                  onFocus={() => onFocusExercise(index)}
                  onEndEditing={commitNote}
                  returnKeyType="done"
                />
                {/* Lies on the field's left padding and lets touches through, so tapping the pencil starts writing. */}
                <View pointerEvents="none" style={styles.notePencil}>
                  <SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} tintColor={colors.textMuted} size={14} />
                </View>
              </View>
            ) : null}
            {suggestion && item.sets.some((s, i) => s.weightKg === null && suggestion.weightsKg[i] != null) ? (
              <Text style={styles.suggestionText}>{t('set.suggestedFrom', { name: suggestion.fromName })}</Text>
            ) : null}
            <View style={styles.headRow}>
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
                  setCount={item.sets.length}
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
            <Animated.View layout={LIST_LAYOUT} style={styles.bottomRow}>
              <PressableScale
                style={({ pressed }) => [styles.quietButton, pressed && styles.pressedSoft]}
                onPress={() => onAddSet(item.id)}
              >
                <Text style={styles.addSetText}>{t('set.add')}</Text>
              </PressableScale>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${t('rest.pickerTitle')}: ${restSec !== undefined ? formatRest(restSec) : t('rest.off')}`}
                onPress={() => onOpenRest(item.exerciseId, item.name)}
                style={({ pressed }) => [styles.quietButton, styles.restButton, pressed && styles.pressedSoft]}
              >
                <SymbolView name={{ ios: 'timer', android: 'timer', web: 'timer' }} tintColor={colors.textMuted} size={16} />
                <Text style={styles.restText}>{restSec !== undefined ? formatRest(restSec) : t('rest.off')}</Text>
              </Pressable>
            </Animated.View>
          </Animated.View>
        ) : null}
      </Animated.View>
    );
  });

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    flex: { flex: 1 },
    card: {
      paddingTop: 14,
      paddingHorizontal: 14,
      paddingBottom: 6,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    cardTop: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    identity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
    nameButton: { flex: 1, minHeight: 44, justifyContent: 'center' },
    topButton: { width: 40, height: 44, marginRight: -6, alignItems: 'center', justifyContent: 'center' },
    menuText: { fontSize: 20, fontWeight: '700', color: colors.neutralText },
    bottomRow: { flexDirection: 'row', justifyContent: 'space-between' },
    quietButton: { minHeight: 44, minWidth: 48, paddingHorizontal: 6, justifyContent: 'center', alignSelf: 'flex-start' },
    restButton: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    restText: { fontSize: 14, fontWeight: '600', color: colors.textMuted, fontVariant: ['tabular-nums'] },
    exerciseName: { fontSize: 16, fontWeight: '700', color: colors.text },
    suggestionText: { fontSize: 12, color: colors.textMuted },
    // Under the name: past the artwork (44) and its gap (12).
    note: { marginLeft: 56, justifyContent: 'center' },
    noteInput: { minHeight: 40, paddingVertical: 8, paddingLeft: 21, color: colors.text, fontSize: 14 },
    notePencil: { position: 'absolute', left: 0, top: 0, bottom: 0, justifyContent: 'center' },
    headRow: { flexDirection: 'row', gap: 5, paddingHorizontal: 2, marginTop: 4, marginBottom: 4 },
    head: { fontSize: 11, fontWeight: '700', color: colors.textMuted, textAlign: 'center', textTransform: 'uppercase' },
    headIndex: { width: 38 },
    headPrevious: { width: 56, fontSize: 10, textAlign: 'center' },
    headCheck: { width: 36 },
    addSetText: { color: colors.primary, fontWeight: '700' },
    pressedSoft: PRESSED,
  });
