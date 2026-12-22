import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { db } from '@/db';
import { useDbQuery } from '@/db/useDbQuery';
import { safeBack, safePush } from '@/lib/navigation';
import { useAuth } from '@/modules/auth';
import { ExerciseDetailScreen, getExerciseListItem } from '@/modules/exercises';
import {
  ExerciseHistoryList,
  ExerciseRecordsCard,
  loadExerciseHistory,
  loadExerciseRecordsSummary,
} from '@/modules/stats';

const HISTORY_TABLES = ['workouts', 'workout_exercises', 'sets', 'exercises', 'body_measurements'] as const;

export default function ExerciseDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useAuth().session?.user.id;
  const [retryKey, setRetryKey] = useState(0);
  const exercise = useDbQuery(() => (id ? getExerciseListItem(db, id) : null), [id, retryKey], ['exercises']);
  // History is composed here: modules/stats imports modules/exercises, so the screen cannot import stats.
  const history = useDbQuery(
    () => (id && userId ? loadExerciseHistory(db, userId, id) : []),
    [id, userId, retryKey],
    HISTORY_TABLES,
  );
  const records = useDbQuery(
    () => (id && userId ? loadExerciseRecordsSummary(db, userId, id) : null),
    [id, userId, retryKey],
    HISTORY_TABLES,
  );

  return (
    <ExerciseDetailScreen
      exercise={exercise}
      onBack={() => safeBack()}
      onRetry={() => setRetryKey((n) => n + 1)}
      // Assisted exercises log the helping weight (more is weaker), so best set and 1RM would mislead.
      records={exercise?.type === 'bodyweight_assisted' ? undefined : <ExerciseRecordsCard summary={records} />}
      history={
        <ExerciseHistoryList
          rows={history}
          // `from` tells the workout page not to link back here, so the stack cannot loop (#33).
          onSelectWorkout={(workoutId) =>
            safePush({ pathname: '/workout/[id]', params: { id: workoutId, from: 'exercise' } })
          }
        />
      }
    />
  );
}

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
