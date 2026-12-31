import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { db } from '@/db';
import { useDbQuery } from '@/db/useDbQuery';
import { safePush } from '@/lib/navigation';
import { supabase } from '@/lib/supabase';
import { spacing, type ThemeColors, TOUCH_TARGET, typography, useTheme } from '@/lib/theme';
import { Button, EmptyState, ScreenSafeArea, Text } from '@/lib/ui';
import { useToday } from '@/lib/useToday';
import { useAuth } from '@/modules/auth';
import { loadWeekSummary, localDateKey, UsernamePrompt, WeekWeather } from '@/modules/profile';
import { FeedList, loadFeed } from '@/modules/social';

const WORKOUT_TABLES = ['workouts'] as const;

export default function HomeScreen() {
  const { t } = useTranslation();
  const { offline, session } = useAuth();
  const userId = session?.user.id ?? '';
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const load = useCallback(() => loadFeed(supabase, userId), [userId]);
  const today = useToday();
  const workoutsThisWeek = useDbQuery(
    () => (userId ? loadWeekSummary(db, userId, today).workoutCount : 0),
    [userId, localDateKey(today)],
    WORKOUT_TABLES,
  );
  const empty = (
    <EmptyState
      testID="home-empty"
      icon={{ ios: 'person.2', android: 'group', web: 'group' }}
      title={t('home.emptyTitle')}
      description={t('home.empty')}
      actionLabel={offline ? undefined : t('home.findPeople')}
      onAction={offline ? undefined : () => safePush('/users')}
    />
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
      {userId ? <WeekWeather workouts={workoutsThisWeek} onPress={() => safePush('/calendar')} /> : null}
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
  title: { color: colors.text, flexShrink: 1, ...typography.hero },
});

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
