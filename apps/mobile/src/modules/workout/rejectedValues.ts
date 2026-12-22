/** Clears values the server refuses from finished workouts still waiting to sync, left by Hevy imports before #160 (#166). */
import { and, eq, gt, isNotNull, lt, or, sql } from 'drizzle-orm';

import { exercises, outbox, sets, workoutExercises, workouts } from '@/db/schema';
import { resetFailedOutbox, writeAndQueue } from '@/modules/sync';

import { hasRequiredValues, SET_FIELD_MAX } from './setFields';
import type { RepositoryDeps, SetValues } from './types';
import { toWorkoutSet, writeSet } from './writes';

/** `workouts.title` on the server: `length(title) <= 200`, counted in characters. */
export const WORKOUT_TITLE_MAX = 200;

const FIELDS = Object.keys(SET_FIELD_MAX) as (keyof SetValues)[];

export interface ClearedValues {
  sets: number;
  titles: number;
}

/**
 * Makes the user's queued rows acceptable to the server: a negative or too large number becomes
 * empty, and a title over 200 characters is cut. Nothing is deleted. A ticked set that loses a
 * required value is unticked, as in `updateSet`, so it does not count in the statistics.
 *
 * Reads only rows waiting in the outbox: the server never accepted these values, so a row with
 * them is always still there. That also makes it cheap at every start. The changed rows replace their
 * queued versions, and rows refused because of them (a workout's exercises and sets) are due again.
 * The active workout is left alone. Idempotent.
 */
export function clearRejectedValues(deps: RepositoryDeps, userId: string): ClearedValues {
  return deps.db.transaction((tx) => {
    const badSets = tx
      .selectDistinct({ set: sets, type: exercises.type })
      .from(outbox)
      .innerJoin(sets, eq(sets.id, outbox.entityId))
      .innerJoin(workoutExercises, eq(workoutExercises.id, sets.workoutExerciseId))
      .innerJoin(exercises, eq(exercises.id, workoutExercises.exerciseId))
      .innerJoin(workouts, eq(workouts.id, workoutExercises.workoutId))
      .where(
        and(
          eq(outbox.entity, 'workouts.sets'),
          eq(workouts.userId, userId),
          isNotNull(workouts.endedAt),
          or(...FIELDS.flatMap((field) => [lt(sets[field], 0), gt(sets[field], SET_FIELD_MAX[field])])),
        ),
      )
      .all();
    for (const { set, type } of badSets) {
      const next = toWorkoutSet(set);
      for (const field of FIELDS) {
        const value = next[field];
        if (value !== null && (value < 0 || value > SET_FIELD_MAX[field])) next[field] = null;
      }
      if (hasRequiredValues(type, set) && !hasRequiredValues(type, next)) next.completedAt = null;
      writeSet(tx, deps, set.workoutExerciseId, next);
    }

    const longTitles = tx
      .selectDistinct({ workout: workouts })
      .from(outbox)
      .innerJoin(workouts, eq(workouts.id, outbox.entityId))
      .where(
        and(
          eq(outbox.entity, 'workouts.workouts'),
          eq(workouts.userId, userId),
          isNotNull(workouts.endedAt),
          gt(sql`length(${workouts.title})`, WORKOUT_TITLE_MAX),
        ),
      )
      .all();
    for (const { workout } of longTitles) {
      const title = Array.from(workout.title!).slice(0, WORKOUT_TITLE_MAX).join('');
      writeAndQueue(tx, deps, 'workouts.workouts', { ...workout, title, updatedAt: deps.now() });
    }

    if (badSets.length + longTitles.length > 0) resetFailedOutbox(tx, userId);
    return { sets: badSets.length, titles: longTitles.length };
  });
}
