/** One set row in a workout: the fields for the exercise type, previous values, kind and done tick. */
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { type ComponentRef, memo, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

import type { Result } from '@/lib/result';
import { notify } from '@/lib/ErrorView';
import { usePreferences } from '@/lib/preferences';
import { useTheme } from '@/lib/theme';
import { PressableScale, PRESSED, ShakeView } from '@/lib/ui';
import { kgToDisplayWeight } from '@/lib/weight';

import type { NumberKeypadProps } from './NumberKeypad';
import type { SetValues, WorkoutSet } from './storage';
import {
  copyFromPrevious,
  formatField,
  fillFromPrevious,
  formatPreviousSet,
  formatDecimal,
  isUnusuallyHeavyWeight,
  planSetCommit,
  sanitizeFieldInput,
  type SetField,
} from './setFields';

interface Props {
  index: number;
  /** Display number for normal sets (skips preceding warmup sets); defaults to `index + 1`. */
  displayNumber?: number;
  set: WorkoutSet;
  fields: SetField[];
  required: SetField[];
  /** The weight is help, not load (`bodyweight_assisted`, #61): the empty field reads «−kg». */
  assisted?: boolean;
  /** The same set last time, or null if there was none. */
  previous: SetValues | null;
  /** Weight from the replaced exercise (#80): grey in an empty weight field, taken when the field is tapped. */
  suggestedKg?: number | null;
  /** Saves the set. On failure the row keeps what was typed and shows a short message. */
  onChange: (values: Partial<SetValues>, completed?: boolean) => Result;
  /** Opens the set-kind picker when the user taps the set-number column (#150). */
  onPressSetKind?: () => void;
  /** False for an exercise's only set: it cannot be swiped away. */
  canDelete: boolean;
  /** `undoable` is false for a completely empty set, which just goes. */
  onDelete: (undoable: boolean) => void;
  /** Keyboard flow helpers (#151): register input ref, scroll into view on focus, jump on Next. */
  registerInput?: (fieldIndex: number, input: ComponentRef<typeof TextInput> | null) => void;
  onFocusInput?: () => void;
  onSubmitField?: (fieldIndex: number) => void;
  /** Called right after this set is ticked complete, so focus can advance to the next set. */
  onCompleted?: () => void;
  /** Registers a flush callback so the parent can commit pending edits before finish/minimize (#179). */
  registerFlush?: (flush: (() => boolean) | null) => void;
  hasNextSet?: boolean;
  /** The ticked set beats the exercise's earlier best (#30): shows a small «PR» badge. */
  isPr?: boolean;
  /**
   * With this, weight and reps use the app's number keypad instead of the system keyboard (#48): the row
   * reports the keypad for its focused field, and null when it no longer has one.
   */
  onKeypad?: (setId: string, keypad: NumberKeypadProps | null) => void;
  /** Reports whether any field in this row has typed text not yet committed to `set`. */
  onDirtyChange?: (dirty: boolean) => void;
}

/** Fields typed on the app's keypad, with the size of its ± step (weight in the shown unit). */
const KEYPAD_STEP: Partial<Record<SetField, number>> = { weight: 2.5, reps: 1 };

/** One set: an input per field, committed on blur or when ticked. */
export const SetRow = memo(function SetRow({
  index,
  displayNumber,
  set,
  fields,
  required,
  assisted = false,
  previous,
  suggestedKg = null,
  onChange,
  onPressSetKind,
  canDelete,
  onDelete,
  registerInput,
  onFocusInput,
  onSubmitField,
  onCompleted,
  registerFlush,
  hasNextSet = false,
  isPr = false,
  onKeypad,
  onDirtyChange,
}: Props) {
  const { t, i18n } = useTranslation('workout');
  const { colors } = useTheme();
  const { weightUnit } = usePreferences().preferences;
  const separator = i18n.language === 'nb' ? ',' : '.';
  const stored = fields.map((f) => formatField(f, set, separator, weightUnit)).join('|');
  const storedDone = set.completedAt !== null;

  const [drafts, setDrafts] = useState(() => stored.split('|'));
  const confirmedWeightRef = useRef<number | null>(set.weightKg);
  const [pendingHeavyWeight, setPendingHeavyWeight] = useState<{
    weightKg: number;
    formattedWeight: string;
    completed?: boolean;
  } | null>(null);
  const [heavyWarningOpen, setHeavyWarningOpen] = useState(false);
  // Track the last draft string committed so a trailing blur after flush does not save twice before `stored` catches up.
  const lastCommittedRef = useRef(stored);
  useEffect(() => {
    lastCommittedRef.current = stored;
  }, [stored]);
  // Pick up changes saved elsewhere: reset the drafts when the stored values change.
  const [seen, setSeen] = useState(stored);
  if (seen !== stored) {
    setSeen(stored);
    setDrafts(stored.split('|'));
  }

  const rowDirty = drafts.join('|') !== stored;
  const onDirtyChangeRef = useRef(onDirtyChange);
  useEffect(() => {
    onDirtyChangeRef.current = onDirtyChange;
  });
  useEffect(() => {
    onDirtyChangeRef.current?.(rowDirty);
  }, [rowDirty]);
  useEffect(() => () => onDirtyChangeRef.current?.(false), []);

  // Optimistic tick state so tapping ✓ updates on the same frame before SQLite notifies.
  const [seenDone, setSeenDone] = useState(storedDone);
  const [optimisticDone, setOptimisticDone] = useState<boolean | null>(null);
  if (seenDone !== storedDone) {
    setSeenDone(storedDone);
    setOptimisticDone(null);
  }
  const done = optimisticDone ?? storedDone;

  const [invalid, setInvalid] = useState<SetField[]>([]);
  const [shakeKeys, setShakeKeys] = useState<Partial<Record<SetField, number>>>({});
  const [copiedFlash, setCopiedFlash] = useState(false);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);
  const hints = fields.map((f) => (previous ? formatField(f, previous, separator, weightUnit) : ''));
  // Not part of `hints`: ticking never takes the suggestion, only tapping the field does.
  const suggestion =
    previous === null && set.weightKg === null && suggestedKg !== null
      ? formatDecimal(kgToDisplayWeight(suggestedKg, weightUnit), separator)
      : '';
  const previousLabel = previous ? formatPreviousSet(fields, previous, separator, false, weightUnit) : '';

  /** Copies previous set values into the fields without ticking the set (#88). */
  const copyPrevious = () => {
    if (!previous) return;
    const nextDrafts = copyFromPrevious(drafts, hints);
    if (!nextDrafts) return;
    const plan = planSetCommit(fields, nextDrafts, undefined, required, weightUnit);
    if (plan.kind !== 'save') return;

    const values: Partial<SetValues> = { ...plan.values };
    const weightIndex = fields.indexOf('weight');
    if (weightIndex >= 0 && previous.weightKg !== null) {
      values.weightKg = previous.weightKg;
    }

    setInvalid([]);
    setDrafts(nextDrafts);
    setCopiedFlash(true);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setCopiedFlash(false), 350);
    void Haptics.selectionAsync();

    const saved = onChange(values, undefined);
    if (!saved.ok) {
      notify(t('set.saveFailed', { code: saved.code }));
    } else {
      lastCommittedRef.current = nextDrafts.join('|');
    }
  };

  /** Saves the typed values. Returns false if they were invalid or could not be saved. */
  const commit = (completed?: boolean): boolean => {
    const draftKey = drafts.join('|');
    // Skip no-op blurs (e.g. tapping between inputs, or a trailing onEndEditing right after a synchronous flush).
    if (completed === undefined && (draftKey === stored || draftKey === lastCommittedRef.current) && invalid.length === 0) {
      return true;
    }

    // Ticking with empty fields takes last time's values.
    const texts = completed === true ? fillFromPrevious(drafts, hints) : drafts;
    const plan = planSetCommit(fields, texts, completed, required, weightUnit);
    if (plan.kind === 'invalid' || plan.kind === 'missing') {
      // Keep the text so it can be fixed, mark and shake the fields, and do not tick.
      const badFields = plan.kind === 'invalid' ? plan.invalidFields : plan.missingFields;
      setInvalid(badFields);
      setShakeKeys((current) => {
        const next = { ...current };
        for (const field of badFields) next[field] = (next[field] ?? 0) + 1;
        return next;
      });
      return false;
    }
    // Preserve exact canonical kg when weight was not edited (avoids lbs rounding drift on re-save).
    const values: Partial<SetValues> = { ...plan.values };
    const weightIndex = fields.indexOf('weight');
    if (weightIndex >= 0) {
      const storedParts = stored.split('|');
      if (texts[weightIndex] === storedParts[weightIndex]) {
        values.weightKg = set.weightKg;
      } else if (
        completed === true &&
        (drafts[weightIndex] ?? '').trim() === '' &&
        texts[weightIndex] === hints[weightIndex] &&
        previous !== null
      ) {
        values.weightKg = previous.weightKg;
      } else if (suggestion !== '' && texts[weightIndex] === suggestion) {
        values.weightKg = suggestedKg;
      }
    }

    // Discreet inline confirmation for unusually heavy weights (> 500 kg, #207).
    if (
      isUnusuallyHeavyWeight(values.weightKg) &&
      values.weightKg !== set.weightKg &&
      values.weightKg !== confirmedWeightRef.current
    ) {
      const displayVal = formatDecimal(kgToDisplayWeight(values.weightKg!, weightUnit), separator);
      setPendingHeavyWeight({
        weightKg: values.weightKg!,
        formattedWeight: `${displayVal} ${weightUnit}`,
        completed,
      });
      setHeavyWarningOpen(false);
      return false;
    }

    setPendingHeavyWeight(null);
    setHeavyWarningOpen(false);
    setInvalid([]);
    if (completed !== undefined) {
      setOptimisticDone(plan.completed ?? completed);
      if (completed === true && texts.join('|') !== draftKey) setDrafts(texts);
      void Haptics.selectionAsync();
    }
    const saved = onChange(values, plan.completed);
    // The drafts only reset when the stored values change, so a failed save keeps the text.
    if (!saved.ok) {
      setOptimisticDone(null);
      notify(t('set.saveFailed', { code: saved.code }));
    } else {
      lastCommittedRef.current = texts.join('|');
      if (completed === true) onCompleted?.();
    }
    return saved.ok;
  };

  const commitRef = useRef<() => boolean>(() => true);
  useEffect(() => {
    commitRef.current = () => commit();
  });
  useEffect(() => {
    if (!registerFlush) return;
    registerFlush(() => commitRef.current());
    return () => registerFlush(null);
  }, [registerFlush]);

  const changeDraft = (i: number, text: string) => {
    const field = fields[i]!;
    onFocusInput?.();
    if (field === 'weight') {
      setPendingHeavyWeight(null);
      setHeavyWarningOpen(false);
    }
    setDrafts((d) => d.map((v, j) => (j === i ? sanitizeFieldInput(field, text) : v)));
  };

  // The focused keypad field; `fresh` until the first key, like `selectTextOnFocus`.
  const [keypadFocus, setKeypadFocus] = useState<{ index: number; fresh: boolean } | null>(null);
  const changeDraftRef = useRef(changeDraft);
  useEffect(() => {
    changeDraftRef.current = changeDraft;
  });
  const keypadDraft = keypadFocus ? (drafts[keypadFocus.index] ?? '') : '';
  useEffect(() => {
    if (!onKeypad || !keypadFocus) return;
    const { index: i, fresh } = keypadFocus;
    const field = fields[i]!;
    onKeypad(set.id, {
      value: keypadDraft,
      fresh,
      step: KEYPAD_STEP[field]!,
      allowDecimal: field === 'weight',
      onChange: (text) => {
        setKeypadFocus({ index: i, fresh: false });
        changeDraftRef.current(i, text);
      },
      onNext: () => {
        if ((i < fields.length - 1 || hasNextSet) && onSubmitField) onSubmitField(i);
        else {
          inputsRef.current[i]?.blur();
          Keyboard.dismiss();
        }
      },
      onDismiss: () => {
        inputsRef.current[i]?.blur();
        Keyboard.dismiss();
      },
    });
    return () => onKeypad(set.id, null);
  }, [onKeypad, keypadFocus, keypadDraft, fields, set.id, hasNextSet, onSubmitField]);

  // Android keeps an open system keyboard when focus moves to a field that does not ask for one,
  // so close it and focus the field again (once).
  const refocusingRef = useRef(false);
  const focusKeypadField = (i: number, input: { focus: () => void }) => {
    setKeypadFocus({ index: i, fresh: true });
    if (refocusingRef.current) {
      refocusingRef.current = false;
    } else if (Keyboard.isVisible()) {
      refocusingRef.current = true;
      Keyboard.dismiss();
      requestAnimationFrame(() => input.focus());
    }
  };
  const inputsRef = useRef<(ComponentRef<typeof TextInput> | null)[]>([]);

  // An empty set just goes. A filled or ticked one goes too, but can be undone («Angre»).
  const remove = () => {
    const empty = !done && drafts.every((d) => d.trim() === '');
    // Save what was typed but not yet saved, so «Angre» brings it back.
    // If that fails, keep the set: deleting now would lose what is on screen.
    if (!empty && drafts.join('|') !== stored && !commit()) return;
    onDelete(!empty);
  };
  const swipeRef = useRef<SwipeableMethods>(null);
  // If the row is still there after a swipe (the save failed), it slides back.
  const removeBySwipe = () => {
    remove();
    swipeRef.current?.close();
  };
  // The swipe is out of reach for screen readers, so the set number also offers it as an action.
  const deleteAction = canDelete
    ? {
        accessibilityActions: [{ name: 'delete', label: t('set.deleteLabel', { n: index + 1 }) }],
        onAccessibilityAction: (event: { nativeEvent: { actionName: string } }) => {
          if (event.nativeEvent.actionName === 'delete') remove();
        },
      }
    : {};
  const filled = fillFromPrevious(drafts, hints);
  const canTick = done || fields.every((f, i) => !required.includes(f) || (filled[i] ?? '').trim() !== '');

  const badgeLabel =
    set.setKind === 'normal' ? String(displayNumber ?? index + 1) : t(`set.kindShort.${set.setKind}`);

  const badgeBg =
    set.setKind === 'warmup'
      ? colors.warningSoft
      : set.setKind === 'drop'
        ? colors.primarySoft
        : set.setKind === 'failure'
          ? colors.dangerSoft
          : 'transparent';
  const badgeTextColor =
    set.setKind === 'warmup'
      ? colors.warningText
      : set.setKind === 'drop'
        ? colors.primary
        : set.setKind === 'failure'
          ? colors.danger
          : colors.neutralText;

  const row = (
      <View style={[styles.row, done && { backgroundColor: colors.successSoft }]}>
      <View style={styles.indexWrap}>
        {onPressSetKind ? (
          <Pressable
            {...deleteAction}
            testID={`set-number-${set.id}`}
            style={({ pressed }) => [styles.index, { backgroundColor: badgeBg }, pressed && styles.removePressed]}
            onPress={onPressSetKind}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`${t('set.kindLabel')}: ${t(`set.kind.${set.setKind}`)}`}
          >
            <Text style={[styles.indexText, { color: badgeTextColor }]}>{badgeLabel}</Text>
          </Pressable>
        ) : (
          <View {...deleteAction} testID={`set-number-${set.id}`} accessible style={[styles.index, { backgroundColor: badgeBg }]}>
            <Text style={[styles.indexText, { color: badgeTextColor }]}>{badgeLabel}</Text>
          </View>
        )}
        {isPr ? (
          <View
            testID={`set-pr-badge-${set.id}`}
            pointerEvents="none"
            style={[styles.prBadge, { backgroundColor: colors.primary }]}
            accessible
            accessibilityLabel={t('set.prLabel')}
          >
            <Text style={[styles.prBadgeText, { color: colors.onPrimary }]}>{t('set.pr')}</Text>
          </View>
        ) : null}
      </View>
      {previousLabel ? (
        <Pressable
          testID="set-previous-button"
          style={({ pressed }) => [styles.previousButton, pressed && styles.previousPressed]}
          onPress={copyPrevious}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={t('set.copyPreviousLabel', { value: previousLabel })}
        >
          <Text
            style={[styles.previousText, { color: colors.textMuted }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
          >
            {previousLabel}
          </Text>
        </Pressable>
      ) : (
        <Text style={[styles.previous, { color: colors.textMuted }]} numberOfLines={1}>
          –
        </Text>
      )}
      {fields.map((field, i) => {
        const hasNext = i < fields.length - 1 || hasNextSet;
        const fieldPlaceholder = field === 'weight' ? `${assisted ? '−' : ''}${weightUnit}` : t(`field.${field}`);
        const showHeavyBadge = field === 'weight' && pendingHeavyWeight !== null;
        const usesKeypad = onKeypad !== undefined && KEYPAD_STEP[field] !== undefined;
        return (
          <ShakeView key={field} shakeKey={shakeKeys[field] ?? 0} style={styles.inputWrap}>
            <TextInput
              ref={(el) => {
                inputsRef.current[i] = el;
                registerInput?.(i, el);
              }}
              testID={`set-input-${set.id}-${field}`}
              showSoftInputOnFocus={!usesKeypad}
              style={[
                styles.input,
                { backgroundColor: colors.neutral, color: colors.text },
                // A ticked set is just its numbers on the green row (#378).
                done && styles.inputDone,
                copiedFlash && { backgroundColor: colors.primarySoft, borderColor: colors.primary },
                invalid.includes(field) && { borderWidth: 2, borderColor: colors.danger },
                showHeavyBadge && {
                  backgroundColor: colors.warningSoft,
                  borderColor: colors.warningText,
                  paddingRight: 24,
                },
              ]}
              value={drafts[i]}
              placeholder={hints[i] || (field === 'weight' && suggestion) || fieldPlaceholder}
              placeholderTextColor={colors.textMuted}
              keyboardType={field === 'duration' ? 'numbers-and-punctuation' : field === 'reps' || field === 'floors' || field === 'steps' ? 'number-pad' : 'decimal-pad'}
              // iOS puts its own button bar on number fields with a return key, on top of the app's keypad (#301).
              returnKeyType={usesKeypad && Platform.OS === 'ios' ? undefined : hasNext ? 'next' : 'done'}
              submitBehavior={hasNext && onSubmitField ? 'submit' : 'blurAndSubmit'}
              selectTextOnFocus
              // Android: a centred single-line field counts as scrollable sideways, so React Native keeps the
              // drag and the list cannot scroll (#148). Multiline fields wrap instead; `submitBehavior` still
              // makes Enter submit, never add a line.
              multiline={Platform.OS === 'android'}
              onFocus={() => {
                onFocusInput?.();
                const input = inputsRef.current[i];
                if (usesKeypad && input) focusKeypadField(i, input);
              }}
              // A tap only: reaching the field with «Neste» must not take the suggestion, and a scroll is no press.
              onPress={() => {
                if (field === 'weight' && suggestion !== '' && (drafts[i] ?? '') === '') {
                  setDrafts((d) => d.map((v, j) => (j === i ? suggestion : v)));
                  // The next keypad digit replaces the filled value instead of being added to it.
                  setKeypadFocus((current) => (current?.index === i ? { index: i, fresh: true } : current));
                }
              }}
              onBlur={() => setKeypadFocus((current) => (current?.index === i ? null : current))}
              onChangeText={(text) => changeDraft(i, text)}
              onSubmitEditing={onSubmitField ? () => onSubmitField(i) : undefined}
              onEndEditing={() => commit()}
            />
            {showHeavyBadge ? (
              <Pressable
                testID="set-heavy-weight-badge"
                onPress={() => setHeavyWarningOpen((open) => !open)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('set.heavyWeightMessage', { weight: pendingHeavyWeight.formattedWeight })}
                style={({ pressed }) => [
                  styles.heavyBadge,
                  { backgroundColor: colors.warningText },
                  pressed && styles.removePressed,
                ]}
              >
                <Text style={[styles.heavyBadgeText, { color: colors.surface }]}>!</Text>
              </Pressable>
            ) : null}
          </ShakeView>
        );
      })}
      <PressableScale
        style={({ pressed }) => [
          styles.check,
          { backgroundColor: done ? colors.success : colors.neutral },
          !canTick && styles.checkDisabled,
          pressed && styles.checkPressed,
        ]}
        onPress={() => commit(!done)}
        hitSlop={8}
      >
        <Text style={[styles.checkText, { color: done ? colors.onPrimary : colors.neutralText }]}>✓</Text>
      </PressableScale>
    </View>
  );

  return (
    <>
      <ReanimatedSwipeable
        ref={swipeRef}
        testID={`set-swipe-${set.id}`}
        enabled={canDelete}
        friction={1.5}
        rightThreshold={80}
        overshootRight={false}
        // Far enough that tapping a field or scrolling the list does not start a swipe.
        dragOffsetFromRight={-20}
        childrenContainerStyle={{ backgroundColor: colors.surface }}
        renderRightActions={
          canDelete
            ? () => (
                <View style={[styles.swipeDelete, { backgroundColor: colors.dangerSoft }]}>
                  <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} tintColor={colors.danger} size={20} />
                </View>
              )
            : undefined
        }
        onSwipeableOpen={removeBySwipe}
      >
        {row}
      </ReanimatedSwipeable>
      {pendingHeavyWeight && heavyWarningOpen ? (
        <View testID="set-heavy-weight-warning" style={[styles.heavyWarning, { backgroundColor: colors.warningSoft }]}>
          <Text style={[styles.heavyWarningText, { color: colors.warningText }]}>
            {t('set.heavyWeightMessage', { weight: pendingHeavyWeight.formattedWeight })}
          </Text>
          <View style={styles.heavyWarningActions}>
            <Pressable
              testID="set-heavy-weight-cancel"
              onPress={() => {
                setPendingHeavyWeight(null);
                setHeavyWarningOpen(false);
              }}
              hitSlop={6}
              style={({ pressed }) => [styles.heavyWarningAction, pressed && styles.removePressed]}
            >
              <Text style={[styles.heavyWarningCancelText, { color: colors.textMuted }]}>
                {t('set.heavyWeightCancel')}
              </Text>
            </Pressable>
            <Pressable
              testID="set-heavy-weight-confirm"
              onPress={() => {
                const pending = pendingHeavyWeight;
                confirmedWeightRef.current = pending.weightKg;
                setPendingHeavyWeight(null);
                setHeavyWarningOpen(false);
                commit(pending.completed);
              }}
              hitSlop={6}
              style={({ pressed }) => [
                styles.heavyWarningConfirmBtn,
                { backgroundColor: colors.surface },
                pressed && styles.removePressed,
              ]}
            >
              <Text style={[styles.heavyWarningConfirmText, { color: colors.warningText }]}>
                {t('set.heavyWeightConfirm')}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 4, paddingHorizontal: 2, borderRadius: 8 },
  index: { width: 38, minHeight: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  indexText: { fontWeight: '700' },
  indexWrap: { position: 'relative' },
  prBadge: { position: 'absolute', top: -5, right: -6, paddingHorizontal: 3, borderRadius: 5 },
  prBadgeText: { fontSize: 9, fontWeight: '800', lineHeight: 12 },
  previous: { width: 56, fontSize: 11, textAlign: 'center', fontVariant: ['tabular-nums'] },
  previousButton: {
    width: 56,
    minHeight: 30,
    paddingHorizontal: 3,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previousText: { width: '100%', fontSize: 11, fontWeight: '600', textAlign: 'center', fontVariant: ['tabular-nums'] },
  previousPressed: PRESSED,
  input: { flex: 1, minHeight: 40, paddingVertical: 8, paddingHorizontal: 2, borderRadius: 10, borderWidth: 1, borderColor: 'transparent', fontSize: 15, textAlign: 'center', textAlignVertical: 'center' },
  inputDone: { backgroundColor: 'transparent', fontWeight: '600' },
  check: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  checkDisabled: { opacity: 0.35 },
  checkPressed: PRESSED,
  checkText: { fontSize: 18, fontWeight: '700' },
  swipeDelete: { width: 96, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  removePressed: PRESSED,
  heavyWarning: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
    marginHorizontal: 2,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  heavyWarningText: { fontSize: 12, fontWeight: '600', flexShrink: 1 },
  heavyWarningActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heavyWarningAction: { paddingVertical: 4, paddingHorizontal: 6 },
  heavyWarningCancelText: { fontSize: 12, fontWeight: '600' },
  heavyWarningConfirmBtn: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 6 },
  heavyWarningConfirmText: { fontSize: 12, fontWeight: '700' },
  inputWrap: { flex: 1, position: 'relative', justifyContent: 'center' },
  heavyBadge: {
    position: 'absolute',
    right: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heavyBadgeText: { fontSize: 11, fontWeight: '800', lineHeight: 13 },
});
