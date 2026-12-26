/** The «⋯» menu of one exercise in the active workout: swap it with the next when it is busy (#171), add a note, replace it, hide its sets (#378), or delete it (#205). */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text } from 'react-native';

import { radius, type ThemeColors, useTheme } from '@/lib/theme';
import { type CloseSheet, PRESSED, Sheet, useSheetInsets } from '@/lib/ui';

interface Props {
  exerciseName: string;
  /** Whether the card's sets are hidden now. */
  collapsed: boolean;
  onToggleSets: () => void;
  /** Left out when the note is already on the card. */
  onAddNote?: () => void;
  onReplace?: () => void;
  /** Left out for the last exercise: there is nothing to swap with. */
  onBusy?: () => void;
  onDelete?: () => void;
  onClose: () => void;
}

export function ExerciseMenu({ exerciseName, collapsed, onToggleSets, onAddNote, onReplace, onBusy, onDelete, onClose }: Props) {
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
            {onAddNote ? option(close, t('menu.addNote'), null, onAddNote) : null}
            {onReplace ? option(close, t('replace.label'), null, onReplace) : null}
            {option(close, collapsed ? t('menu.showSets') : t('menu.hideSets'), null, onToggleSets)}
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
    optionPressed: PRESSED,
    label: { fontSize: 15, fontWeight: '600', color: colors.text },
    hint: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  });
