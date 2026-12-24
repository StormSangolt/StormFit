/** Removes everything a user has stored on this phone, after their account is deleted (#28). */
import { eq, isNull } from 'drizzle-orm';

import type { AppDb } from '@/db';
import {
  appMeta,
  bodyMeasurements,
  exerciseRest,
  exercises,
  outbox,
  routineExercises,
  routines,
  sets,
  workoutExercises,
  workouts,
} from '@/db/schema';
import { attempt, ok, type Result } from '@/lib/result';

import { SYNC_ERRORS } from './errors';
import { removePendingPublishes } from './pendingPublishes';

/**
 * Deletes the user's rows, waiting changes and bookkeeping in one transaction, without queueing any
 * deletes: the server has already removed the account. Other users' data and the exercise library
 * stay. Idempotent. Never call this while the account still exists: unsynced workouts would be lost.
 */
export function clearLocalUser(db: AppDb, userId: string): Result {
  return attempt(
    () => {
      db.transaction((tx) => {
        const workoutIds = idsOf(tx.select({ id: workouts.id }).from(workouts).where(eq(workouts.userId, userId)).all());
        const workoutExerciseIds = idsOf(
          tx
            .select({ id: workoutExercises.id })
            .from(workoutExercises)
            .innerJoin(workouts, eq(workouts.id, workoutExercises.workoutId))
            .where(eq(workouts.userId, userId))
            .all(),
        );
        const ownIds = new Set([
          ...workoutIds,
          ...workoutExerciseIds,
          ...idsOf(
            tx
              .select({ id: sets.id })
              .from(sets)
              .innerJoin(workoutExercises, eq(workoutExercises.id, sets.workoutExerciseId))
              .innerJoin(workouts, eq(workouts.id, workoutExercises.workoutId))
              .where(eq(workouts.userId, userId))
              .all(),
          ),
          ...idsOf(tx.select({ id: routines.id }).from(routines).where(eq(routines.ownerId, userId)).all()),
          ...idsOf(
            tx
              .select({ id: routineExercises.id })
              .from(routineExercises)
              .innerJoin(routines, eq(routines.id, routineExercises.routineId))
              .where(eq(routines.ownerId, userId))
              .all(),
          ),
        ]);

        // Changes from before the queue knew its user count as theirs when the row is theirs.
        for (const row of tx.select({ id: outbox.id, entityId: outbox.entityId }).from(outbox).where(isNull(outbox.userId)).all()) {
          if (ownIds.has(row.entityId)) tx.delete(outbox).where(eq(outbox.id, row.id)).run();
        }
        tx.delete(outbox).where(eq(outbox.userId, userId)).run();

        // Bookkeeping about one user or one of their rows has a key that ends with `:<id>`.
        removePendingPublishes(tx, workoutIds);
        const metaIds = new Set([userId, ...workoutExerciseIds]);
        for (const { key } of tx.select({ key: appMeta.key }).from(appMeta).all()) {
          if (metaIds.has(key.slice(key.lastIndexOf(':') + 1))) tx.delete(appMeta).where(eq(appMeta.key, key)).run();
        }

        tx.delete(workouts).where(eq(workouts.userId, userId)).run(); // Cascades to exercises and sets.
        tx.delete(routines).where(eq(routines.ownerId, userId)).run(); // Cascades to routine exercises.
        tx.delete(bodyMeasurements).where(eq(bodyMeasurements.userId, userId)).run();
        tx.delete(exerciseRest).where(eq(exerciseRest.userId, userId)).run();
        deleteOwnExercises(tx, userId);
      });
      return ok();
    },
    SYNC_ERRORS.clearUserFailed,
    { flow: 'sync', operation: 'clearLocalUser' },
  );
}

type Tx = Parameters<Parameters<AppDb['transaction']>[0]>[0];

const idsOf = (rows: { id: string }[]) => rows.map((r) => r.id);

/**
 * The user's own exercises. One that another user on this phone has logged (possible in old data,
 * before #233) keeps its row, so their workout stays whole, but no longer names its owner.
 */
function deleteOwnExercises(tx: Tx, userId: string): void {
  const own = idsOf(tx.select({ id: exercises.id }).from(exercises).where(eq(exercises.ownerId, userId)).all());
  for (const id of own) {
    const used =
      tx.select({ id: workoutExercises.id }).from(workoutExercises).where(eq(workoutExercises.exerciseId, id)).get() ??
      tx.select({ id: routineExercises.id }).from(routineExercises).where(eq(routineExercises.exerciseId, id)).get() ??
      tx.select({ id: exerciseRest.exerciseId }).from(exerciseRest).where(eq(exerciseRest.exerciseId, id)).get();
    if (used) tx.update(exercises).set({ ownerId: null }).where(eq(exercises.id, id)).run();
    else tx.delete(exercises).where(eq(exercises.id, id)).run();
  }
}
