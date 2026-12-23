import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { safePush } from '@/lib/navigation';
import { spacing, type ThemeColors, TOUCH_TARGET, useTheme } from '@/lib/theme';
import { Button } from '@/lib/ui';
import { useAuth } from '@/modules/auth';

export default function HomeScreen() {
  const { t } = useTranslation();
  const { offline } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.topBar}>
        <Text style={styles.title}>{t('tabs.home')}</Text>
        {/* An offline-mode build has no server to search. */}
        {offline ? null : (
          <Button
            testID="home-find-people"
            label={t('search.title', { ns: 'social' })}
            icon={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
            variant="text"
            size="small"
            onPress={() => safePush('/users')}
          />
        )}
      </View>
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
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: TOUCH_TARGET },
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
