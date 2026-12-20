import { router } from 'expo-router';
import { useCallback } from 'react';

import { db } from '@/db';
import { useDbQuery } from '@/db/useDbQuery';
import { safeBack, safePush } from '@/lib/navigation';
import { useAuth } from '@/modules/auth';
import { firstFinishedWorkoutAt, listExerciseRecords, loadWorkoutsInRange, StatsScreen } from '@/modules/stats';

const STATS_TABLES = ['workouts', 'workout_exercises', 'sets', 'exercises'] as const;

export default function StatsRoute() {
  const userId = useAuth().session?.user.id;
  const records = useDbQuery(() => (userId ? listExerciseRecords(db, userId) : []), [userId], STATS_TABLES);
  const earliestWorkout = useDbQuery(() => (userId ? firstFinishedWorkoutAt(db, userId) : null), [userId], STATS_TABLES);
  const loadWorkouts = useCallback(
    (range: { from: Date; to: Date }) => (userId ? loadWorkoutsInRange(db, userId, range) : []),
    [userId],
  );
  return (
    <StatsScreen
      records={records}
      loadWorkouts={loadWorkouts}
      earliestWorkout={earliestWorkout}
      onBack={() => safeBack()}
      onOpenExercise={(exerciseId) => safePush({ pathname: '/stats/[exerciseId]', params: { exerciseId } })}
      onStartWorkout={() => router.navigate('/(tabs)/workout')}
    />
  );
}

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
