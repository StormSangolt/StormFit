import { Tabs } from 'expo-router';
import { BottomTabBar } from 'expo-router/tabs';
import { SymbolView } from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { db } from '@/db';
import { useDbQuery } from '@/db/useDbQuery';
import { attempt } from '@/lib/result';
import { ErrorView, notify } from '@/lib/ErrorView';
import { safePush } from '@/lib/navigation';
import { OFFLINE_MODE, OFFLINE_USER_ID } from '@/lib/offlineMode';
import { repositoryDeps } from '@/lib/repositoryDeps';
import { appRestTimer } from '@/wiring/appRestTimer';
import { useClearRejectedValues } from '@/wiring/clearRejectedValues';
import { tryMoveStarterExercises, useMoveStarterExercises } from '@/wiring/moveStarterExercises';
import { supabase, supabaseRetryAfter } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import { useAuth } from '@/modules/auth';
import { refreshExerciseLibrary } from '@/modules/exercises';
import { supabaseRemote, useAdoptLocalUser, useOutboxSync } from '@/modules/sync';
import {
  discardWorkout,
  endWorkoutAndStopRest,
  getActiveWorkoutId,
  getActiveWorkoutStart,
  ResumeBubble,
  WORKOUT_ERRORS,
} from '@/modules/workout';

// Offline builds never talk to Supabase, so they never sync.
const remote = OFFLINE_MODE ? null : supabaseRemote(supabase, supabaseRetryAfter.take);
// Pulled rows can still name a starter exercise the Hevy list has replaced (#142).
const moveStarterAfterPull = (userId: string) => tryMoveStarterExercises(db, userId);
// Before the pull, so pulled workouts find their exercises (#365).
const fetchLibraryBeforePull = async (force: boolean) => {
  const result = await refreshExerciseLibrary(db, supabase, { force });
  return result.ok && result.value.fetched > 0;
};
// The resume bubble only depends on whether an active workout exists, not on set edits inside it.
const ACTIVE_WORKOUT_TABLES = ['workouts'] as const;

export default function TabsLayout() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const userId = useAuth().session?.user.id;
  useMoveStarterExercises(db, userId, OFFLINE_USER_ID);
  useClearRejectedValues(repositoryDeps, userId, OFFLINE_USER_ID);
  // Workouts saved by an offline build follow the account at its first sign-in.
  // Sync waits until adoption succeeds, so rows owned by the offline user are never pushed.
  const adoption = useAdoptLocalUser(db, OFFLINE_USER_ID, userId, !OFFLINE_MODE);
  useOutboxSync(db, adoption.ready ? remote : null, userId, moveStarterAfterPull, fetchLibraryBeforePull);
  // The workout view is a screen above the tabs, so the bubble only shows outside it.
  const activeSince = useDbQuery(
    () => (adoption.ready && userId ? getActiveWorkoutStart(db, userId) : null),
    [adoption.ready, userId],
    ACTIVE_WORKOUT_TABLES,
  );

  if (adoption.errorCode) return <ErrorView code={adoption.errorCode} onRetry={adoption.retry} />;

  const discardActive = () => {
    const workoutId = userId ? getActiveWorkoutId(db, userId) : null;
    if (!userId || !workoutId) return;
    const result = attempt(
      () => endWorkoutAndStopRest(() => discardWorkout(repositoryDeps, userId, workoutId), appRestTimer),
      WORKOUT_ERRORS.saveFailed,
      { flow: 'workout', operation: 'discard' },
    );
    if (!result.ok) notify(t('error.withCode', { code: result.code }));
  };

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: [styles.tabBar, { backgroundColor: colors.surface, borderTopColor: colors.border }],
        tabBarLabelStyle: styles.tabLabel,
      }}
      tabBar={(props) => (
        <View style={{ backgroundColor: colors.background }}>
          {activeSince && (
            <ResumeBubble
              startedAt={activeSince}
              restTimer={appRestTimer}
              onPress={() => safePush('/workout/active')}
              onDiscard={discardActive}
            />
          )}
          <BottomTabBar {...props} />
        </View>
      )}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabs.home'),
          tabBarIcon: ({ color, size, focused }) => (
            <SymbolView
              name={{ ios: focused ? 'house.fill' : 'house', android: 'home', web: 'home' }}
              tintColor={color}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="workout"
        options={{
          title: t('tabs.workout'),
          tabBarIcon: ({ color, size, focused }) => (
            <SymbolView
              name={{ ios: focused ? 'dumbbell.fill' : 'dumbbell', android: 'fitness_center', web: 'fitness_center' }}
              tintColor={color}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tabs.profile'),
          tabBarIcon: ({ color, size, focused }) => (
            <SymbolView
              name={{ ios: focused ? 'person.fill' : 'person', android: 'person', web: 'person' }}
              tintColor={color}
              size={size}
            />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: { borderTopWidth: 1 },
  tabLabel: { fontWeight: '600' },
});
