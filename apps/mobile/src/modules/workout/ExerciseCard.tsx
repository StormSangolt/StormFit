/** One exercise in the active workout: name, rest time, note and set rows. Memoized so typing in one row skips the rest. */
import { type ComponentRef, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, type TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';

import type { SetKind } from '@/db/schema';
import type { Result } from '@/lib/result';
import { usePreferences } from '@/lib/preferences';
import { setNumbers, isAssisted } from '@/lib/setRules';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { ClearableTextInput, LIST_ENTERING, LIST_EXITING, LIST_LAYOUT, PressableScale } from '@/lib/ui';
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

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    flex: { flex: 1 },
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
    pressedSoft: { opacity: 0.72, transform: [{ scale: 0.98 }] },
  });
