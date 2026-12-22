/** Moves what the user logged on starter exercises to the Hevy exercises that replaced them (#142). */
import { useMemo } from 'react';
import { and, eq, gt, inArray, isNotNull } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exerciseRest, routineExercises, routines, sets, workoutExercises, workouts } from '@/db/schema';
import { attempt, ok } from '@/lib/result';
import { EXERCISES_ERRORS, starterReplacements } from '@/modules/exercises';
import { type QueueDeps, writeAndQueue } from '@/modules/sync';

export interface MovedStarterExercises {
  workoutExercises: number;
  routineExercises: number;
  restTimes: number;
}

/**
 * Points the user's workouts, routines and rest times at the Hevy exercise instead of the starter
 * exercise with the same meaning, and queues the changed rows for sync. Sets and notes hang on the
 * workout exercise, so they follow without being touched. A pull-up logged with extra weight in any
 * set goes to the weighted exercise. An active workout waits until it is finished, so its fields do
 * not change while logging. The starter exercise itself stays (hidden in the picker), so pull can
 * store a row another phone still has on it. Idempotent.
 *
 * For an account, call it only right after a successful pull: the queued rows are whole rows, so
 * moving stale ones would overwrite another phone's newer edits and bring deleted workouts back.
 */
export function moveStarterExercises(
  db: AppDb,
  deps: QueueDeps,
  userId: string,
): MovedStarterExercises {
  const moved: MovedStarterExercises = { workoutExercises: 0, routineExercises: 0, restTimes: 0 };
  const replacements = starterReplacements(db);
  if (replacements.size === 0) return moved;
  const starterIds = [...replacements.keys()];

  return db.transaction((tx) => {
    const now = deps.now();

    const logged = tx
      .select({ row: workoutExercises })
      .from(workoutExercises)
      .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
      .where(
        and(
          eq(workouts.userId, userId),
          isNotNull(workouts.endedAt),
          inArray(workoutExercises.exerciseId, starterIds),
        ),
      )
      .all();
    for (const { row } of logged) {
      const { id, weightedId } = replacements.get(row.exerciseId)!;
      const hasWeight =
        weightedId !== null &&
        tx
          .select({ id: sets.id })
          .from(sets)
          .where(and(eq(sets.workoutExerciseId, row.id), gt(sets.weightKg, 0)))
          .limit(1)
          .get() !== undefined;
      const exerciseId = hasWeight ? weightedId : id;
      writeAndQueue(tx, deps, 'workouts.workout_exercises', { ...row, exerciseId, updatedAt: now });
      moved.workoutExercises++;
    }

    const planned = tx
      .select({ row: routineExercises })
      .from(routineExercises)
      .innerJoin(routines, eq(routineExercises.routineId, routines.id))
      .where(and(eq(routines.ownerId, userId), inArray(routineExercises.exerciseId, starterIds)))
      .all();
    for (const { row } of planned) {
      const { id } = replacements.get(row.exerciseId)!;
      writeAndQueue(tx, deps, 'workouts.routine_exercises', { ...row, exerciseId: id, updatedAt: now });
      moved.routineExercises++;
    }

    // Rest times are local only. One already chosen for the Hevy exercise wins. An active workout keeps its own.
    const active = tx
      .select({ exerciseId: workoutExercises.exerciseId })
      .from(workoutExercises)
      .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
      .where(and(eq(workouts.userId, userId), inArray(workoutExercises.exerciseId, starterIds)))
      .all()
      .map((r) => r.exerciseId);
    const movable = starterIds.filter((id) => !active.includes(id));
    const own = and(eq(exerciseRest.userId, userId), inArray(exerciseRest.exerciseId, movable));
    for (const rest of tx.select().from(exerciseRest).where(own).all()) {
      const { id, weightedId } = replacements.get(rest.exerciseId)!;
      for (const exerciseId of weightedId === null ? [id] : [id, weightedId]) {
        tx.insert(exerciseRest).values({ ...rest, exerciseId }).onConflictDoNothing().run();
      }
      moved.restTimes++;
    }
    tx.delete(exerciseRest).where(own).run();

    return moved;
  });
}

/** `moveStarterExercises` as a coded result: a failure changes nothing, is logged, and is tried again next time. */
export function tryMoveStarterExercises(db: AppDb, deps: QueueDeps, userId: string): void {
  attempt(() => ok(moveStarterExercises(db, deps, userId)), EXERCISES_ERRORS.moveStarterFailed, {
    flow: 'exercises',
    operation: 'moveStarter',
  });
}

/**
 * Offline builds never pull and have no other phone, so they move once at start, during render.
 * Signed-in accounts move after each pull instead (`useOutboxSync`'s `afterPull`).
 */
export function useMoveStarterExercisesOffline(db: AppDb, deps: QueueDeps, userId: string | undefined, enabled: boolean): void {
  useMemo(() => {
    if (enabled && userId) tryMoveStarterExercises(db, deps, userId);
  }, [db, deps, userId, enabled]);
}
