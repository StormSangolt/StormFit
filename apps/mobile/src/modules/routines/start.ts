import { fail, type Result } from '@/lib/result';
import { startWorkoutFromPlan } from '@/modules/workout';

import { ROUTINE_ERRORS } from './errors';
import { getRoutine, type RepositoryDeps } from './routineStorage';

/**
 * Starts a workout from one of the user's routines: its exercises in order,
 * each with the routine's number of empty sets. Only local SQLite, so it works
 * offline. Fails with the workout module's `activeExists` while a workout is
 * active, unless `discardActive` is set (the user chose «Start ny økt»).
 */
export function startRoutine(
  deps: RepositoryDeps,
  userId: string,
  routineId: string,
  options: { discardActive?: boolean } = {},
): Result<string> {
  const routine = getRoutine(deps.db, userId, routineId);
  if (!routine) return fail(ROUTINE_ERRORS.notFound);
  return startWorkoutFromPlan(
    deps,
    userId,
    {
      routineId: routine.id,
      exercises: routine.exercises.map((e) => ({
        exerciseId: e.exerciseId,
        sets: e.targetSets,
      })),
    },
    options,
  );
}
