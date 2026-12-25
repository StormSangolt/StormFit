/** The «⋯» menu of one routine card: edit or delete it (#76). */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text } from 'react-native';

import { radius, type ThemeColors, useTheme } from '@/lib/theme';
import { type CloseSheet, Sheet, useSheetInsets } from '@/lib/ui';

interface Props {
  routineName: string;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
}

export function RoutineMenu({ routineName, onEdit, onDelete, onClose }: Props) {
  const { t } = useTranslation('routines');
  const { colors } = useTheme();
  const insets = useSheetInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const option = (close: CloseSheet, testID: string, label: string, onPress: () => void, destructive = false) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}
      onPress={() =>
        close(() => {
          onClose();
          onPress();
        })
      }
    >
      <Text style={[styles.label, destructive && styles.destructive]}>{label}</Text>
    </Pressable>
  );

  return (
    <Sheet onClose={onClose} closeLabel={t('menu.close')} style={[styles.sheet, { paddingBottom: Math.max(28, insets.bottom + 12) }]} testID="routine-menu">
      {(close) => (
        <>
            <Text style={styles.title} numberOfLines={1}>
              {routineName}
            </Text>
            {option(close, 'routine-menu-edit', t('menu.edit'), onEdit)}
            {option(close, 'routine-menu-delete', t('menu.delete'), onDelete, true)}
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
    destructive: { color: colors.danger },
  });
