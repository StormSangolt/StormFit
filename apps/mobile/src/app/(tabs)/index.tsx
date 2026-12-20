import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { spacing, type ThemeColors, useTheme } from '@/lib/theme';

export default function HomeScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Text style={styles.title}>{t('tabs.home')}</Text>
      <View style={styles.emptyCard}>
        <View style={styles.mark}><Text style={styles.markText}>⌂</Text></View>
        <Text style={styles.empty}>{t('home.empty')}</Text>
      </View>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  container: { flex: 1, padding: spacing.screen, gap: spacing.section, backgroundColor: colors.background },
  title: { color: colors.text, fontSize: 28, fontWeight: '700', letterSpacing: -0.5 },
  emptyCard: {
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 22,
    paddingVertical: 28,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  mark: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
  markText: { color: colors.primary, fontSize: 24 },
  empty: { color: colors.textMuted, textAlign: 'center', lineHeight: 21 },
});

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
