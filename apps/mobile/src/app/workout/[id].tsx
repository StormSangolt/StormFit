import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { db } from '@/db';
import { useDbQuery } from '@/db/useDbQuery';
import { attempt } from '@/lib/result';
import { notify } from '@/lib/ErrorView';
import { safeBack, safePush } from '@/lib/navigation';
import { repositoryDeps } from '@/lib/repositoryDeps';
import { startWorkoutAgainAndOpen } from '@/wiring/startRoutine';
import { useAuth } from '@/modules/auth';
import { deleteWorkout, getActiveWorkoutId, getWorkoutView, WORKOUT_ERRORS, WorkoutDetailScreen } from '@/modules/workout';

const DETAIL_TABLES = ['workouts', 'workout_exercises', 'sets', 'exercises', 'body_measurements'] as const;

export default function WorkoutDetailRoute() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  // Opened from an exercise page: the names stay plain text, so exercise → workout → exercise cannot loop (#33).
  const openedFromExercise = from === 'exercise';
  const { t } = useTranslation();
  const userId = useAuth().session?.user.id;
  const workout = useDbQuery(() => (id ? getWorkoutView(db, id) : null), [id], DETAIL_TABLES);
  // From an exercise page during a workout the saved one is read-only: repeating it would stack a second active screen (#130).
  const activeId = useDbQuery(() => (userId ? getActiveWorkoutId(db, userId) : null), [userId], ['workouts']);
  const locked = openedFromExercise && activeId !== null;

  const handleDelete = (workoutId: string) => {
    if (!userId) return;
    const result = attempt(() => deleteWorkout(repositoryDeps, userId, workoutId), WORKOUT_ERRORS.saveFailed, {
      flow: 'workout',
      operation: 'delete',
    });
    if (!result.ok) {
      notify(t('error.withCode', { code: result.code }));
      return;
    }
    safeBack();
  };

  return (
    <WorkoutDetailScreen
      workout={workout}
      onBack={() => safeBack()}
      onDelete={locked ? undefined : handleDelete}
      onEdit={locked ? undefined : (workoutId) => safePush({ pathname: '/workout/edit', params: { id: workoutId } })}
      onRepeat={
        locked
          ? undefined
          : (workoutId) => {
              if (userId) startWorkoutAgainAndOpen(userId, workoutId);
            }
      }
      onOpenExercise={
        openedFromExercise
          ? undefined
          : (exerciseId) => safePush({ pathname: '/exercise/[id]', params: { id: exerciseId } })
      }
      onSaveAsRoutine={(workoutId) =>
        safePush({ pathname: '/routine/edit', params: { fromWorkoutId: workoutId } })
      }
    />
  );
}

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
