/** Editor for a finished workout: change, add and remove exercises and sets, then save. */
import { SymbolView } from 'expo-symbols';
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ok, type Result } from '@/lib/result';
import { usePreferences } from '@/lib/preferences';
import { setNumbers, isAssisted } from '@/lib/setRules';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { ClearableTextInput, confirm, DismissKeyboard, LIST_ENTERING, LIST_EXITING, LIST_LAYOUT } from '@/lib/ui';
import type { GuardedCancel } from '@/lib/useLeaveGuard';
import { ExerciseArtwork } from '@/modules/exercises';

import {
  addDraftExercises,
  addDraftSet,
  changeDraftNotes,
  changeDraftSet,
  changeDraftVisibility,
  draftFromView,
  type DraftExercise,
  type EditDraft,
  type ExerciseInfo,
  removeDraftExercise,
  removeDraftSet,
} from './editDraft';
import { subscribePicks } from './editPicks';
import type { SetValues, WorkoutView } from './storage';
import { hasRequiredValues, requiredFieldsFor, setFieldsFor } from './setFields';
import { SetRow } from './SetRow';
import { VisibilityPicker } from './VisibilityPicker';

interface Props {
  workout: WorkoutView | null;
  newId: () => string;
  now: () => Date;
  /** Exercises picked since the last call (see `pickForEdit`); called after each pick. */
  takePicked: () => ExerciseInfo[];
  /** Opens the picker; gets the exercises the draft has now. */
  onAddExercises: (exerciseIds: string[]) => void;
  /** Saves the edits. On failure the editor stays open with the edits. */
  onSave: (draft: EditDraft) => Result;
  onClose: () => void;
  /** False while another screen (the exercise picker) is on top; Android back then belongs to that screen. */
  focused?: boolean;
  /** Reports whether the editor has unsaved edits (including uncommitted text in a focused set row). */
  onUnsavedChange?: (unsaved: boolean) => void;
  /** Exposes the guarded cancel flow so route-level leave prevention (iOS swipe-back) can invoke it. */
  cancelRef?: RefObject<GuardedCancel | null>;
}

const hasCompletedSet = (d: EditDraft) =>
  d.exercises.some((e) => e.sets.some((x) => x.completedAt !== null && hasRequiredValues(e.type, x)));

/** Edits a saved workout on a copy (#23): sets, adding and removing exercises and sets. «Lagre» writes it all at once. */
export function WorkoutEditScreen({
  workout,
  newId,
  now,
  takePicked,
  onAddExercises,
  onSave,
  onClose,
  focused = true,
  onUnsavedChange,
  cancelRef,
}: Props) {
  const { t } = useTranslation('workout');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [draft, setDraft] = useState<EditDraft | null>(() => (workout ? draftFromView(workout) : null));
  // The newest draft, also between a change and the next render (a flush right before «Lagre»).
  const draftRef = useRef(draft);
  const initialDraft = useRef(draft);
  const [dirty, setDirty] = useState(false);
  const dirtyRowsRef = useRef(new Set<string>());
  const [dirtyRowCount, setDirtyRowCount] = useState(0);
  const flushers = useRef(new Map<string, () => boolean>());
  // A second tap on «Lagre» before the screen closes must not save again.
  const saving = useRef(false);
  // Prevents opening a second discard dialog if back/swipe fires while one is already open.
  const confirming = useRef(false);

  const hasUnsaved = dirty || dirtyRowCount > 0;
  useEffect(() => {
    onUnsavedChange?.(hasUnsaved);
  }, [hasUnsaved, onUnsavedChange]);

  const setRowDirty = useCallback((setId: string, isDirty: boolean) => {
    const had = dirtyRowsRef.current.has(setId);
    if (had === isDirty) return;
    if (isDirty) dirtyRowsRef.current.add(setId);
    else dirtyRowsRef.current.delete(setId);
    setDirtyRowCount(dirtyRowsRef.current.size);
  }, []);

  const update = useCallback((fn: (d: EditDraft) => EditDraft) => {
    if (!draftRef.current) return;
    draftRef.current = fn(draftRef.current);
    setDraft(draftRef.current);
    setDirty(true);
  }, []);

  const takePickedRef = useRef(takePicked);
  useEffect(() => {
    takePickedRef.current = takePicked;
  });
  useEffect(
    () =>
      subscribePicks(() => {
        const picked = takePickedRef.current();
        if (picked.length > 0) update((d) => addDraftExercises(d, picked, newId));
      }),
    [update, newId],
  );

  const cancel = useCallback(
    (proceed?: () => void) => {
      const finishClose = proceed ?? onClose;
      // Text still being typed in a field is not in the draft yet: commit it first, so leaving
      // never throws it away unasked. A value that cannot be committed counts as a change too.
      let committed = true;
      for (const flush of flushers.current.values()) committed = flush() && committed;
      if (!dirty && committed && draftRef.current === initialDraft.current) return finishClose();
      if (confirming.current) return;
      confirming.current = true;
      void confirm({
        title: t('edit.discardTitle'),
        message: t('edit.discardMessage'),
        confirmLabel: t('edit.discard'),
        cancelLabel: t('edit.keepEditing'),
        destructive: true,
      }).then((confirmed) => {
        confirming.current = false;
        if (confirmed) finishClose();
      });
    },
    [dirty, onClose, t],
  );

  useEffect(() => {
    if (!cancelRef) return;
    cancelRef.current = cancel;
    return () => {
      cancelRef.current = null;
    };
  }, [cancel, cancelRef]);

  // Android back (button or gesture) asks before throwing edits away, like «Avbryt».
  useEffect(() => {
    if (!focused) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      cancel();
      return true;
    });
    return () => sub.remove();
  }, [cancel, focused]);

  if (!draft) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={12}>
            <Text style={styles.link}>{t('detail.back')}</Text>
          </Pressable>
        </View>
        <Text style={styles.empty}>{t('detail.notFound')}</Text>
      </SafeAreaView>
    );
  }

  // Nothing would be kept (every set removed or unticked): «Lagre» is greyed out instead of failing.
  const canSave = hasCompletedSet(draft);

  const save = () => {
    if (saving.current || !canSave) return;
    // Commit what is still being typed in a set field; a value that cannot be
    // committed keeps the editor open rather than saving without it.
    let committed = true;
    for (const flush of flushers.current.values()) committed = flush() && committed;
    if (!committed) {
      void confirm({
        title: t('edit.fixValuesTitle'),
        message: t('edit.fixValuesMessage'),
        confirmLabel: t('ok', { ns: 'common' }),
      });
      return;
    }
    // Flushing may have cleared a required field on the last ticked set.
    if (!draftRef.current || !hasCompletedSet(draftRef.current)) return;
    saving.current = true;
    if (onSave(draftRef.current).ok) onClose();
    else saving.current = false;
  };

  return (
    <DismissKeyboard>
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable onPress={() => cancel()} hitSlop={12} style={({ pressed }) => pressed && styles.pressedSoft}>
            <Text style={styles.link}>{t('set.cancel')}</Text>
          </Pressable>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {t('edit.title')}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSave }}
            disabled={!canSave}
            onPress={save}
            hitSlop={12}
            style={({ pressed }) => pressed && styles.pressedSoft}
          >
            <Text style={[styles.link, styles.save, !canSave && styles.saveDisabled]}>{t('edit.save')}</Text>
          </Pressable>
        </View>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView style={styles.flex} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <VisibilityPicker
              value={draft.visibility}
              onChange={(visibility) => update((d) => changeDraftVisibility(d, visibility))}
            />
            {draft.exercises.map((e) => (
              <EditExerciseCard
                key={e.id}
                item={e}
                styles={styles}
                onChangeSet={(setId, values, completed) => {
                  update((d) => changeDraftSet(d, setId, values, completed, now()));
                  return ok();
                }}
                onAddSet={() => update((d) => addDraftSet(d, e.id, newId(), now()))}
                onDeleteSet={(setId) => update((d) => removeDraftSet(d, setId))}
                onRemove={() => update((d) => removeDraftExercise(d, e.id))}
                onChangeNotes={(notes) => update((d) => changeDraftNotes(d, e.id, notes))}
                onSetDirty={setRowDirty}
                registerFlush={(setId, flush) => {
                  if (flush) flushers.current.set(setId, flush);
                  else flushers.current.delete(setId);
                }}
              />
            ))}
            <Pressable style={({ pressed }) => [styles.addButton, pressed && styles.pressedSoft]} onPress={() => onAddExercises(draft.exercises.map((e) => e.exerciseId))}>
              <Text style={styles.addText}>{t('active.addExercises')}</Text>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </DismissKeyboard>
  );
}

interface CardProps {
  item: DraftExercise;
  styles: ReturnType<typeof createStyles>;
  onChangeSet: (setId: string, values: Partial<SetValues>, completed?: boolean) => Result;
  onAddSet: () => void;
  onDeleteSet: (setId: string) => void;
  onRemove: () => void;
  onChangeNotes: (notes: string) => void;
  onSetDirty: (setId: string, isDirty: boolean) => void;
  registerFlush: (setId: string, flush: (() => boolean) | null) => void;
}

function EditExerciseCard({ item, styles, onChangeSet, onAddSet, onDeleteSet, onRemove, onChangeNotes, onSetDirty, registerFlush }: CardProps) {
  const { t } = useTranslation('workout');
  const { colors } = useTheme();
  const { weightUnit } = usePreferences().preferences;
  const fields = setFieldsFor(item.type);
  const required = requiredFieldsFor(item.type);
  const numbers = setNumbers(item.sets);

  return (
    <Animated.View style={styles.card} layout={LIST_LAYOUT} exiting={LIST_EXITING}>
      <View style={styles.cardHeader}>
        <ExerciseArtwork {...item.artwork} size={40} />
        <Text style={[styles.exerciseName, styles.flex]}>{item.name}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('edit.removeExercise', { name: item.name })}
          onPress={onRemove}
          hitSlop={8}
          style={({ pressed }) => [styles.remove, pressed && styles.pressedSoft]}
        >
          <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} tintColor={colors.danger} size={18} />
        </Pressable>
      </View>
      <ClearableTextInput
                clearWhileEditingOnly
        style={styles.noteInput}
        placeholder={t('notes.exercisePlaceholder')}
        placeholderTextColor={colors.placeholder}
        value={item.notes ?? ''}
        onChangeText={onChangeNotes}
      />
      <View style={styles.headRow}>
        <View style={styles.headRemove} />
        <Text style={[styles.head, styles.headIndex]}>{t('set.header')}</Text>
        <View style={styles.headPrevious} />
        {fields.map((f) => (
          <Text key={f} style={[styles.head, styles.flex]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {f !== 'weight' ? t(`field.${f}`) : isAssisted(item.type) ? t('field.assist', { unit: weightUnit }) : weightUnit}
          </Text>
        ))}
        <Text style={[styles.head, styles.headCheck]}>✓</Text>
      </View>
      {item.sets.map((set, i) => (
        <Animated.View key={set.id} entering={LIST_ENTERING} exiting={LIST_EXITING} layout={LIST_LAYOUT}>
        <SetRow
          index={i}
          displayNumber={numbers[i]}
          set={set}
          fields={fields}
          required={required}
          assisted={isAssisted(item.type)}
          previous={null}
          canDelete={item.sets.length > 1}
          onChange={(values, completed) => onChangeSet(set.id, values, completed)}
          onDelete={() => onDeleteSet(set.id)}
          onDirtyChange={(isDirty) => onSetDirty(set.id, isDirty)}
          registerFlush={(flush) => registerFlush(set.id, flush)}
        />
        </Animated.View>
      ))}
      <Pressable style={({ pressed }) => [styles.addSet, pressed && styles.pressedSoft]} onPress={onAddSet}>
        <Text style={styles.addSetText}>{t('set.add')}</Text>
      </Pressable>
    </Animated.View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    empty: { textAlign: 'center', color: colors.textMuted, marginVertical: 24 },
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
    save: { fontWeight: '800' },
    saveDisabled: { color: colors.textMuted, opacity: 0.6 },
    headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700', color: colors.text },
    list: { padding: spacing.screen, gap: 12 },
    card: { padding: spacing.card, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
    cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    exerciseName: { fontSize: 17, fontWeight: '700', color: colors.text },
    remove: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
    noteInput: { marginTop: 2, paddingVertical: 3, paddingHorizontal: 0, color: colors.textMuted, fontSize: 13 },
    headRow: { flexDirection: 'row', gap: 5, paddingHorizontal: 2, marginTop: 10, marginBottom: 4 },
    head: { fontSize: 11, fontWeight: '700', color: colors.textMuted, textAlign: 'center', textTransform: 'uppercase' },
    headIndex: { width: 38 },
    headPrevious: { width: 56 },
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
      minHeight: 48,
      padding: 14,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    addText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
    pressedSoft: { opacity: 0.72 },
  });
}
