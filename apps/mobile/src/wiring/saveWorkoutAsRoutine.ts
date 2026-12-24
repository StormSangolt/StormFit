import { expoKvStore, type KeyValueStore } from '@/lib/preferences';
import { attempt, ok, type Result } from '@/lib/result';
import { getRoutine, ROUTINE_ERRORS, routineDraftFromWorkout, saveRoutine, type RepositoryDeps } from '@/modules/routines';
import type { WorkoutView } from '@/modules/workout';

/**
 * Saves a workout as a new routine directly from the finish summary (#292),
 * reusing the #95 draft and SQLite+outbox storage path. Works offline.
 */
export function saveWorkoutAsRoutine(
  deps: RepositoryDeps,
  userId: string,
  workout: WorkoutView,
  name: string,
): Result<string> {
  const draft = { ...routineDraftFromWorkout(workout), name };
  return attempt(() => saveRoutine(deps, userId, draft), ROUTINE_ERRORS.saveFailed, {
    flow: 'routine',
    operation: 'saveFromWorkout',
  });
}

export interface WorkoutRoutineSaver {
  /** Saves once per workout; a second call for the same workout returns the first routine without writing. */
  save(deps: RepositoryDeps, userId: string, workout: WorkoutView, name: string): Result<string>;
  /** The name the workout was saved under, or null if it was not saved yet or that routine was deleted. */
  savedName(deps: RepositoryDeps, userId: string, workoutId: string): string | null;
  /** Drops what is remembered about these workouts, when the account is deleted (#28). */
  forget(workoutIds: readonly string[]): void;
}

interface SavedRoutine {
  routineId: string;
  name: string;
}

const keyFor = (workoutId: string) => `routineFromWorkout.${workoutId}`;

function readSaved(kv: KeyValueStore, workoutId: string): SavedRoutine | null {
  const raw = kv.getItemSync(keyFor(workoutId));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SavedRoutine>;
    return typeof parsed.routineId === 'string' && typeof parsed.name === 'string'
      ? { routineId: parsed.routineId, name: parsed.name }
      : null;
  } catch {
    return null;
  }
}

/**
 * Remembers which workouts were already saved as a routine, so closing and
 * reopening the finish summary, minimizing the workout or the OS killing the
 * app cannot save the same workout twice. Kept in the device key-value store.
 */
export function createWorkoutRoutineSaver(kv: KeyValueStore): WorkoutRoutineSaver {
  // A routine deleted since then no longer counts, so the workout can be saved again.
  const current = (deps: RepositoryDeps, userId: string, workoutId: string) => {
    const saved = readSaved(kv, workoutId);
    return saved && getRoutine(deps.db, userId, saved.routineId) ? saved : null;
  };
  return {
    save(deps, userId, workout, name) {
      const earlier = current(deps, userId, workout.id);
      if (earlier) return ok(earlier.routineId);
      const result = saveWorkoutAsRoutine(deps, userId, workout, name);
      if (result.ok) kv.setItemSync(keyFor(workout.id), JSON.stringify({ routineId: result.value, name }));
      return result;
    },
    savedName: (deps, userId, workoutId) => current(deps, userId, workoutId)?.name ?? null,
    forget: (workoutIds) => {
      for (const id of workoutIds) if (kv.getItemSync(keyFor(id))) kv.setItemSync(keyFor(id), '');
    },
  };
}

export const workoutRoutineSaver = createWorkoutRoutineSaver(expoKvStore);
