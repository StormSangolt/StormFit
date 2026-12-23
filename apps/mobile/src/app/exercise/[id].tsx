import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { db } from '@/db';
import { useDbQuery } from '@/db/useDbQuery';
import { safeBack, safePush } from '@/lib/navigation';
import { useAuth } from '@/modules/auth';
import { ExerciseDetailScreen, getExerciseListItem } from '@/modules/exercises';
import {
  ExerciseHistoryList,
  ExerciseProgressCard,
  ExerciseRecordsCard,
  getExerciseProgress,
  loadExerciseHistory,
  loadExerciseRecordsSummary,
} from '@/modules/stats';

const HISTORY_TABLES = ['workouts', 'workout_exercises', 'sets', 'exercises', 'body_measurements'] as const;

export default function ExerciseDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useAuth().session?.user.id;
  const [retryKey, setRetryKey] = useState(0);
  const exercise = useDbQuery(() => (id ? getExerciseListItem(db, id) : null), [id, retryKey], ['exercises']);
  const records = useDbQuery(
    () => (id && userId ? loadExerciseRecordsSummary(db, userId, id) : null),
    [id, userId, retryKey],
    HISTORY_TABLES,
  );

  const progress = useDbQuery(
    () => (id && userId ? getExerciseProgress(db, userId, id) : []),
    [id, userId, retryKey],
    HISTORY_TABLES,
  );
  // Assisted exercises log the helping weight (more is weaker), so graph, best set and 1RM would mislead.
  const assisted = exercise?.type === 'bodyweight_assisted';

  return (
    <ExerciseDetailScreen
      exercise={exercise}
      onBack={() => safeBack()}
      onRetry={() => setRetryKey((n) => n + 1)}
      // Without a logged weight (reps or time only) there is nothing to draw.
      chart={assisted || progress.length === 0 ? undefined : <ExerciseProgressCard progress={progress} />}
      records={assisted ? undefined : <ExerciseRecordsCard summary={records} />}
      // Composed here: modules/stats imports modules/exercises, so the screen cannot import stats.
      history={<ExerciseHistoryTab key={retryKey} exerciseId={id} userId={userId} />}
    />
  );
}

/** Reads up to 50 whole workouts, so it is a component of its own: the screen only mounts it when the tab is open (#238). */
function ExerciseHistoryTab({ exerciseId, userId }: { exerciseId: string | undefined; userId: string | undefined }) {
  const history = useDbQuery(
    () => (exerciseId && userId ? loadExerciseHistory(db, userId, exerciseId) : []),
    [exerciseId, userId],
    HISTORY_TABLES,
  );
  return (
    <ExerciseHistoryList
      rows={history}
      // `from` tells the workout page not to link back here, so the stack cannot loop (#33).
      onSelectWorkout={(workoutId) => safePush({ pathname: '/workout/[id]', params: { id: workoutId, from: 'exercise' } })}
    />
  );
}

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
