/** Pure: one exercise's past sessions as list rows with their sets. */
import type { WorkoutView } from '@/modules/workout';

export interface ExerciseHistorySet {
  weightKg: number | null;
  reps: number | null;
}

export interface ExerciseHistoryRow {
  workoutId: string;
  /** When the workout started. */
  date: Date;
  /** Working sets (completed, non-warmup) of the exercise, in set order. */
  sets: ExerciseHistorySet[];
}

/**
 * Pure: previous workouts that contain `exerciseId`, newest first. Each row has the workout's
 * date and its completed, non-warmup sets (warmups and unticked sets are dropped). Workouts
 * without any working set for the exercise are left out.
 */
export function exerciseHistory(
  workouts: readonly WorkoutView[],
  exerciseId: string,
): ExerciseHistoryRow[] {
  const rows: ExerciseHistoryRow[] = [];

  for (const workout of workouts) {
    if (workout.endedAt === null) continue;
    const sets = workout.exercises
      .filter((exercise) => exercise.exerciseId === exerciseId)
      .flatMap((exercise) => exercise.sets)
      .filter((set) => set.completedAt !== null && set.setKind !== 'warmup')
      .map((set) => ({ weightKg: set.weightKg, reps: set.reps }));

    if (sets.length > 0) {
      rows.push({ workoutId: workout.id, date: workout.startedAt, sets });
    }
  }

  return rows.sort((a, b) => b.date.getTime() - a.date.getTime());
}
