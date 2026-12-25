/** The «⋯» menu of one routine card: edit or delete it (#76). */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { AppModal, DragSheet, useSheetInsets } from '@/lib/ui';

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

  const option = (testID: string, label: string, onPress: () => void, destructive = false) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}
      onPress={() => {
        onClose();
        onPress();
      }}
    >
      <Text style={[styles.label, destructive && styles.destructive]}>{label}</Text>
    </Pressable>
  );

  return (
    <AppModal transparent animationType="fade" onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.root}>
        <View style={[styles.backdrop, { paddingTop: insets.top }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('menu.close')} />
          <DragSheet onDismiss={onClose} style={[styles.sheet, { paddingBottom: Math.max(28, insets.bottom + 12) }]} testID="routine-menu">
            <Text style={styles.title} numberOfLines={1}>
              {routineName}
            </Text>
            {option('routine-menu-edit', t('menu.edit'), onEdit)}
            {option('routine-menu-delete', t('menu.delete'), onDelete, true)}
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
    destructive: { color: colors.danger },
  });
