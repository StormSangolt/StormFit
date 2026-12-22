/** Sets in the active workout: change, add, delete and undo a delete. */
import { and, asc, desc, eq, isNull } from 'drizzle-orm';

import { exercises, type SetKind, sets, workoutExercises, workouts } from '@/db/schema';
import { fail, ok, type Result } from '@/lib/result';

import { WORKOUT_ERRORS } from './errors';
import { hasRequiredValues } from './setFields';
import type { DeletedSet, RepositoryDeps, SetValues, Tx } from './types';
import { ownerOf, queueDelete } from '@/modules/sync';

import { emptySet, readSetRow, toWorkoutSet, writeSet } from './writes';

function readExerciseType(tx: Tx, workoutExerciseId: string) {
  const row = tx
    .select({ type: exercises.type })
    .from(workoutExercises)
    .innerJoin(exercises, eq(exercises.id, workoutExercises.exerciseId))
    .where(eq(workoutExercises.id, workoutExerciseId))
    .get();
  if (!row) throw new Error(`Workout exercise ${workoutExerciseId} not found`);
  return row.type;
}

/** Changes a set's values. With `completed`, also ticks (now) or unticks it. Fails if the set is gone. */
export function updateSet(
  deps: RepositoryDeps,
  setId: string,
  values: Partial<SetValues>,
  completed?: boolean,
): Result {
  return deps.db.transaction((tx): Result => {
    const row = readSetRow(tx, setId);
    if (!row) return fail(WORKOUT_ERRORS.setNotFound);
    const next = { ...toWorkoutSet(row), ...values };
    if (completed !== undefined) next.completedAt = completed ? deps.now() : null;
    // A ticked set whose required value was cleared is no longer complete.
    if (next.completedAt !== null && !hasRequiredValues(readExerciseType(tx, row.workoutExerciseId), next)) {
      next.completedAt = null;
    }
    writeSet(tx, deps, row.workoutExerciseId, next);
    return ok();
  });
}

/** Changes a set's kind (`normal` | `warmup` | `drop` | `failure`) (#150). */
export function updateSetKind(deps: RepositoryDeps, setId: string, setKind: SetKind): Result {
  return deps.db.transaction((tx): Result => {
    const row = readSetRow(tx, setId);
    if (!row) return fail(WORKOUT_ERRORS.setNotFound);
    if (row.setKind === setKind) return ok();
    writeSet(tx, deps, row.workoutExerciseId, { ...toWorkoutSet(row), setKind });
    return ok();
  });
}

/** Adds a set after the last one, pre-filled with the last set's values (not ticked). */
export function addSet(deps: RepositoryDeps, workoutExerciseId: string): string {
  const id = deps.newId();
  deps.db.transaction((tx) => {
    const last = tx
      .select()
      .from(sets)
      .where(eq(sets.workoutExerciseId, workoutExerciseId))
      .orderBy(desc(sets.position))
      .get();
    const set = emptySet(id, last ? last.position + 1 : 0);
    if (last) {
      set.weightKg = last.weightKg;
      set.reps = last.reps;
      set.durationS = last.durationS;
      set.distanceM = last.distanceM;
    }
    writeSet(tx, deps, workoutExerciseId, set);
  });
  return id;
}

/**
 * Deletes a set and renumbers the ones after it. Returns the set as it was.
 * Fails if the set is already gone, or is its exercise's only set.
 */
export function deleteSet(deps: RepositoryDeps, setId: string): Result<DeletedSet> {
  return deps.db.transaction((tx): Result<DeletedSet> => {
    const row = readSetRow(tx, setId);
    if (!row) return fail(WORKOUT_ERRORS.setNotFound);
    const siblings = tx.select({ id: sets.id }).from(sets).where(eq(sets.workoutExerciseId, row.workoutExerciseId)).all();
    if (siblings.length <= 1) return fail(WORKOUT_ERRORS.lastSet);
    tx.delete(sets).where(eq(sets.id, setId)).run();
    queueDelete(tx, deps, ownerOf(tx, 'workouts.sets', row), 'workouts.sets', setId);

    const rest = tx
      .select()
      .from(sets)
      .where(eq(sets.workoutExerciseId, row.workoutExerciseId))
      .orderBy(asc(sets.position))
      .all();
    rest.forEach((r, position) => {
      if (r.position !== position) writeSet(tx, deps, r.workoutExerciseId, { ...toWorkoutSet(r), position });
    });
    return ok({ workoutExerciseId: row.workoutExerciseId, set: toWorkoutSet(row) });
  });
}

/**
 * «Angre» after deleting a set: puts it back with the same id, values and
 * place, and moves the sets after it down again. Fails if its exercise is
 * gone from the workout (e.g. the workout was finished or discarded).
 */
export function restoreSet(deps: RepositoryDeps, deleted: DeletedSet): Result {
  return deps.db.transaction((tx): Result => {
    const owner = tx
      .select({ id: workoutExercises.id })
      .from(workoutExercises)
      .innerJoin(workouts, eq(workouts.id, workoutExercises.workoutId))
      .where(and(eq(workoutExercises.id, deleted.workoutExerciseId), isNull(workouts.endedAt)))
      .get();
    if (!owner) return fail(WORKOUT_ERRORS.exerciseNotFound);
    if (readSetRow(tx, deleted.set.id)) return ok(); // already back

    const others = tx
      .select()
      .from(sets)
      .where(eq(sets.workoutExerciseId, deleted.workoutExerciseId))
      .orderBy(asc(sets.position))
      .all();
    const position = Math.min(deleted.set.position, others.length);
    others.forEach((r, i) => {
      const next = i < position ? i : i + 1;
      if (r.position !== next) writeSet(tx, deps, r.workoutExerciseId, { ...toWorkoutSet(r), position: next });
    });
    writeSet(tx, deps, deleted.workoutExerciseId, { ...deleted.set, position });
    return ok();
  });
}
