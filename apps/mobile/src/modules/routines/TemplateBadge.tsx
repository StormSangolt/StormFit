/** Small «Ferdiglaget» mark on a routine copied from a ready-made program (#75). */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';

import { radius, type ThemeColors, useTheme } from '@/lib/theme';
import { Text } from '@/lib/ui';

export function TemplateBadge() {
  const { t } = useTranslation('routines');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return <Text style={styles.badge}>{t('templates.badge')}</Text>;
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    // Grey, not the accent color: it cannot be pressed.
    badge: {
      paddingVertical: 2,
      paddingHorizontal: 6,
      borderRadius: radius.sm,
      overflow: 'hidden',
      backgroundColor: colors.neutral,
      color: colors.neutralText,
      fontSize: 11,
      fontWeight: '600',
    },
  });
