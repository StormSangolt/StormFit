/** Shown for a link the app does not know, instead of expo-router's own black page in English (#374). */
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';

import { spacing, useTheme } from '@/lib/theme';
import { EmptyState, ScreenSafeArea } from '@/lib/ui';

export default function NotFoundRoute() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <ScreenSafeArea style={[styles.screen, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <EmptyState
        icon={{ ios: 'questionmark.circle', android: 'help', web: 'help' }}
        title={t('notFound.title')}
        description={t('notFound.description')}
        actionLabel={t('notFound.home')}
        onAction={() => router.replace('/')}
        actionTestID="not-found-home"
      />
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', padding: spacing.screen },
});
