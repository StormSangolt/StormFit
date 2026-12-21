/** One exercise's past sessions read from local SQLite (only workouts with the exercise, not the whole history). */
import { and, eq, isNotNull } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { workoutExercises, workouts } from '@/db/schema';
import { getWorkoutViews } from '@/modules/workout';

import { exerciseHistory, type ExerciseHistoryRow } from './exerciseHistory';

/** The user's finished workouts with `exerciseId` as history rows, newest first. Works offline. */
export function loadExerciseHistory(db: AppDb, userId: string, exerciseId: string): ExerciseHistoryRow[] {
  const ids = db
    .selectDistinct({ id: workouts.id })
    .from(workouts)
    .innerJoin(workoutExercises, eq(workoutExercises.workoutId, workouts.id))
    .where(
      and(eq(workouts.userId, userId), isNotNull(workouts.endedAt), eq(workoutExercises.exerciseId, exerciseId)),
    )
    .all()
    .map((row) => row.id);
  return exerciseHistory(getWorkoutViews(db, ids), exerciseId);
}
