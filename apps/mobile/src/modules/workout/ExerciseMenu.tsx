/** The «⋯» menu of one exercise in the active workout: replace it, swap it with the next when it is busy (#171), or delete it (#205). */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { AppModal, DragSheet, useSheetInsets } from '@/lib/ui';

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

  const option = (label: string, hint: string | null, onPress: () => void, danger = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint ?? undefined}
      style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}
      onPress={() => {
        onClose();
        onPress();
      }}
    >
      <Text style={[styles.label, danger && { color: colors.danger }]}>{label}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </Pressable>
  );

  return (
    <AppModal transparent animationType="fade" onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.root}>
        <View style={[styles.backdrop, { paddingTop: insets.top }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('set.cancel')} />
          <DragSheet onDismiss={onClose} style={[styles.sheet, { paddingBottom: Math.max(28, insets.bottom + 12) }]} testID="exercise-menu">
            <Text style={styles.title}>{exerciseName}</Text>
            {onBusy ? option(t('menu.busy'), t('menu.busyHint'), onBusy) : null}
            {onReplace ? option(t('replace.label'), null, onReplace) : null}
            {onDelete ? option(t('menu.delete'), null, onDelete, true) : null}
          </DragSheet>
        </View>
      </GestureHandlerRootView>
    </AppModal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1 },
    backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlayTint },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      borderTopWidth: 1,
      borderColor: colors.border,
      padding: spacing.screen,
      paddingTop: 0, // the drag handle gives the space
      paddingBottom: 28,
      gap: 8,
    },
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
