/** Snackbar with «Angre» shown for a short time after deleting a set. */
import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { radius, type ThemeColors, useTheme } from '@/lib/theme';

/** How long «Angre» stays after deleting a set. */
export const UNDO_MS = 5000;

interface Props {
  /** The deleted set's id: each deletion gets its own full UNDO_MS. */
  id: string;
  /** Its number, for «Sett N slettet». */
  n: number;
  onUndo: () => void;
  onDismiss: () => void;
  /** How long it stays; UNDO_MS unless a test shortens it. */
  ms?: number;
}

/** Short bar after deleting a set: «Sett N slettet» and «Angre». Goes away by itself. */
export function UndoBar({ id, n, onUndo, onDismiss, ms = UNDO_MS }: Props) {
  const { t } = useTranslation('workout');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  useEffect(() => {
    const timer = setTimeout(onDismiss, ms);
    return () => clearTimeout(timer);
  }, [id, onDismiss, ms]);
  return (
    <View style={styles.bar}>
      <Text style={styles.text}>{t('set.deleted', { n })}</Text>
      <Pressable onPress={onUndo} hitSlop={8} accessibilityRole="button" style={styles.button}>
        <Text style={styles.buttonText}>{t('set.undo')}</Text>
      </Pressable>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginHorizontal: 12,
      marginBottom: 8,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    text: { flex: 1, color: colors.text, fontSize: 15 },
    button: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8, backgroundColor: colors.primarySoft },
    buttonText: { color: colors.primary, fontWeight: '700' },
  });
