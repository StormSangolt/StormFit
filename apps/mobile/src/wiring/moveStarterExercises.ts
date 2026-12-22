/** Moves what the user logged on starter exercises to the Hevy exercises that replaced them (#142). */
import { useMemo } from 'react';
import { and, eq, gt, inArray, isNotNull } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exerciseRest, routineExercises, routines, sets, workoutExercises, workouts } from '@/db/schema';
import { attempt, ok } from '@/lib/result';
import { EXERCISES_ERRORS, starterReplacements } from '@/modules/exercises';

export interface MovedStarterExercises {
  workoutExercises: number;
  routineExercises: number;
  restTimes: number;
}

/**
 * Points the user's workouts, routines and rest times at the Hevy exercise instead of the starter
 * exercise with the same meaning. Sets and notes hang on the workout exercise, so they follow without
 * being touched. A pull-up logged with extra weight in any set goes to the weighted exercise. An
 * active workout waits until it is finished, so its fields do not change while logging. The starter
 * exercise itself stays (hidden in the picker), so pull can store rows that still name it.
 *
 * Changes only this phone: nothing is queued and `updatedAt` stays. Queued rows are whole rows, so a
 * phone that is behind would overwrite newer edits and bring deleted workouts back. The server keeps
 * the starter exercise until the row is edited, and every phone moves what it pulls. Idempotent.
 */
export function moveStarterExercises(
  db: AppDb,
  userId: string,
): MovedStarterExercises {
  const moved: MovedStarterExercises = { workoutExercises: 0, routineExercises: 0, restTimes: 0 };
  const replacements = starterReplacements(db);
  if (replacements.size === 0) return moved;
  const starterIds = [...replacements.keys()];

  return db.transaction((tx) => {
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
      tx.update(workoutExercises).set({ exerciseId }).where(eq(workoutExercises.id, row.id)).run();
      moved.workoutExercises++;
    }

    // Weight can arrive in a later pull than the exercise, so a plain row with weight is moved on.
    for (const { id, weightedId } of replacements.values()) {
      if (weightedId === null) continue;
      const late = tx
        .selectDistinct({ id: workoutExercises.id })
        .from(workoutExercises)
        .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
        .innerJoin(sets, eq(sets.workoutExerciseId, workoutExercises.id))
        .where(
          and(
            eq(workouts.userId, userId),
            isNotNull(workouts.endedAt),
            eq(workoutExercises.exerciseId, id),
            gt(sets.weightKg, 0),
          ),
        )
        .all();
      for (const row of late) {
        tx.update(workoutExercises).set({ exerciseId: weightedId }).where(eq(workoutExercises.id, row.id)).run();
        moved.workoutExercises++;
      }
    }

    const planned = tx
      .select({ row: routineExercises })
      .from(routineExercises)
      .innerJoin(routines, eq(routineExercises.routineId, routines.id))
      .where(and(eq(routines.ownerId, userId), inArray(routineExercises.exerciseId, starterIds)))
      .all();
    for (const { row } of planned) {
      const { id } = replacements.get(row.exerciseId)!;
      tx.update(routineExercises).set({ exerciseId: id }).where(eq(routineExercises.id, row.id)).run();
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
export function tryMoveStarterExercises(db: AppDb, userId: string): void {
  attempt(() => ok(moveStarterExercises(db, userId)), EXERCISES_ERRORS.moveStarterFailed, {
    flow: 'exercises',
    operation: 'moveStarter',
  });
}

/**
 * Moves once per signed-in user at start, during render; rows pulled later are moved after each pull
 * (`useOutboxSync`'s `afterPull`). Call it before `useAdoptLocalUser`: offline data moves too, so
 * adoption still recognizes the same workout under both users.
 */
export function useMoveStarterExercises(db: AppDb, userId: string | undefined, offlineUserId: string): void {
  useMemo(() => {
    if (!userId) return;
    for (const id of new Set([userId, offlineUserId])) tryMoveStarterExercises(db, id);
  }, [db, userId, offlineUserId]);
}
