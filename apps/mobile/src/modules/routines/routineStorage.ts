import { and, asc, eq, inArray } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises, outbox, routineExercises, routines, type ExerciseType } from '@/db/schema';
import { CodedError, fail, ok, type Result } from '@/lib/result';
import { exerciseArtworkColumns, withExerciseArtwork, type ExerciseArtworkData } from '@/modules/exercises';
import { queueDelete, writeAndQueue } from '@/modules/sync';
import {
  detachRoutineFromWorkouts,
  finishWorkoutInTx,
  getWorkoutView,
  type FinishDetails,
} from '@/modules/workout';

import { isRoutineNameTaken, routineDraftFromWorkout, validateRoutineDraft, workoutChangesRoutine, type RoutineDraft } from './draft';
import { ROUTINE_ERRORS } from './errors';
import { isTemplateDayAdded } from './templates';

import type { RepositoryDeps } from '@/lib/deps';

export type { RepositoryDeps };

export interface RoutineExerciseView {
  id: string;
  exerciseId: string;
  name: string;
  type: ExerciseType;
  artwork: ExerciseArtworkData;
  position: number;
  targetSets: number;
}

export interface RoutineView {
  id: string;
  name: string;
  /** The ready-made day it was copied from (#75), or null. */
  templateDayId: string | null;
  exercises: RoutineExerciseView[];
}

type Tx = Parameters<Parameters<AppDb['transaction']>[0]>[0];

function readOwnRoutine(db: AppDb | Tx, userId: string, routineId: string) {
  return db
    .select()
    .from(routines)
    .where(and(eq(routines.id, routineId), eq(routines.ownerId, userId)))
    .get();
}

function readExercises(db: AppDb | Tx, routineIds: string[]): (RoutineExerciseView & { routineId: string })[] {
  if (routineIds.length === 0) return [];
  return db
    .select({
      id: routineExercises.id,
      routineId: routineExercises.routineId,
      exerciseId: routineExercises.exerciseId,
      name: exercises.name,
      type: exercises.type,
      ...exerciseArtworkColumns,
      position: routineExercises.position,
      targetSets: routineExercises.targetSets,
    })
    .from(routineExercises)
    .innerJoin(exercises, eq(exercises.id, routineExercises.exerciseId))
    .where(inArray(routineExercises.routineId, routineIds))
    .orderBy(asc(routineExercises.position))
    .all()
    .map(withExerciseArtwork);
}

/** The user's routines, oldest first, each with its exercises in order. */
export function listRoutines(db: AppDb, userId: string): RoutineView[] {
  const rows = db
    .select({ id: routines.id, name: routines.name, templateDayId: routines.templateDayId })
    .from(routines)
    .where(eq(routines.ownerId, userId))
    .orderBy(asc(routines.createdAt), asc(routines.id))
    .all();
  const items = readExercises(
    db,
    rows.map((r) => r.id),
  );
  return rows.map((r) => ({
    ...r,
    exercises: items.filter((e) => e.routineId === r.id).map(({ routineId: _r, ...e }) => e),
  }));
}

function readRoutine(db: AppDb | Tx, userId: string, routineId: string): RoutineView | null {
  const routine = readOwnRoutine(db, userId, routineId);
  if (!routine) return null;
  return {
    id: routine.id,
    name: routine.name,
    templateDayId: routine.templateDayId,
    exercises: readExercises(db, [routine.id]).map(({ routineId: _r, ...e }) => e),
  };
}

/** One of the user's routines with its exercises in order, or null. */
export function getRoutine(db: AppDb, userId: string, routineId: string): RoutineView | null {
  return readRoutine(db, userId, routineId);
}

function readRoutineOrigins(db: AppDb | Tx, userId: string): { name: string; templateDayId: string | null }[] {
  return db
    .select({ name: routines.name, templateDayId: routines.templateDayId })
    .from(routines)
    .where(eq(routines.ownerId, userId))
    .all();
}

function saveRoutineInTx(tx: Tx, deps: RepositoryDeps, userId: string, draft: RoutineDraft): Result<string> {
  const valid = validateRoutineDraft(draft);
  if (!valid.ok) return valid;

  const now = deps.now();
  const existing = draft.id ? readOwnRoutine(tx, userId, draft.id) : undefined;
  if (draft.id && !existing) return fail(ROUTINE_ERRORS.notFound);

  // Only a new or changed name is checked: duplicates from two offline devices are kept and can still be saved (#74).
  const renamed = !existing || !isRoutineNameTaken([existing.name], draft.name);
  const names = renamed ? readRoutineOrigins(tx, userId).map((r) => r.name) : [];
  if (isRoutineNameTaken(names, draft.name)) return fail(ROUTINE_ERRORS.nameTaken);

  const id = existing?.id ?? deps.newId();
  const row = {
    id,
    ownerId: userId,
    name: draft.name.trim(),
    // Where it came from never changes, also when the routine is renamed or edited (#75).
    templateDayId: existing ? existing.templateDayId : (draft.templateDayId ?? null),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  writeAndQueue(tx, deps, 'workouts.routines', row);

  const before = tx
    .select({ id: routineExercises.id })
    .from(routineExercises)
    .where(eq(routineExercises.routineId, id))
    .all()
    .map((r) => r.id);
  const kept = new Set<string>();
  draft.exercises.forEach((e, position) => {
    // Only reuse an id that belongs to this routine.
    const itemId = e.id && before.includes(e.id) ? e.id : deps.newId();
    kept.add(itemId);
    const item = {
      id: itemId,
      routineId: id,
      exerciseId: e.exerciseId,
      position,
      targetSets: e.targetSets,
      targetRepsMin: null,
      targetRepsMax: null,
      updatedAt: now,
    };
    writeAndQueue(tx, deps, 'workouts.routine_exercises', item);
  });
  for (const old of before.filter((x) => !kept.has(x))) {
    tx.delete(routineExercises).where(eq(routineExercises.id, old)).run();
    queueDelete(tx, deps, userId, 'workouts.routine_exercises', old);
  }
  return ok(id);
}

/**
 * Creates or updates a routine from the editor's draft, in one transaction.
 * A new or changed name must not be one the user already has. In the same transaction
 * exercises get their position from the draft's order, removed ones are
 * deleted. Every write is queued in the outbox. Returns the routine's id.
 */
export function saveRoutine(deps: RepositoryDeps, userId: string, draft: RoutineDraft): Result<string> {
  return deps.db.transaction((tx): Result<string> => saveRoutineInTx(tx, deps, userId, draft));
}

/**
 * Adds the drafts the user does not have yet, by template day or name (`isTemplateDayAdded`),
 * in order, in one transaction: all of them or none. Running it again adds
 * nothing. Returns the ids of the new routines.
 */
export function addMissingRoutines(deps: RepositoryDeps, userId: string, drafts: readonly RoutineDraft[]): Result<string[]> {
  const start = deps.now().getTime();
  try {
    return deps.db.transaction((tx): Result<string[]> => {
      const added = readRoutineOrigins(tx, userId);
      const ids: string[] = [];
      for (const draft of drafts) {
        if (isTemplateDayAdded(added, { id: draft.templateDayId, name: draft.name })) continue;
        // One millisecond apart: the list is ordered by creation time, so the days keep their order.
        const createdAt = new Date(start + ids.length);
        const saved = saveRoutineInTx(tx, { ...deps, now: () => createdAt }, userId, draft);
        // Returning would commit the earlier days; only throwing rolls the transaction back.
        if (!saved.ok) throw new CodedError({ code: saved.code, meaning: 'A routine in the program could not be saved' });
        ids.push(saved.value);
        added.push({ name: draft.name, templateDayId: draft.templateDayId ?? null });
      }
      return ok(ids);
    });
  } catch (error) {
    if (error instanceof CodedError) return { ok: false, code: error.code };
    throw error;
  }
}

/**
 * Finishes the workout and updates the routine it was started from to the
 * workout's exercises, order and number of completed sets, in the same
 * transaction (#110). The routine's name is kept, and nothing is written to
 * the routine when the workout has no completed sets or already matches it.
 * If the routine cannot be saved, nothing is: the workout stays active.
 */
export function finishWorkoutAndUpdateRoutine(
  deps: RepositoryDeps,
  userId: string,
  workoutId: string,
  details?: FinishDetails,
): Result {
  const full = getWorkoutView(deps.db, workoutId);
  // Exercises removed at finish do not go into the routine either.
  const removed = new Set(details?.removedExerciseIds ?? []);
  const workout = full && { ...full, exercises: full.exercises.filter((e) => !removed.has(e.id)) };
  try {
    return deps.db.transaction((tx): Result => {
      const finished = finishWorkoutInTx(tx, deps, userId, workoutId, details);
      if (!finished.ok) return finished;
      if (!workout || workout.userId !== userId || !workout.routineId) return finished;

      const routine = readRoutine(tx, userId, workout.routineId);
      if (!routine || !workoutChangesRoutine(routine, workout)) return finished;

      // Keep the row ids of exercises that stay, so only those that changed move in the outbox.
      const idsByExercise = new Map<string, string[]>();
      for (const e of routine.exercises) {
        const ids = idsByExercise.get(e.exerciseId);
        if (ids) ids.push(e.id);
        else idsByExercise.set(e.exerciseId, [e.id]);
      }
      const exercises = routineDraftFromWorkout(workout).exercises.map((e) => {
        const id = idsByExercise.get(e.exerciseId)?.shift();
        return id ? { ...e, id } : e;
      });
      const saved = saveRoutineInTx(tx, deps, userId, { id: routine.id, name: routine.name, exercises });
      // Returning would commit the finished workout; only throwing rolls the transaction back.
      if (!saved.ok) throw new CodedError({ code: saved.code, meaning: 'The routine could not be saved when finishing' });
      return finished;
    });
  } catch (error) {
    if (error instanceof CodedError) return { ok: false, code: error.code };
    throw error;
  }
}

/**
 * Deletes one of the user's routines. Workouts started from it are kept,
 * with their link to the routine cleared so they sync without it.
 * Pending outbox rows for it are dropped and one delete is queued (the
 * server cascades to its exercises).
 */
export function deleteRoutine(deps: RepositoryDeps, userId: string, routineId: string): Result {
  return deps.db.transaction((tx): Result => deleteRoutineInTx(tx, deps, userId, routineId));
}

/** Undo of `addMissingRoutines`: deletes the routines in one transaction. Already deleted ones are skipped. */
export function deleteRoutines(deps: RepositoryDeps, userId: string, routineIds: readonly string[]): Result {
  return deps.db.transaction((tx): Result => {
    for (const id of routineIds) {
      if (readOwnRoutine(tx, userId, id)) deleteRoutineInTx(tx, deps, userId, id);
    }
    return ok();
  });
}

function deleteRoutineInTx(tx: Tx, deps: RepositoryDeps, userId: string, routineId: string): Result {
  if (!readOwnRoutine(tx, userId, routineId)) return fail(ROUTINE_ERRORS.notFound);
  const itemIds = tx
    .select({ id: routineExercises.id })
    .from(routineExercises)
    .where(eq(routineExercises.routineId, routineId))
    .all()
    .map((r) => r.id);
  tx.delete(outbox)
    .where(inArray(outbox.entityId, [routineId, ...itemIds]))
    .run();
  tx.delete(routines).where(eq(routines.id, routineId)).run(); // exercises cascade
  // Workouts from it are kept, without the link (same transaction).
  detachRoutineFromWorkouts(tx, deps, userId, routineId);
  queueDelete(tx, deps, userId, 'workouts.routines', routineId);
  return ok();
}

export interface ExerciseDetails {
  name: string;
  artwork: ExerciseArtworkData;
}

/** Name and picture data by id, for exercises just picked in the editor. */
export function getExerciseDetails(db: AppDb, ids: readonly string[]): Map<string, ExerciseDetails> {
  if (ids.length === 0) return new Map();
  const rows = db
    .select({
      id: exercises.id,
      name: exercises.name,
      ...exerciseArtworkColumns,
    })
    .from(exercises)
    .where(inArray(exercises.id, [...ids]))
    .all();
  return new Map(rows.map(({ id, ...row }) => [id, withExerciseArtwork(row)]));
}
