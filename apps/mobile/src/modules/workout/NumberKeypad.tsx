/** Custom number keypad for weight, reps and duration in set rows. */
import { SymbolView } from 'expo-symbols';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';

import { applyKey, type KeypadKey } from './keypad';

export interface NumberKeypadProps {
  /** Current text value shown in the active field. */
  value: string;
  /** Increment/decrement step for `+step` and `−step` keys. */
  step: number;
  /** Whether the decimal separator key is active. */
  allowDecimal: boolean;
  /** Called with the updated text value after every key press. */
  onChange: (nextValue: string) => void;
  /** Called when «Neste» / «Next» is pressed. */
  onNext: () => void;
  /** Called when the iOS close control is pressed; falls back to `Keyboard.dismiss()`. */
  onDismiss?: () => void;
  /** The value is selected, as when a field gets focus: the first typed key replaces it. Steps still use it. */
  fresh?: boolean;
}

const MIN_KEY_HEIGHT = 52;

/**
 * Custom numeric keypad (#76 part 1) with large (>= 48 dp) keys and a fixed 4×4 layout:
 * digits 1–9, 0, decimal separator, backspace, −step, +step, and «Neste».
 */
export function NumberKeypad({ value, step, allowDecimal, onChange, onNext, onDismiss, fresh = false }: NumberKeypadProps) {
  const { t, i18n } = useTranslation('workout');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const decimalSeparator: ',' | '.' = i18n.language.startsWith('nb') || i18n.language.startsWith('no') ? ',' : '.';
  const stepLabel = String(step).replace('.', decimalSeparator);

  const press = (key: KeypadKey) => {
    const base = fresh && key !== '+' && key !== '-' ? '' : value;
    const next = applyKey(base, key, { step, allowDecimal, decimalSeparator });
    // A fresh value is reported even when unchanged, so the next key appends instead of replacing.
    if (fresh || next !== value) onChange(next);
  };

  const dismiss = () => {
    if (onDismiss) onDismiss();
    else Keyboard.dismiss();
  };

  return (
    <View style={styles.container} testID="number-keypad">
      {/* iOS has no hardware/system back button, so offer a visible dismiss strip above the keys. */}
      {Platform.OS === 'ios' ? (
        <View style={styles.toolbar}>
          <Pressable
            testID="keypad-dismiss"
            style={({ pressed }) => [styles.dismissButton, pressed && styles.keyPressed]}
            onPress={dismiss}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('keypad.dismiss')}
          >
            <SymbolView
              name={{ ios: 'keyboard.chevron.compact.down', android: 'keyboard_hide', web: 'keyboard_hide' }}
              tintColor={colors.primary}
              size={18}
            />
            <Text style={styles.dismissText}>{t('keypad.done')}</Text>
          </Pressable>
        </View>
      ) : null}
      <View style={styles.row}>
        <DigitKey digit="1" onPress={press} styles={styles} />
        <DigitKey digit="2" onPress={press} styles={styles} />
        <DigitKey digit="3" onPress={press} styles={styles} />
        <Pressable
          testID="keypad-minus"
          style={({ pressed }) => [styles.key, styles.stepKey, pressed && styles.keyPressed]}
          onPress={() => press('-')}
          accessibilityRole="button"
          accessibilityLabel={t('keypad.stepDown', { step: stepLabel })}
        >
          <Text style={styles.stepText}>{`−${stepLabel}`}</Text>
        </Pressable>
      </View>

      <View style={styles.row}>
        <DigitKey digit="4" onPress={press} styles={styles} />
        <DigitKey digit="5" onPress={press} styles={styles} />
        <DigitKey digit="6" onPress={press} styles={styles} />
        <Pressable
          testID="keypad-plus"
          style={({ pressed }) => [styles.key, styles.stepKey, pressed && styles.keyPressed]}
          onPress={() => press('+')}
          accessibilityRole="button"
          accessibilityLabel={t('keypad.stepUp', { step: stepLabel })}
        >
          <Text style={styles.stepText}>{`+${stepLabel}`}</Text>
        </Pressable>
      </View>

      <View style={styles.row}>
        <DigitKey digit="7" onPress={press} styles={styles} />
        <DigitKey digit="8" onPress={press} styles={styles} />
        <DigitKey digit="9" onPress={press} styles={styles} />
        <Pressable
          testID="keypad-backspace"
          style={({ pressed }) => [styles.key, styles.actionKey, pressed && styles.keyPressed]}
          onPress={() => press('backspace')}
          accessibilityRole="button"
          accessibilityLabel={t('keypad.backspace')}
        >
          <Text style={styles.digitText}>⌫</Text>
        </Pressable>
      </View>

      <View style={styles.row}>
        <Pressable
          testID="keypad-decimal"
          style={({ pressed }) => [
            styles.key,
            !allowDecimal && styles.keyDisabled,
            pressed && allowDecimal && styles.keyPressed,
          ]}
          disabled={!allowDecimal}
          accessibilityState={{ disabled: !allowDecimal }}
          onPress={() => press(decimalSeparator)}
          accessibilityRole="button"
          accessibilityLabel={t('keypad.decimal')}
        >
          <Text style={[styles.digitText, !allowDecimal && styles.disabledText]}>{decimalSeparator}</Text>
        </Pressable>
        <DigitKey digit="0" onPress={press} styles={styles} />
        <Pressable
          testID="keypad-next"
          style={({ pressed }) => [styles.key, styles.nextKey, pressed && styles.nextPressed]}
          onPress={onNext}
          accessibilityRole="button"
          accessibilityLabel={t('keypad.next')}
        >
          <Text style={styles.nextText}>{t('keypad.next')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

type Styles = ReturnType<typeof createStyles>;

function DigitKey({
  digit,
  onPress,
  styles,
}: {
  digit: '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
  onPress: (key: KeypadKey) => void;
  styles: Styles;
}) {
  return (
    <Pressable
      testID={`keypad-digit-${digit}`}
      style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
      onPress={() => onPress(digit)}
      accessibilityRole="button"
      accessibilityLabel={digit}
    >
      <Text style={styles.digitText}>{digit}</Text>
    </Pressable>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      backgroundColor: colors.background,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      padding: spacing.compact,
      gap: spacing.compact,
    },
    toolbar: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      alignItems: 'center',
    },
    dismissButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 36,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: radius.sm,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    dismissText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.primary,
    },
    row: {
      flexDirection: 'row',
      gap: spacing.compact,
    },
    key: {
      flex: 1,
      minHeight: MIN_KEY_HEIGHT,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    keyPressed: {
      backgroundColor: colors.surfaceMuted,
    },
    keyDisabled: {
      opacity: 0.4,
    },
    stepKey: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    actionKey: {
      backgroundColor: colors.neutral,
    },
    nextKey: {
      flex: 2,
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    nextPressed: {
      backgroundColor: colors.primaryPressed,
    },
    digitText: {
      fontSize: 20,
      fontWeight: '700',
      color: colors.text,
      fontVariant: ['tabular-nums'],
    },
    disabledText: {
      color: colors.textMuted,
    },
    stepText: {
      fontSize: 16,
      fontWeight: '700',
      color: colors.primary,
      fontVariant: ['tabular-nums'],
    },
    nextText: {
      fontSize: 16,
      fontWeight: '700',
      color: colors.onPrimary,
    },
  });
