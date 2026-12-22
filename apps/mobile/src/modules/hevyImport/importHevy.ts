import { attempt, ok, type Result } from '@/lib/result';
import { importedExerciseId, importedSetId } from '@/lib/importedIds';
import { type RepositoryDeps, saveWorkout } from '@/modules/workout';

import { HEVY_IMPORT_ERRORS } from './errors';
import { planHevyImport } from './plan';
import type { ExerciseLinks, HevyFile, ImportPlan } from './types';

/**
 * Imports the workouts of a parsed Hevy file as finished workouts of `userId`,
 * each whole in its own transaction. Plans again first, so workouts the user
 * already has are never added twice, also if an earlier import stopped
 * halfway. All ids follow from the file (see `@/lib/importedIds`).
 * Imported workouts are private and their sets are ticked at the workout's end.
 * `links` are the user's choices for unknown names (see `planHevyImport`).
 * Returns what was imported.
 */
export function importHevyWorkouts(deps: RepositoryDeps, userId: string, file: HevyFile, links?: ExerciseLinks): Result<ImportPlan> {
  return attempt(() => {
    const plan = planHevyImport(deps.db, userId, file, links);
    for (const w of plan.workouts) {
      saveWorkout(deps, {
        id: w.id,
        userId,
        routineId: null,
        title: w.title || null,
        startedAt: w.startedAt,
        endedAt: w.endedAt,
        notes: w.notes,
        visibility: 'private',
        exercises: w.exercises.map((e, position) => ({
          id: importedExerciseId(w.id, position),
          exerciseId: e.exerciseId,
          position,
          notes: e.notes,
          sets: e.sets.map((s, i) => ({
            id: importedSetId(w.id, position, i),
            position: i,
            setKind: s.kind,
            weightKg: s.weightKg,
            reps: s.reps,
            durationS: s.durationS,
            distanceM: s.distanceM,
            completedAt: w.endedAt,
          })),
        })),
      });
    }
    return ok(plan);
  }, HEVY_IMPORT_ERRORS.importFailed, { flow: 'hevyImport', operation: 'import' });
}
