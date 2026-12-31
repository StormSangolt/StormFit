import { Tabs, useIsFocused, usePathname } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { db } from '@/db';
import { useDbQuery } from '@/db/useDbQuery';
import { attempt } from '@/lib/result';
import { ErrorView, notify } from '@/lib/ErrorView';
import { safePush } from '@/lib/navigation';
import { OFFLINE_MODE, OFFLINE_USER_ID } from '@/lib/offlineMode';
import { windFor } from '@/lib/isobars';
import { repositoryDeps } from '@/lib/repositoryDeps';
import { appRestTimer } from '@/wiring/appRestTimer';
import { useClearRejectedValues } from '@/wiring/clearRejectedValues';
import { tryMoveStarterExercises, useMoveStarterExercises } from '@/wiring/moveStarterExercises';
import { supabase, supabaseRetryAfter } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import { SharedWeatherContext, TabMenu, WeatherMap } from '@/lib/ui';
import { useToday } from '@/lib/useToday';
import { useAuth } from '@/modules/auth';
import { loadWeekSummary, localDateKey } from '@/modules/profile';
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
const TAB_PATHS = ['/', '/workout', '/profile'];

export default function TabsLayout() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const focused = useIsFocused();
  const pathname = usePathname();
  const [openTab, setOpenTab] = useState(0);
  // Another screen on top of the tabs leaves the map where it was.
  const tab = TAB_PATHS.indexOf(pathname);
  if (tab >= 0 && tab !== openTab) setOpenTab(tab);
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

  // The more trainings this week, the tighter the map behind the tabs.
  const today = useToday();
  const workouts = useDbQuery(
    () => (userId ? loadWeekSummary(db, userId, today).workoutCount : 0),
    [userId, localDateKey(today)],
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
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
    <WeatherMap wind={windFor(workouts)} place={openTab - 1} drifting={focused} opacity={1} />
    <SharedWeatherContext.Provider value>
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: styles.seeThrough,
        animation: reducedMotion ? 'none' : 'shift',
      }}
      tabBar={(props) => (
        <View>
          {activeSince && (
            <ResumeBubble
              startedAt={activeSince}
              restTimer={appRestTimer}
              onPress={() => safePush('/workout/active')}
              onDiscard={discardActive}
            />
          )}
          <TabMenu {...props} />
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
    </SharedWeatherContext.Provider>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, overflow: 'hidden' },
  seeThrough: { backgroundColor: 'transparent' },
});
