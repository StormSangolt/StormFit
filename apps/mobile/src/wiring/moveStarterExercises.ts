/** Moves what the user logged on starter exercises to the Hevy exercises that replaced them (#142). */
import { useMemo } from 'react';
import { and, eq, gt, inArray } from 'drizzle-orm';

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
 * Points the users' workouts, routines and rest times at the Hevy exercise instead of the starter
 * exercise with the same meaning, and queues the changed rows for sync. Sets and notes hang on the
 * workout exercise, so they follow without being touched. A pull-up logged with extra weight in any
 * set goes to the weighted exercise. The starter exercise itself stays (hidden in the picker), so a
 * row another phone still sends with it can be stored and is moved at the next start. Idempotent.
 */
export function moveStarterExercises(
  db: AppDb,
  deps: QueueDeps,
  userIds: readonly string[],
): MovedStarterExercises {
  const moved: MovedStarterExercises = { workoutExercises: 0, routineExercises: 0, restTimes: 0 };
  const replacements = starterReplacements(db);
  if (replacements.size === 0 || userIds.length === 0) return moved;
  const starterIds = [...replacements.keys()];

  return db.transaction((tx) => {
    const now = deps.now();

    const logged = tx
      .select({ row: workoutExercises })
      .from(workoutExercises)
      .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
      .where(and(inArray(workouts.userId, [...userIds]), inArray(workoutExercises.exerciseId, starterIds)))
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
      .where(and(inArray(routines.ownerId, [...userIds]), inArray(routineExercises.exerciseId, starterIds)))
      .all();
    for (const { row } of planned) {
      const { id } = replacements.get(row.exerciseId)!;
      writeAndQueue(tx, deps, 'workouts.routine_exercises', { ...row, exerciseId: id, updatedAt: now });
      moved.routineExercises++;
    }

    // Rest times are local only. One already chosen for the Hevy exercise wins.
    const own = and(inArray(exerciseRest.userId, [...userIds]), inArray(exerciseRest.exerciseId, starterIds));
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

/**
 * Runs `moveStarterExercises` once per signed-in user, during render, before offline data is adopted
 * and sync starts. If it fails nothing has changed: it is logged and tried again at the next start,
 * and the workouts still show the starter exercise.
 */
export function useMoveStarterExercises(
  db: AppDb,
  deps: QueueDeps,
  userId: string | undefined,
  offlineUserId: string,
): void {
  useMemo(() => {
    if (!userId) return;
    // Offline data moves too, so adoption still recognizes the same workout under both users.
    const userIds = [...new Set([userId, offlineUserId])];
    attempt(() => ok(moveStarterExercises(db, deps, userIds)), EXERCISES_ERRORS.moveStarterFailed, {
      flow: 'exercises',
      operation: 'moveStarter',
    });
  }, [db, deps, userId, offlineUserId]);
}
