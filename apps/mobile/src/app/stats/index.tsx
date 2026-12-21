import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { db } from '@/db';
import { useDbQuery } from '@/db/useDbQuery';
import { safeBack, safePush } from '@/lib/navigation';
import { useAuth } from '@/modules/auth';
import {
  firstFinishedWorkoutAt,
  listExerciseRecords,
  loadMuscleCountsForRange,
  loadWorkoutsInRange,
  StatsScreen,
} from '@/modules/stats';

const STATS_TABLES = ['workouts', 'workout_exercises', 'sets', 'exercises'] as const;

/** False for the first render, true once that frame is on screen: heavy reads wait for it so the screen opens at once. */
function useAfterFirstFrame(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return ready;
}

export default function StatsRoute() {
  const userId = useAuth().session?.user.id;
  const ready = useAfterFirstFrame();
  // undefined = not read yet, so the screen does not show the empty state for a frame.
  const records = useDbQuery(
    () => (ready ? (userId ? listExerciseRecords(db, userId) : []) : undefined),
    [userId, ready],
    STATS_TABLES,
  );
  const earliestWorkout = useDbQuery(
    () => (ready && userId ? firstFinishedWorkoutAt(db, userId) : null),
    [userId, ready],
    STATS_TABLES,
  );
  const loadWorkouts = useCallback(
    (range: { from: Date; to: Date }) => (userId ? loadWorkoutsInRange(db, userId, range) : []),
    [userId],
  );
  const loadMuscleCounts = useCallback(
    (range: { from: Date; to: Date }) => (userId ? loadMuscleCountsForRange(db, userId, range).counts : {}),
    [userId],
  );
  const loadMuscleStats = useCallback(
    (range: { from: Date; to: Date }) =>
      userId
        ? loadMuscleCountsForRange(db, userId, range)
        : { counts: {}, normalized: {}, workingSets: 0, exercisesByMuscle: {} },
    [userId],
  );
  return (
    <StatsScreen
      records={records}
      loadWorkouts={loadWorkouts}
      loadMuscleCounts={loadMuscleCounts}
      loadMuscleStats={loadMuscleStats}
      earliestWorkout={earliestWorkout}
      onBack={() => safeBack()}
      onOpenExercise={(exerciseId) => safePush({ pathname: '/stats/[exerciseId]', params: { exerciseId } })}
      onStartWorkout={() => router.navigate('/(tabs)/workout')}
    />
  );
}

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
