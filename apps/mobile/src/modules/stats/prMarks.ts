/** Pure: which sets in the active workout are personal records, using the rules in records.ts. */
import type { ExerciseType } from '@/db/schema';
import { isAssisted } from '@/lib/setRules';
import type { WorkoutView } from '@/modules/workout';

import { detectWorkoutPersonalRecords, type ExercisePrBaseline } from './records';

/** Assisted exercises record the helping weight (more is weaker), so they never get a PR. */
export function canHavePersonalRecord(exerciseType: ExerciseType): boolean {
  return !isAssisted(exerciseType);
}

/**
 * Pure: ids of the ticked sets (warmups included, #145) in `workout` that beat the exercise's baseline from earlier
 * finished workouts (heaviest weight, most reps at a weight, most reps without weight on a
 * bodyweight exercise or best estimated 1RM). The
 * first session of an exercise and assisted exercises give none.
 */
export function personalRecordSetIds(
  workout: WorkoutView,
  baselines: ReadonlyMap<string, ExercisePrBaseline>,
): Set<string> {
  const excluded = new Set(
    workout.exercises.filter((e) => !canHavePersonalRecord(e.type)).map((e) => e.exerciseId),
  );
  const ids = new Set<string>();
  for (const record of detectWorkoutPersonalRecords(workout, baselines)) {
    if (record.setId !== null && !excluded.has(record.exerciseId)) ids.add(record.setId);
  }
  return ids;
}
