import { useLocalSearchParams } from 'expo-router';

import { db } from '@/db';
import { useDbQuery } from '@/db/useDbQuery';
import { safeBack } from '@/lib/navigation';
import { useAuth } from '@/modules/auth';
import { ExerciseStatsScreen, getExerciseProgress, getExerciseRecord } from '@/modules/stats';

const STATS_TABLES = ['workouts', 'workout_exercises', 'sets', 'exercises', 'body_measurements'] as const;

export default function ExerciseStatsRoute() {
  const { exerciseId } = useLocalSearchParams<{ exerciseId: string }>();
  const userId = useAuth().session?.user.id;
  const data = useDbQuery(
    () => {
      if (!userId || !exerciseId) return { record: null, progress: [] };
      return {
        record: getExerciseRecord(db, userId, exerciseId),
        progress: getExerciseProgress(db, userId, exerciseId),
      };
    },
    [userId, exerciseId],
    STATS_TABLES,
  );
  return <ExerciseStatsScreen record={data.record} progress={data.progress} onBack={() => safeBack()} />;
}

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
