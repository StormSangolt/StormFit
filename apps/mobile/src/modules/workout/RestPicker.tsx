/** Picker for one exercise's rest time: preset choices, step buttons or off. */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';

import type { Result } from '@/lib/result';
import { AppModal, DragSheet, ModalToastHost, PressableScale, useSheetInsets } from '@/lib/ui';

import { formatElapsed } from './format';
import { applyRestChoice, describeRestSelection, REST_STEP_SEC, restChoices, stepRest } from './restSettings';

export const formatRest = (seconds: number) => formatElapsed(new Date(0), new Date(seconds * 1000));

interface Props {
  exerciseName: string;
  value: number | null;
  /** Saves the choice. On failure the picker stays open so it can be tried again. */
  onChange: (restSec: number | null) => Result;
  onClose: () => void;
}

/**
 * Picks the rest time for one exercise, or turns the timer off. Tapping a time
 * only selects it (exactly one option is marked); −/+ fine-tunes it; the one
 * button at the bottom saves, and so does a tap outside the panel (#297). Back or
 * dragging the panel down keeps the old setting.
 */
export function RestPicker({ exerciseName, value, onChange, onClose }: Props) {
  const { t } = useTranslation('workout');
  const { colors } = useTheme();
  const insets = useSheetInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [selected, setSelected] = useState<number | null>(value);
  const { marked } = describeRestSelection(selected);
  const step = (delta: number) => setSelected((current) => (current === null ? current : stepRest(current, delta)));
  const save = () => applyRestChoice(() => onChange(selected), onClose);
  return (
    <AppModal transparent animationType="fade" onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.root}>
      <View style={[styles.backdrop, { paddingTop: insets.top }]}>
        <Pressable testID="rest-backdrop" style={StyleSheet.absoluteFill} onPress={selected === value ? onClose : save} />
        <DragSheet onDismiss={onClose} style={[styles.sheet, { paddingBottom: Math.max(26, insets.bottom + 12) }]}>
          <Text style={styles.title}>{t('rest.pickerTitle')}</Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {exerciseName}
          </Text>
          <View style={styles.grid}>
            <Choice label={t('rest.off')} selected={marked === 'off'} onPress={() => setSelected(null)} styles={styles} />
            {restChoices.map((s) => (
              <Choice key={s} label={formatRest(s)} selected={marked === s} onPress={() => setSelected(s)} styles={styles} />
            ))}
          </View>
          {/* Always shown, so the panel keeps its height; dimmed and disabled while the timer is off. */}
          <View style={styles.stepper}>
            <StepButton
              label={`−${REST_STEP_SEC} s`}
              // Dimmed and disabled when off, or at 0:15 / 60:00 where a tap changes nothing.
              disabled={selected === null || stepRest(selected, -REST_STEP_SEC) === selected}
              onPress={() => step(-REST_STEP_SEC)}
              styles={styles}
            />
            <Text style={[styles.stepValue, selected === null && styles.dimmed]} numberOfLines={1}>
              {selected === null ? '–:––' : formatRest(selected)}
            </Text>
            <StepButton
              label={`+${REST_STEP_SEC} s`}
              // Dimmed and disabled when off, or at 0:15 / 60:00 where a tap changes nothing.
              disabled={selected === null || stepRest(selected, REST_STEP_SEC) === selected}
              onPress={() => step(REST_STEP_SEC)}
              styles={styles}
            />
          </View>
          <PressableScale
            style={({ pressed }) => [styles.primary, pressed && styles.primaryPressed]}
            onPress={save}
          >
            <Text style={styles.primaryText}>
              {selected === null ? t('rest.turnOff') : t('rest.use', { time: formatRest(selected) })}
            </Text>
          </PressableScale>
        </DragSheet>
      </View>
      <ModalToastHost />
      </GestureHandlerRootView>
    </AppModal>
  );
}

type Styles = ReturnType<typeof createStyles>;

function Choice({ label, selected, onPress, styles }: { label: string; selected: boolean; onPress: () => void; styles: Styles }) {
  return (
    <Pressable
      style={[styles.choice, selected && styles.choiceOn]}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={label} // without the hidden ✓
      accessibilityState={{ selected }}
    >
      {/* The ✓ always takes its space, so the buttons never move when one is picked. */}
      <Text style={[styles.choiceText, styles.check, !selected && styles.hidden]}>✓</Text>
      <Text style={[styles.choiceText, selected && styles.choiceTextOn]}>{label}</Text>
    </Pressable>
  );
}

function StepButton({ label, disabled, onPress, styles }: { label: string; disabled: boolean; onPress: () => void; styles: Styles }) {
  return (
    <Pressable
      style={[styles.stepButton, disabled && styles.dimmed]}
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
    >
      <Text style={styles.stepText}>{label}</Text>
    </Pressable>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1 },
    backdrop: { flex: 1, backgroundColor: colors.backdrop, justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      borderTopWidth: 1,
      borderColor: colors.border,
      padding: spacing.screen,
      paddingTop: 0, // the drag handle gives the space
      paddingBottom: 26,
      gap: 6,
    },
    title: { fontSize: 18, fontWeight: '700', color: colors.text },
    subtitle: { color: colors.textMuted, fontSize: 13, marginBottom: 8 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    choice: {
      minWidth: 68,
      paddingVertical: 9,
      paddingHorizontal: 10,
      borderRadius: radius.sm,
      backgroundColor: colors.background,
      borderWidth: 1.5,
      borderColor: colors.border,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
    },
    check: { color: colors.primary, marginRight: 4 },
    hidden: { opacity: 0 },
    dimmed: { opacity: 0.35 },
    choiceOn: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
    choiceText: { fontSize: 15, fontWeight: '600', color: colors.text },
    choiceTextOn: { color: colors.primary },
    stepper: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
    stepButton: {
      minWidth: 56,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 12,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
    },
    stepText: { fontSize: 15, fontWeight: '700', color: colors.primary },
    stepValue: { flex: 1, textAlign: 'center', fontSize: 20, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
    primary: {
      marginTop: 12,
      minHeight: 50,
      paddingVertical: 12,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryPressed: { backgroundColor: colors.primaryPressed },
    primaryText: { color: colors.onPrimary, fontWeight: '700', fontSize: 16 },
  });
