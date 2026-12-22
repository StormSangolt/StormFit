/**
 * Shared row writers and outbox helpers for the workout module. Every write
 * goes to its table and the sync queue in the same transaction.
 */
import { and, eq, inArray, isNull } from 'drizzle-orm';

import { outbox, sets, workoutExercises, workouts } from '@/db/schema';
import { queueDelete, removePendingPublishes, writeAndQueue } from '@/modules/sync';

import type { RepositoryDeps, Tx, Workout, WorkoutExercise, WorkoutSet } from './types';

/*
 * Row writers. Each one upserts locally and queues an outbox `upsert` through
 * the shared entity mapping in sync, so payloads can be sent as-is. Callers
 * wrap them in a transaction so data and outbox always land together.
 */

export function writeWorkout(tx: Tx, deps: RepositoryDeps, w: Omit<Workout, 'exercises'>) {
  const updatedAt = deps.now();
  const row = { ...w, title: w.title ?? null, updatedAt };
  writeAndQueue(tx, deps, 'workouts.workouts', row);
}

export function writeWorkoutExercise(tx: Tx, deps: RepositoryDeps, workoutId: string, e: Omit<WorkoutExercise, 'sets'>) {
  const row = {
    id: e.id,
    workoutId,
    exerciseId: e.exerciseId,
    position: e.position,
    notes: e.notes,
    targetSets: null,
    targetRepsMin: null,
    targetRepsMax: null,
    updatedAt: deps.now(),
  };
  writeAndQueue(tx, deps, 'workouts.workout_exercises', row);
}

export function writeSet(tx: Tx, deps: RepositoryDeps, workoutExerciseId: string, s: WorkoutSet) {
  const row = { ...s, workoutExerciseId, updatedAt: deps.now() };
  writeAndQueue(tx, deps, 'workouts.sets', row);
}

export const emptySet = (id: string, position: number): WorkoutSet => ({
  id,
  position,
  setKind: 'normal',
  weightKg: null,
  reps: null,
  durationS: null,
  distanceM: null,
  completedAt: null,
});

export function readSetRow(tx: Tx, setId: string) {
  return tx.select().from(sets).where(eq(sets.id, setId)).get();
}

export const toWorkoutSet = (row: typeof sets.$inferSelect): WorkoutSet => ({
  id: row.id,
  position: row.position,
  setKind: row.setKind,
  weightKg: row.weightKg,
  reps: row.reps,
  durationS: row.durationS,
  distanceM: row.distanceM,
  completedAt: row.completedAt,
});

export function readOwnActiveWorkout(tx: Tx, userId: string, workoutId: string) {
  return tx
    .select()
    .from(workouts)
    .where(and(eq(workouts.id, workoutId), eq(workouts.userId, userId), isNull(workouts.endedAt)))
    .get();
}

/**
 * Deletes a workout with everything in it. Pending outbox rows for it are
 * dropped, and one delete is queued in case parts were already synced (the
 * server cascades to its exercises and sets).
 */
export function removeWorkout(tx: Tx, deps: RepositoryDeps, userId: string, workoutId: string) {
  const itemIds = tx
    .select({ id: workoutExercises.id })
    .from(workoutExercises)
    .where(eq(workoutExercises.workoutId, workoutId))
    .all()
    .map((r) => r.id);
  const setIds = itemIds.length
    ? tx
        .select({ id: sets.id })
        .from(sets)
        .where(inArray(sets.workoutExerciseId, itemIds))
        .all()
        .map((r) => r.id)
    : [];

  tx.delete(outbox)
    .where(inArray(outbox.entityId, [workoutId, ...itemIds, ...setIds]))
    .run();
  removePendingPublishes(tx, [workoutId]);
  tx.delete(workouts).where(eq(workouts.id, workoutId)).run(); // sets and exercises cascade
  queueDelete(tx, deps, userId, 'workouts.workouts', workoutId);
}
