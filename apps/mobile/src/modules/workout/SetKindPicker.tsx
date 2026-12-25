/** Picker for a set's kind (normal, warmup, drop set, failure). */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { setKinds, type SetKind } from '@/db/schema';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { AppModal, DragSheet, useSheetInsets } from '@/lib/ui';

interface Props {
  value: SetKind;
  onSelect: (kind: SetKind) => void;
  onClose: () => void;
}

/** Compact sheet for choosing a set's kind (normal, warmup, drop, failure) (#150). */
export function SetKindPicker({ value, onSelect, onClose }: Props) {
  const { t } = useTranslation('workout');
  const { colors } = useTheme();
  const insets = useSheetInsets();
  const { styles, badgeBg, badgeText } = useMemo(() => createStyles(colors), [colors]);

  return (
    <AppModal transparent animationType="fade" onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.root}>
      <View style={[styles.backdrop, { paddingTop: insets.top }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('set.cancel')} />
        <DragSheet onDismiss={onClose} style={[styles.sheet, { paddingBottom: Math.max(28, insets.bottom + 12) }]} testID="set-kind-picker">
          <Text style={styles.title}>{t('set.kindTitle')}</Text>
          {setKinds.map((kind) => {
            const active = kind === value;
            return (
              <Pressable
                key={kind}
                accessibilityRole="button"
                style={({ pressed }) => [styles.option, active && styles.optionActive, pressed && styles.optionPressed]}
                onPress={() => {
                  onSelect(kind);
                  onClose();
                }}
              >
                <View style={[styles.badge, badgeBg[kind]]}>
                  <Text style={[styles.badgeText, badgeText[kind]]}>
                    {kind === 'normal' ? '1' : t(`set.kindShort.${kind}`)}
                  </Text>
                </View>
                <Text style={[styles.optionLabel, active && styles.optionLabelActive]}>{t(`set.kind.${kind}`)}</Text>
                {active ? <Text style={styles.check}>✓</Text> : null}
              </Pressable>
            );
          })}
        </DragSheet>
      </View>
      </GestureHandlerRootView>
    </AppModal>
  );
}

function createStyles(colors: ThemeColors) {
  const badgeBg = StyleSheet.create({
    normal: { backgroundColor: colors.neutral },
    warmup: { backgroundColor: colors.warningSoft },
    drop: { backgroundColor: colors.primarySoft },
    failure: { backgroundColor: colors.dangerSoft },
  });

  const badgeText = StyleSheet.create({
    normal: { color: colors.neutralText },
    warmup: { color: colors.warningText },
    drop: { color: colors.primary },
    failure: { color: colors.danger },
  });

  const styles = StyleSheet.create({
    root: { flex: 1 },
    backdrop: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: colors.overlayTint,
    },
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
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 11,
      paddingHorizontal: 12,
      borderRadius: radius.md,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
    },
    optionActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    optionPressed: { opacity: 0.78 },
    badge: {
      width: 28,
      height: 28,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badgeText: { fontSize: 13, fontWeight: '800' },
    optionLabel: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.text },
    optionLabelActive: { color: colors.primary, fontWeight: '700' },
    check: { fontSize: 16, fontWeight: '700', color: colors.primary },
  });

  return { styles, badgeBg, badgeText };
}
