/** The privacy statement (#36), opened from Settings and from the sign-in screen, so it must work without a session. */
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { safeBack } from '@/lib/navigation';
import { spacing, typography, useTheme } from '@/lib/theme';
import { Button, ScreenHeader, ScreenSafeArea } from '@/lib/ui';

const SECTIONS = ['who', 'stored', 'why', 'where', 'access', 'hevy', 'crash', 'updates', 'export', 'delete', 'keep', 'rights'] as const;

export function PrivacyScreen() {
  const { t } = useTranslation('privacy');
  const { colors } = useTheme();

  return (
    <ScreenSafeArea style={[styles.screen, { backgroundColor: colors.surface }]} edges={['top', 'bottom']}>
      <ScreenHeader
        title={t('title')}
        left={<Button testID="privacy-back" label={t('back')} variant="text" size="small" onPress={() => safeBack()} />}
      />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[typography.body, styles.body, { color: colors.text }]}>{t('intro')}</Text>
        {SECTIONS.map((section) => (
          <View key={section} style={styles.section}>
            <Text accessibilityRole="header" style={[typography.heading, { color: colors.text }]}>
              {t(`${section}.title`)}
            </Text>
            <Text style={[typography.body, styles.body, { color: colors.text }]}>{t(`${section}.body`)}</Text>
          </View>
        ))}
        <Text style={[typography.caption, { color: colors.textMuted }]}>{t('updated')}</Text>
      </ScrollView>
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: spacing.screen, paddingTop: 8, paddingBottom: 36, gap: spacing.section },
  section: { gap: 6 },
  body: { lineHeight: 23 },
});
