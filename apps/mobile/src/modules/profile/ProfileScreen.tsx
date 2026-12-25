import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { type ReactNode, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { useDbQuery } from '@/db/useDbQuery';
import { attempt } from '@/lib/result';
import { notify } from '@/lib/ErrorView';
import { navPressProps, prefetchRoute, safePush } from '@/lib/navigation';
import { usePreferences } from '@/lib/preferences';
import { radius, spacing, useTheme } from '@/lib/theme';
import { EmptyState, MetricRow, PRESSED, ScreenSafeArea } from '@/lib/ui';
import { useToday } from '@/lib/useToday';
import { kgToDisplayWeight } from '@/lib/weight';
import { useAuth } from '@/modules/auth';
import { useSyncStatus, workoutSyncProblem } from '@/modules/sync';
import { deleteWorkout, type RepositoryDeps, WORKOUT_ERRORS, WorkoutHistoryCard } from '@/modules/workout';

import { latestBodyWeight } from './bodyWeightStorage';
import { localDateKey } from './calendar';
import { HISTORY_PAGE_SIZE, loadProfileHistory, type ProfileHistory } from './history';
import { emptyProfileOverview, loadProfileOverview, profileInitials } from './overview';
import { ProfileWeekCard } from './ProfileWeekCard';

const NO_HISTORY: ProfileHistory = { finishedCount: 0, workouts: [], hasMore: false };
const WORKOUT_TABLES = ['workouts', 'workout_exercises', 'sets', 'body_measurements'] as const;
const BODY_MEASUREMENT_TABLES = ['body_measurements'] as const;

interface ProfileScreenProps {
  deps: RepositoryDeps;
  /** Optional clock override for deterministic tests. */
  today?: Date;
  /** Workouts that are not in Hevy yet (#22), by id. */
  hevyProblems?: ReadonlyMap<string, 'waiting' | 'failed'>;
  /** The user's picture (#2), from the social module. Without it the initials show. */
  avatar?: (initials: string) => ReactNode;
}

/**
 * Profil: identity & KPI header with settings gear button, conditional sync alert when
 * pending/failed, «This week» strip linking to Calendar, and the user's workout history
 * newest first. More is read from local SQLite when the list reaches the bottom.
 */
export function ProfileScreen({ deps, today: todayProp, hevyProblems, avatar }: ProfileScreenProps) {
  const { t, i18n } = useTranslation('profile');
  const { session, offline } = useAuth();
  const { colors } = useTheme();
  const userId = session?.user.id;
  const today = useToday(todayProp, deps.now);
  const dayKey = localDateKey(today);

  const [limit, setLimit] = useState(HISTORY_PAGE_SIZE);
  const history = useDbQuery(() => (userId ? loadProfileHistory(deps.db, userId, limit) : NO_HISTORY), [userId, limit]);
  const overview = useDbQuery(
    () => (userId ? loadProfileOverview(deps.db, userId, today) : emptyProfileOverview(today)),
    [userId, dayKey],
    WORKOUT_TABLES,
  );
  const latestWeight = useDbQuery(
    () => (userId ? latestBodyWeight(deps.db, userId) : null),
    [userId],
    BODY_MEASUREMENT_TABLES,
  );
  const { preferences } = usePreferences();
  const number = useMemo(() => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }), [i18n.language]);
  const sync = useSyncStatus(deps.db, offline ? undefined : userId, deps.now);
  const notice = sync.notice;

  const currentWeek = overview.week;
  const currentStreakWeeks = overview.currentStreakWeeks;

  const loadMore = () => {
    if (history.hasMore && history.workouts.length >= limit) setLimit(limit + HISTORY_PAGE_SIZE);
  };

  const remove = (workoutId: string) => {
    if (!userId) return;
    const result = attempt(() => deleteWorkout(deps, userId, workoutId), WORKOUT_ERRORS.saveFailed, {
      flow: 'workout',
      operation: 'delete',
    });
    if (!result.ok) notify(t('error.withCode', { ns: 'common', code: result.code }));
  };

  const displayName = session?.user.email?.split('@')[0] ?? t('overview.localAthlete');
  const initials = profileInitials(session?.user.email);
  const header = (
    <View style={styles.header}>
      <View style={styles.topBar}>
        <Text style={[styles.title, { color: colors.text }]}>{t('title')}</Text>
        <Pressable
          testID="profile-open-settings"
          accessibilityRole="button"
          accessibilityLabel={t('settings.openLabel')}
          {...navPressProps('/settings')}
          hitSlop={8}
          style={({ pressed }) => [
            styles.settingsButton,
            { backgroundColor: colors.surface, borderColor: colors.border },
            pressed && styles.pressed,
          ]}
        >
          <SymbolView
            name={{ ios: 'gearshape', android: 'settings', web: 'settings' }}
            tintColor={colors.text}
            size={20}
          />
        </Pressable>
      </View>

      {/* Profile Identity + KPI Row */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.identityRow}>
          {avatar?.(initials) ?? (
            <View style={[styles.avatar, { backgroundColor: colors.primarySoft }]}>
              <Text style={[styles.avatarText, { color: colors.primary }]}>{initials}</Text>
            </View>
          )}
          <View style={styles.identityText}>
            <Text style={[styles.displayName, { color: colors.text }]} numberOfLines={1}>
              {displayName}
            </Text>
            {offline ? (
              <Text style={[styles.account, { color: colors.textMuted }]}>{t('offlineMode')}</Text>
            ) : session?.user.email ? (
              <Text style={[styles.account, { color: colors.textMuted }]} numberOfLines={1}>
                {t('signedInAs', { email: session.user.email })}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={[styles.kpiDivider, { backgroundColor: colors.border }]} />

        <MetricRow
          testID="profile-kpi-row"
          items={[
            { label: t('overview.workouts'), value: String(history.finishedCount) },
            { label: t('overview.thisWeek'), value: String(currentWeek.workoutCount) },
            {
              label: t('overview.streak'),
              value: t('calendar.stats.weeksValue', { count: currentStreakWeeks }),
              accent: true,
            },
          ]}
        />

        <View style={[styles.kpiDivider, { backgroundColor: colors.border }]} />

        <Pressable
          testID="profile-open-stats"
          accessibilityRole="button"
          {...navPressProps('/stats')}
          style={({ pressed }) => [styles.statsRow, pressed && styles.pressed]}
        >
          <Text style={[styles.statsRowLabel, { color: colors.text }]}>{t('overview.stats')}</Text>
          <Text style={[styles.statsRowChevron, { color: colors.primary }]}>›</Text>
        </Pressable>

        <Pressable
          testID="profile-open-body-weight"
          accessibilityRole="button"
          accessibilityLabel={t('bodyWeight.open')}
          {...navPressProps('/body-weight')}
          style={({ pressed }) => [styles.statsRow, pressed && styles.pressed]}
        >
          <Text style={[styles.statsRowLabel, { color: colors.text }]}>{t('bodyWeight.title')}</Text>
          <View style={styles.rowEnd}>
            <Text testID="profile-body-weight-latest" style={[styles.rowValue, { color: colors.textMuted }]}>
              {latestWeight
                ? t('bodyWeight.value', {
                    value: number.format(kgToDisplayWeight(latestWeight.weightKg, preferences.weightUnit)),
                    unit: preferences.weightUnit,
                  })
                : t('bodyWeight.none')}
            </Text>
            <Text style={[styles.statsRowChevron, { color: colors.primary }]}>›</Text>
          </View>
        </Pressable>

        {/* Sync is silent while it works: only a change the server rejected, or one stuck for a day, is shown. */}
        {notice ? (
          <View
            style={[
              styles.syncBar,
              { backgroundColor: notice.kind === 'failed' ? colors.dangerSoft : colors.primarySoft },
            ]}
            testID="profile-sync-status"
          >
            <Text
              style={[
                styles.syncLabel,
                { color: notice.kind === 'failed' ? colors.danger : colors.primary },
              ]}
            >
              {t(`sync.${notice.kind}`, { count: notice.count })}
            </Text>
            <Pressable
              style={({ pressed }) => [
                styles.retryButton,
                { backgroundColor: notice.kind === 'failed' ? colors.danger : colors.primary },
                pressed && styles.pressed,
              ]}
              onPress={sync.retry}
              accessibilityRole="button"
            >
              <Text style={[styles.retryText, { color: colors.onPrimary }]}>
                {notice.kind === 'failed' ? t('sync.retry') : t('sync.syncNow')}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {/* «This week» strip linking to Calendar (#119, #324) */}
      <ProfileWeekCard
        deps={deps}
        userId={userId}
        dayKey={dayKey}
        getNow={() => today}
        currentWeek={currentWeek}
        onOpenCalendar={() => safePush('/calendar')}
        onOpenDay={({ date, workoutIds }) =>
          safePush(
            workoutIds.length === 1
              ? { pathname: '/workout/[id]', params: { id: workoutIds[0]! } }
              : { pathname: '/calendar', params: { date: localDateKey(date) } },
          )
        }
        onPressIn={() => prefetchRoute('/calendar')}
      />

      <Text style={[styles.section, { color: colors.text }]}>{t('history.title')}</Text>
    </View>
  );

  return (
    <ScreenSafeArea style={[styles.screen, { backgroundColor: colors.background }]} edges={['top']}>
      <FlatList
        testID="profile-history"
        style={styles.flex}
        data={history.workouts}
        keyExtractor={(w) => w.id}
        renderItem={({ item }) => (
          <WorkoutHistoryCard
            workout={item}
            onPress={(id) => safePush({ pathname: '/workout/[id]', params: { id } })}
            onDelete={remove}
            syncStatus={workoutSyncProblem(
              [item.id, ...item.exercises.map((e) => e.id), ...item.exercises.flatMap((e) => e.sets.map((s) => s.id))],
              sync.byEntity,
            )}
            hevyStatus={hevyProblems?.get(item.id)}
          />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <EmptyState
            testID="profile-empty-state"
            icon={{ ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' }}
            title={t('history.emptyTitle')}
            description={t('history.empty')}
            actionLabel={t('history.emptyAction')}
            onAction={() => router.navigate('/(tabs)/workout')}
            actionTestID="profile-empty-action"
          />
        }
        onEndReached={loadMore}
        // Load the next page while two screens of list are still left, so scrolling does not stop at the bottom.
        onEndReachedThreshold={2}
        contentContainerStyle={[styles.container, { backgroundColor: colors.background }]}
      />
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  container: { padding: spacing.screen, gap: 12, flexGrow: 1 },
  header: { gap: 14 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: { fontSize: 28, fontWeight: '700', letterSpacing: -0.5 },
  settingsButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    padding: spacing.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    gap: 12,
  },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 17, fontWeight: '700' },
  identityText: { flex: 1, gap: 2 },
  displayName: { fontSize: 17, fontWeight: '700' },
  account: { fontSize: 12, lineHeight: 16 },
  kpiDivider: { height: 1 },
  syncBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: radius.md,
  },
  syncLabel: { flex: 1, fontSize: 13, fontWeight: '700' },
  retryButton: {
    paddingVertical: 6,
    paddingHorizontal: 11,
    borderRadius: radius.sm,
  },
  retryText: { fontSize: 12, fontWeight: '700' },
  section: { fontSize: 19, fontWeight: '700', marginTop: 4 },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  statsRowLabel: { fontSize: 15, fontWeight: '600' },
  statsRowChevron: { fontSize: 20, fontWeight: '600' },
  rowEnd: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowValue: { fontSize: 14, fontWeight: '600' },
  pressed: PRESSED,
});
