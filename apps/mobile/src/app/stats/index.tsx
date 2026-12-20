import { router } from 'expo-router';

import { db } from '@/db';
import { useDbQuery } from '@/db/useDbQuery';
import { safeBack, safePush } from '@/lib/navigation';
import { useAuth } from '@/modules/auth';
import { listExerciseRecords, StatsScreen } from '@/modules/stats';
import { getWorkoutViews, listFinishedWorkoutIds } from '@/modules/workout';

const STATS_TABLES = ['workouts', 'workout_exercises', 'sets', 'exercises'] as const;

export default function StatsRoute() {
  const userId = useAuth().session?.user.id;
  const records = useDbQuery(() => (userId ? listExerciseRecords(db, userId) : []), [userId], STATS_TABLES);
  const workouts = useDbQuery(
    () => (userId ? getWorkoutViews(db, listFinishedWorkoutIds(db, userId, null)) : []),
    [userId],
    STATS_TABLES,
  );
  return (
    <StatsScreen
      records={records}
      workouts={workouts}
      onBack={() => safeBack()}
      onOpenExercise={(exerciseId) => safePush({ pathname: '/stats/[exerciseId]', params: { exerciseId } })}
      onStartWorkout={() => router.navigate('/(tabs)/workout')}
    />
  );
}

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
