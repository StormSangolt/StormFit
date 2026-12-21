/** One exercise's past sessions read from local SQLite (only workouts with the exercise, not the whole history). */
import { and, desc, eq, isNotNull } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { workoutExercises, workouts } from '@/db/schema';
import { getWorkoutViews } from '@/modules/workout';

import { exerciseHistory, type ExerciseHistoryRow } from './exerciseHistory';
import { loadExercisePrBaselines } from './records';

/** Newest sessions shown on the exercise page: keeps the synchronous re-read and the list small for long histories. */
const EXERCISE_HISTORY_LIMIT = 50;

/** The user's newest finished workouts with `exerciseId` (at most `limit`) as history rows, newest first. Works offline. */
export function loadExerciseHistory(
  db: AppDb,
  userId: string,
  exerciseId: string,
  limit = EXERCISE_HISTORY_LIMIT,
): ExerciseHistoryRow[] {
  const rows = db
    .selectDistinct({ id: workouts.id, startedAt: workouts.startedAt })
    .from(workouts)
    .innerJoin(workoutExercises, eq(workoutExercises.workoutId, workouts.id))
    .where(
      and(eq(workouts.userId, userId), isNotNull(workouts.endedAt), eq(workoutExercises.exerciseId, exerciseId)),
    )
    .orderBy(desc(workouts.startedAt))
    .limit(limit)
    .all();
  // PR marks must count the sessions before the shown window, or 110 kg is a «PR» when 120 kg was lifted earlier.
  const oldest = rows[rows.length - 1]?.startedAt;
  const prior = oldest ? loadExercisePrBaselines(db, userId, [exerciseId], { before: oldest }).get(exerciseId) : undefined;
  return exerciseHistory(
    getWorkoutViews(
      db,
      rows.map((row) => row.id),
    ),
    exerciseId,
    prior,
  );
}
