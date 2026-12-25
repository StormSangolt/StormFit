import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { safePush } from '@/lib/navigation';
import { supabase } from '@/lib/supabase';
import { spacing, type ThemeColors, TOUCH_TARGET, useTheme } from '@/lib/theme';
import { Button, ScreenSafeArea } from '@/lib/ui';
import { useAuth } from '@/modules/auth';
import { UsernamePrompt } from '@/modules/profile';
import { FeedList, loadFeed } from '@/modules/social';

export default function HomeScreen() {
  const { t } = useTranslation();
  const { offline, session } = useAuth();
  const userId = session?.user.id ?? '';
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const load = useCallback(() => loadFeed(supabase, userId), [userId]);
  const empty = (
    <View style={styles.emptyCard}>
      <View style={styles.mark}><Text style={styles.markText}>⌂</Text></View>
      <Text style={styles.empty}>{t('home.empty')}</Text>
    </View>
  );
  return (
    <ScreenSafeArea style={styles.container} edges={['top']}>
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
      {offline || !userId ? null : <UsernamePrompt key={`username-${userId}`} userId={userId} />}
      {/* The key drops one account's feed when another signs in. */}
      {offline || !userId ? empty : (
        <FeedList
          key={userId}
          load={load}
          empty={empty}
          onOpenUser={(id) => safePush({ pathname: '/users/[id]', params: { id } })}
          onOpenWorkout={(id) => safePush({ pathname: '/feed/[id]', params: { id } })}
        />
      )}
    </ScreenSafeArea>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  container: { flex: 1, padding: spacing.screen, paddingBottom: 0, gap: spacing.section, backgroundColor: colors.background },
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
