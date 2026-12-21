/** Personal records in the active workout (#30): stats' record rules handed to the workout screen. */
import type { AppDb } from '@/db';
import { attempt, ok } from '@/lib/result';
import {
  type ExercisePrBaseline,
  loadExercisePrBaselines,
  personalRecordSetIds,
  STATS_ERRORS,
} from '@/modules/stats';
import type { PrNoticeData, SetValues, WorkoutView } from '@/modules/workout';

const NO_BASELINES: ReadonlyMap<string, ExercisePrBaseline> = new Map();

/**
 * Each exercise's records from the user's finished workouts, read from local SQLite (offline).
 * The active workout itself is left out. If the history cannot be read, no set is marked.
 */
export function loadLivePrBaselines(
  db: AppDb,
  userId: string,
  workoutId: string | null,
  exerciseIds: readonly string[],
): ReadonlyMap<string, ExercisePrBaseline> {
  if (!workoutId || !userId || exerciseIds.length === 0) return NO_BASELINES;
  const result = attempt(
    () => ok(loadExercisePrBaselines(db, userId, exerciseIds, { excludeWorkoutId: workoutId })),
    STATS_ERRORS.readFailed,
    { flow: 'stats', operation: 'prBaselines' },
  );
  return result.ok ? result.value : NO_BASELINES;
}

/**
 * Pure: the live notice when ticking `setId` with `values` (just saved) makes it a personal record,
 * otherwise null. `workout` is the workout as it was before the tick.
 */
export function prNoticeForTickedSet(
  workout: WorkoutView,
  baselines: ReadonlyMap<string, ExercisePrBaseline>,
  setId: string,
  values: Partial<SetValues>,
  completedAt: Date,
): PrNoticeData | null {
  const exercise = workout.exercises.find((e) => e.sets.some((s) => s.id === setId));
  const set = exercise?.sets.find((s) => s.id === setId);
  if (!exercise || !set) return null;
  const next = { ...set, ...values, completedAt };
  const ticked: WorkoutView = {
    ...workout,
    exercises: workout.exercises.map((e) =>
      e === exercise ? { ...e, sets: e.sets.map((s) => (s.id === setId ? next : s)) } : e,
    ),
  };
  if (!personalRecordSetIds(ticked, baselines).has(setId)) return null;
  return { setId, exerciseName: exercise.name, weightKg: next.weightKg, reps: next.reps };
}
