/** The «⋯» menu of one exercise in the active workout: replace it, swap it with the next when it is busy (#171), or delete it (#205). */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text } from 'react-native';

import { radius, type ThemeColors, useTheme } from '@/lib/theme';
import { type CloseSheet, Sheet, useSheetInsets } from '@/lib/ui';

interface Props {
  exerciseName: string;
  onReplace?: () => void;
  /** Left out for the last exercise: there is nothing to swap with. */
  onBusy?: () => void;
  onDelete?: () => void;
  onClose: () => void;
}

export function ExerciseMenu({ exerciseName, onReplace, onBusy, onDelete, onClose }: Props) {
  const { t } = useTranslation('workout');
  const { colors } = useTheme();
  const insets = useSheetInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const option = (close: CloseSheet, label: string, hint: string | null, onPress: () => void, danger = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint ?? undefined}
      style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}
      onPress={() =>
        close(() => {
          onClose();
          onPress();
        })
      }
    >
      <Text style={[styles.label, danger && { color: colors.danger }]}>{label}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </Pressable>
  );

  return (
    <Sheet onClose={onClose} closeLabel={t('set.cancel')} style={[styles.sheet, { paddingBottom: Math.max(28, insets.bottom + 12) }]} testID="exercise-menu">
      {(close) => (
        <>
            <Text style={styles.title}>{exerciseName}</Text>
            {onBusy ? option(close, t('menu.busy'), t('menu.busyHint'), onBusy) : null}
            {onReplace ? option(close, t('replace.label'), null, onReplace) : null}
            {onDelete ? option(close, t('menu.delete'), null, onDelete, true) : null}
        </>
      )}
    </Sheet>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    sheet: { gap: 8 },
    title: { fontSize: 17, fontWeight: '700', color: colors.text, marginBottom: 4 },
    option: {
      paddingVertical: 11,
      paddingHorizontal: 12,
      borderRadius: radius.md,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
    },
    optionPressed: { opacity: 0.78 },
    label: { fontSize: 15, fontWeight: '600', color: colors.text },
    hint: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  });
