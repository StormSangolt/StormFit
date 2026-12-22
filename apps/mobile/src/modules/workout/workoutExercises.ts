/** Exercises in the active workout: add, move, replace and remove. */
import { and, asc, eq, isNotNull, isNull, max } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { type ExerciseType, exercises, sets, workoutExercises, workouts } from '@/db/schema';
import { fail, ok, type Result } from '@/lib/result';

import { WORKOUT_ERRORS } from './errors';
import { getLatestExerciseNotes } from './reads';
import { moveItem } from './reorder';
import { setFieldsFor } from './setFields';
import { rememberWeightSource } from './weightSuggestion';
import type { RepositoryDeps } from './types';
import { queueDelete } from '@/modules/sync';

import { emptySet, readOwnActiveWorkout, writeSet, writeWorkoutExercise } from './writes';

/**
 * Appends exercises to the user's active workout, in the given order, each with
 * one empty set and the note it had last time. Exercises already in the workout are skipped (#146).
 * Does nothing and fails with `notActive` if the workout is not
 * this user's, or already finished (checked in the same transaction as the write).
 */
export function addExercisesToWorkout(
  deps: RepositoryDeps,
  userId: string,
  workoutId: string,
  exerciseIds: readonly string[],
): Result {
  if (exerciseIds.length === 0) return ok();
  return deps.db.transaction((tx): Result => {
    const target = tx
      .select({ id: workouts.id })
      .from(workouts)
      .where(and(eq(workouts.id, workoutId), eq(workouts.userId, userId), isNull(workouts.endedAt)))
      .get();
    if (!target) return fail(WORKOUT_ERRORS.notActive);

    const present = new Set(
      tx
        .select({ exerciseId: workoutExercises.exerciseId })
        .from(workoutExercises)
        .where(eq(workoutExercises.workoutId, workoutId))
        .all()
        .map((e) => e.exerciseId),
    );
    const added = [...new Set(exerciseIds)].filter((id) => !present.has(id));
    if (added.length === 0) return ok();

    const last = tx
      .select({ position: max(workoutExercises.position) })
      .from(workoutExercises)
      .where(eq(workoutExercises.workoutId, workoutId))
      .get()?.position;
    let position = last === null || last === undefined ? 0 : last + 1;

    // Each exercise starts with the note it had last time (#33).
    const lastNotes = getLatestExerciseNotes(tx, userId, added);
    for (const exerciseId of added) {
      const id = deps.newId();
      writeWorkoutExercise(tx, deps, workoutId, { id, exerciseId, position: position++, notes: lastNotes.get(exerciseId) ?? null });
      writeSet(tx, deps, id, emptySet(deps.newId(), 0));
    }
    return ok();
  });
}

/**
 * Moves an exercise to `toIndex` in the user's workout and renumbers the
 * others; changed rows go to the outbox. Dropping it on its own place is a
 * no-op success. Fails if the index is out of range.
 */
export function moveExercise(
  deps: RepositoryDeps,
  userId: string,
  workoutExerciseId: string,
  toIndex: number,
): Result {
  return deps.db.transaction((tx): Result => {
    const item = tx.select().from(workoutExercises).where(eq(workoutExercises.id, workoutExerciseId)).get();
    if (!item) return fail(WORKOUT_ERRORS.exerciseNotFound);
    const owner = tx
      .select({ id: workouts.id })
      .from(workouts)
      .where(and(eq(workouts.id, item.workoutId), eq(workouts.userId, userId), isNull(workouts.endedAt)))
      .get();
    if (!owner) return fail(WORKOUT_ERRORS.exerciseNotFound); // not the user's, or already finished (editing comes in #23)

    const items = tx
      .select()
      .from(workoutExercises)
      .where(eq(workoutExercises.workoutId, item.workoutId))
      .orderBy(asc(workoutExercises.position))
      .all();
    const from = items.findIndex((i) => i.id === workoutExerciseId);
    if (toIndex < 0 || toIndex >= items.length) return fail(WORKOUT_ERRORS.cannotMove);
    if (toIndex === from) return ok();

    moveItem(items, from, toIndex).forEach((i, position) => {
      if (i.position !== position) {
        writeWorkoutExercise(tx, deps, i.workoutId, { id: i.id, exerciseId: i.exerciseId, position, notes: i.notes });
      }
    });
    return ok();
  });
}

/**
 * Removes an exercise and all its sets from the user's active workout (#161)
 * and renumbers the exercises after it. Returns the ids of the removed sets,
 * so a rest started by one of them can be stopped.
 */
export function removeExercise(deps: RepositoryDeps, userId: string, workoutExerciseId: string): Result<string[]> {
  return deps.db.transaction((tx): Result<string[]> => {
    const item = tx.select().from(workoutExercises).where(eq(workoutExercises.id, workoutExerciseId)).get();
    if (!item || !readOwnActiveWorkout(tx, userId, item.workoutId)) return fail(WORKOUT_ERRORS.exerciseNotFound);

    const setIds = tx
      .select({ id: sets.id })
      .from(sets)
      .where(eq(sets.workoutExerciseId, item.id))
      .all()
      .map((s) => s.id);
    tx.delete(sets).where(eq(sets.workoutExerciseId, item.id)).run();
    for (const id of setIds) queueDelete(tx, deps, userId, 'workouts.sets', id);
    tx.delete(workoutExercises).where(eq(workoutExercises.id, item.id)).run();
    queueDelete(tx, deps, userId, 'workouts.workout_exercises', item.id);

    tx.select()
      .from(workoutExercises)
      .where(eq(workoutExercises.workoutId, item.workoutId))
      .orderBy(asc(workoutExercises.position))
      .all()
      .forEach((i, position) => {
        if (i.position !== position) {
          writeWorkoutExercise(tx, deps, i.workoutId, { id: i.id, exerciseId: i.exerciseId, position, notes: i.notes });
        }
      });
    return ok(setIds);
  });
}

/**
 * Updates the note on one exercise in the user's active workout (#33).
 * Trims whitespace and stores empty strings as null.
 */
export function updateExerciseNotes(
  deps: RepositoryDeps,
  userId: string,
  workoutExerciseId: string,
  notes: string | null,
): Result {
  return deps.db.transaction((tx): Result => {
    const item = tx.select().from(workoutExercises).where(eq(workoutExercises.id, workoutExerciseId)).get();
    if (!item) return fail(WORKOUT_ERRORS.exerciseNotFound);
    const owner = tx
      .select({ id: workouts.id })
      .from(workouts)
      .where(and(eq(workouts.id, item.workoutId), eq(workouts.userId, userId), isNull(workouts.endedAt)))
      .get();
    if (!owner) return fail(WORKOUT_ERRORS.exerciseNotFound);

    const trimmed = (notes ?? '').trim();
    const nextNotes = trimmed === '' ? null : trimmed;
    if (nextNotes === item.notes) return ok();
    writeWorkoutExercise(tx, deps, item.workoutId, {
      id: item.id,
      exerciseId: item.exerciseId,
      position: item.position,
      notes: nextNotes,
    });
    return ok();
  });
}

/** Fields a replacement logs differently from the old exercise? Then its sets are removed (#28). */
const dropsSets = (oldType: ExerciseType | undefined, newType: ExerciseType) =>
  oldType !== undefined && setFieldsFor(oldType).join() !== setFieldsFor(newType).join();

/**
 * How many ticked sets replacing this exercise would delete (0 when the sets
 * are kept, or nothing is ticked). Used to ask before replacing (#28).
 */
export function countSetsLostByReplace(db: AppDb, workoutExerciseId: string, newExerciseId: string): number {
  const item = db.select().from(workoutExercises).where(eq(workoutExercises.id, workoutExerciseId)).get();
  if (!item || item.exerciseId === newExerciseId) return 0;
  const oldType = db.select({ type: exercises.type }).from(exercises).where(eq(exercises.id, item.exerciseId)).get();
  const next = db.select({ type: exercises.type }).from(exercises).where(eq(exercises.id, newExerciseId)).get();
  if (!next || !dropsSets(oldType?.type, next.type)) return 0;
  return db
    .select({ id: sets.id })
    .from(sets)
    .where(and(eq(sets.workoutExerciseId, workoutExerciseId), isNotNull(sets.completedAt)))
    .all().length;
}

/**
 * Replaces an exercise in the user's active workout with another, on the same
 * place and with the same note (#28). Sets stay (values, ticks and all) when the
 * new exercise logs the same fields; otherwise they are removed and it starts
 * with one empty set. Fails if the new exercise is already in the workout (#146). Everything lands in one transaction with its outbox rows.
 */
export function replaceExercise(
  deps: RepositoryDeps,
  userId: string,
  workoutExerciseId: string,
  newExerciseId: string,
): Result {
  return deps.db.transaction((tx): Result => {
    const item = tx.select().from(workoutExercises).where(eq(workoutExercises.id, workoutExerciseId)).get();
    if (!item) return fail(WORKOUT_ERRORS.exerciseNotFound);
    const owner = tx
      .select({ id: workouts.id })
      .from(workouts)
      .where(and(eq(workouts.id, item.workoutId), eq(workouts.userId, userId), isNull(workouts.endedAt)))
      .get();
    if (!owner) return fail(WORKOUT_ERRORS.exerciseNotFound);
    if (item.exerciseId === newExerciseId) return ok();
    const alreadyThere = tx
      .select({ id: workoutExercises.id })
      .from(workoutExercises)
      .where(and(eq(workoutExercises.workoutId, item.workoutId), eq(workoutExercises.exerciseId, newExerciseId)))
      .get();
    if (alreadyThere) return fail(WORKOUT_ERRORS.exerciseInWorkout);

    const oldType = tx.select({ type: exercises.type }).from(exercises).where(eq(exercises.id, item.exerciseId)).get();
    const next = tx.select({ type: exercises.type }).from(exercises).where(eq(exercises.id, newExerciseId)).get();
    if (!next) return fail(WORKOUT_ERRORS.exerciseNotFound);

    if (dropsSets(oldType?.type, next.type)) {
      const old = tx.select({ id: sets.id }).from(sets).where(eq(sets.workoutExerciseId, item.id)).all();
      tx.delete(sets).where(eq(sets.workoutExerciseId, item.id)).run();
      for (const s of old) queueDelete(tx, deps, userId, 'workouts.sets', s.id);
      writeSet(tx, deps, item.id, emptySet(deps.newId(), 0));
    }
    rememberWeightSource(tx, userId, item.id, item.exerciseId);
    writeWorkoutExercise(tx, deps, item.workoutId, {
      id: item.id,
      exerciseId: newExerciseId,
      position: item.position,
      notes: item.notes,
    });
    return ok();
  });
}
