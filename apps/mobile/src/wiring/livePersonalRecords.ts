/** Personal records in the active workout (#30): stats' record rules handed to the workout screen. */
import type { AppDb } from '@/db';
import { attempt, ok } from '@/lib/result';
import {
  type ExercisePrBaseline,
  detectWorkoutPersonalRecords,
  loadExercisePrBaselines,
  personalRecordSetIds,
  STATS_ERRORS,
} from '@/modules/stats';
import type { PrNoticeData, SetValues, WorkoutView } from '@/modules/workout';

// Several records from one set: the notice names the first of these.
const NOTICE_ORDER = ['top_weight', 'most_reps_at_weight', 'most_reps_without_weight', 'best_e1rm'] as const;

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
 * Pure: the live notice when saving `values` for `setId` makes it a new personal record, otherwise null.
 * `completed` is what the save did to the tick (true ticks, false unticks, undefined keeps it).
 * Ticking a set, or editing a set that is already ticked (tick first with last time's values, then
 * correct the reps), both count: the notice shows whenever the set's PR mark appears (#137).
 * A set that already was a record gets no second notice. `workout` is the workout before the save.
 */
export function prNoticeForSetChange(
  workout: WorkoutView,
  baselines: ReadonlyMap<string, ExercisePrBaseline>,
  setId: string,
  values: Partial<SetValues>,
  completed: boolean | undefined,
  at: Date,
): PrNoticeData | null {
  if (completed === false) return null;
  const exercise = workout.exercises.find((e) => e.sets.some((s) => s.id === setId));
  const set = exercise?.sets.find((s) => s.id === setId);
  if (!exercise || !set) return null;
  const completedAt = completed === true ? at : set.completedAt;
  if (completedAt === null) return null;
  if (set.completedAt !== null && personalRecordSetIds(workout, baselines).has(setId)) return null;
  const next = { ...set, ...values, completedAt };
  const saved: WorkoutView = {
    ...workout,
    exercises: workout.exercises.map((e) =>
      e === exercise ? { ...e, sets: e.sets.map((s) => (s.id === setId ? next : s)) } : e,
    ),
  };
  if (!personalRecordSetIds(saved, baselines).has(setId)) return null;
  const records = detectWorkoutPersonalRecords(saved, baselines).filter((r) => r.setId === setId);
  const kind = NOTICE_ORDER.find((k) => records.some((r) => r.kind === k));
  const e1rmKg = kind === 'best_e1rm' ? records.find((r) => r.kind === kind)?.value : undefined;
  return { setId, exerciseName: exercise.name, weightKg: next.weightKg, reps: next.reps, kind, e1rmKg };
}
