/**
 * A workout's life: start (empty or from a plan), finish, discard, delete.
 * «Forkast og start» stays one transaction in `startWorkoutFromPlan`.
 */
import { and, asc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';

import { exercises, sets, type Visibility, workoutExercises, workouts } from '@/db/schema';
import { isDerivedId } from '@/lib/importedIds';
import { fail, ok, type Result } from '@/lib/result';
import { queueDelete, queueWorkoutCompletedPublish } from '@/modules/sync';

import type { EditDraft } from './editDraft';
import { WORKOUT_ERRORS } from './errors';
import { getActiveWorkoutId, getLatestExerciseNotes, getWorkoutView } from './reads';
import { hasRequiredValues } from './setFields';
import type { FinishDetails, RepositoryDeps, Tx, Workout, WorkoutPlan } from './types';
import { emptySet, readOwnActiveWorkout, removeWorkout, toWorkoutSet, writeSet, writeWorkout, writeWorkoutExercise } from './writes';

/** Upserts a whole workout with its exercises and sets, in one transaction. */
export function saveWorkout(deps: RepositoryDeps, workout: Workout): void {
  deps.db.transaction((tx) => {
    const { exercises: items, ...w } = workout;
    writeWorkout(tx, deps, w);
    for (const { sets: setList, ...e } of items) {
      writeWorkoutExercise(tx, deps, workout.id, e);
      for (const s of setList) writeSet(tx, deps, e.id, s);
    }
  });
}

/** Starts an empty workout now, or returns the one already in progress. */
export function startEmptyWorkout(deps: RepositoryDeps, userId: string): string {
  const existing = getActiveWorkoutId(deps.db, userId);
  if (existing) return existing;

  const id = deps.newId();
  deps.db.transaction((tx) => {
    writeWorkout(tx, deps, {
      id,
      userId,
      routineId: null,
      startedAt: deps.now(),
      endedAt: null,
      notes: null,
      visibility: 'followers',
    });
  });
  return id;
}

/**
 * Starts a new workout from a plan (e.g. a routine). The workout gets its own
 * copy: new rows with empty, unticked sets, so changes during the workout
 * never touch the plan. Fails with `activeExists` while another workout is
 * active, unless `discardActive` is set: then that one is discarded first.
 */
export function startWorkoutFromPlan(
  deps: RepositoryDeps,
  userId: string,
  plan: WorkoutPlan,
  options: { discardActive?: boolean } = {},
): Result<string> {
  return deps.db.transaction((tx): Result<string> => {
    const active = tx
      .select({ id: workouts.id })
      .from(workouts)
      .where(and(eq(workouts.userId, userId), isNull(workouts.endedAt)))
      .all();
    if (active.length > 0 && !options.discardActive) return fail(WORKOUT_ERRORS.activeExists);
    // Discarding and starting happen together, so a failure leaves the active workout as it was.
    for (const a of active) removeWorkout(tx, deps, userId, a.id);

    const id = deps.newId();
    writeWorkout(tx, deps, {
      id,
      userId,
      routineId: plan.routineId,
      startedAt: deps.now(),
      endedAt: null,
      notes: null,
      visibility: 'followers',
    });
    // Each exercise starts with the note it had last time (#33).
    const lastNotes = getLatestExerciseNotes(tx, userId, plan.exercises.map((e) => e.exerciseId));
    plan.exercises.forEach((e, position) => {
      const itemId = deps.newId();
      const notes = lastNotes.get(e.exerciseId) ?? null;
      writeWorkoutExercise(tx, deps, id, { id: itemId, exerciseId: e.exerciseId, position, notes });
      for (let i = 0; i < e.sets; i++) writeSet(tx, deps, itemId, emptySet(deps.newId(), i));
    });
    return ok(id);
  });
}

/**
 * Starts a new workout from one of the user's saved (finished) workouts (#84):
 * the same exercises in the same order, each with as many empty, unticked
 * sets as the saved workout had. Not a routine. Fails with `notSaved` unless
 * it is the user's finished workout, and with `activeExists` while another
 * workout is active unless `discardActive` is set.
 */
export function startWorkoutAgain(
  deps: RepositoryDeps,
  userId: string,
  workoutId: string,
  options: { discardActive?: boolean } = {},
): Result<string> {
  const saved = getWorkoutView(deps.db, workoutId);
  if (!saved || saved.userId !== userId || saved.endedAt === null) return fail(WORKOUT_ERRORS.notSaved);
  return startWorkoutFromPlan(
    deps,
    userId,
    {
      routineId: null,
      exercises: saved.exercises.map((e) => ({ exerciseId: e.exerciseId, sets: e.sets.length })),
    },
    options,
  );
}

function trimOrNull(value: string | null | undefined): string | null {
  const t = (value ?? '').trim();
  return t === '' ? null : t;
}

/**
 * Finishes the user's active workout inside the caller's transaction: drops
 * sets that were not ticked and exercises left without sets, renumbers what
 * remains, and sets `ended_at` along with any optional `title`, `notes` (#24)
 * and `visibility` (#12) from the finish summary. A workout with no ticked sets is not
 * finished (discard it instead).
 */
export function finishWorkoutInTx(
  tx: Tx,
  deps: RepositoryDeps,
  userId: string,
  workoutId: string,
  details?: FinishDetails,
): Result {
  const workout = readOwnActiveWorkout(tx, userId, workoutId);
  if (!workout) return fail(WORKOUT_ERRORS.notActive);

  const items = tx
    .select()
    .from(workoutExercises)
    .where(eq(workoutExercises.workoutId, workoutId))
    .orderBy(asc(workoutExercises.position))
    .all();
  const setRows = items.length
    ? tx
        .select()
        .from(sets)
        .where(
          inArray(
            sets.workoutExerciseId,
            items.map((i) => i.id),
          ),
        )
        .orderBy(asc(sets.position))
        .all()
    : [];
  const removed = new Set(details?.removedExerciseIds ?? []);
  const counted = setRows.filter((r) => !removed.has(r.workoutExerciseId));
  if (!counted.some((r) => r.completedAt !== null)) return fail(WORKOUT_ERRORS.noCompletedSets);

  let position = 0;
  for (const item of items) {
    const own = setRows.filter((r) => r.workoutExerciseId === item.id);
    // A removed exercise loses all its sets, finished ones too; then it goes like an empty one.
    for (const r of own.filter((r) => r.completedAt === null || removed.has(item.id))) {
      tx.delete(sets).where(eq(sets.id, r.id)).run();
      queueDelete(tx, deps, userId, 'workouts.sets', r.id);
    }
    const kept = removed.has(item.id) ? [] : own.filter((r) => r.completedAt !== null);
    if (kept.length === 0) {
      tx.delete(workoutExercises).where(eq(workoutExercises.id, item.id)).run();
      queueDelete(tx, deps, userId, 'workouts.workout_exercises', item.id);
      continue;
    }
    if (item.position !== position) {
      writeWorkoutExercise(tx, deps, workoutId, { id: item.id, exerciseId: item.exerciseId, position, notes: item.notes });
    }
    position++;
    kept.forEach((r, i) => {
      if (r.position !== i) writeSet(tx, deps, item.id, { ...toWorkoutSet(r), position: i });
    });
  }

  // The phone's clock may have been set back during the workout; the server rejects an end before the start.
  const now = deps.now();
  writeWorkout(tx, deps, {
    id: workout.id,
    userId: workout.userId,
    routineId: workout.routineId,
    title: details?.title !== undefined ? trimOrNull(details.title) : workout.title,
    startedAt: workout.startedAt,
    endedAt: now < workout.startedAt ? workout.startedAt : now,
    notes: details?.notes !== undefined ? trimOrNull(details.notes) : workout.notes,
    visibility: details?.visibility ?? workout.visibility,
  });
  queueWorkoutCompletedPublish(tx, workout.id);
  return ok();
}

export function finishWorkout(
  deps: RepositoryDeps,
  userId: string,
  workoutId: string,
  details?: FinishDetails,
): Result {
  return deps.db.transaction((tx): Result => finishWorkoutInTx(tx, deps, userId, workoutId, details));
}

/**
 * Keeps who can see the active workout (#12) as soon as it is chosen, so leaving the finish
 * summary never turns «Bare meg» back into «Følgere».
 */
export function setWorkoutVisibility(deps: RepositoryDeps, userId: string, workoutId: string, visibility: Visibility): Result {
  return deps.db.transaction((tx): Result => {
    const workout = readOwnActiveWorkout(tx, userId, workoutId);
    if (!workout) return fail(WORKOUT_ERRORS.notActive);
    if (workout.visibility !== visibility) writeWorkout(tx, deps, { ...workout, visibility });
    return ok();
  });
}

/** Deletes the user's active workout with everything in it. */
export function discardWorkout(deps: RepositoryDeps, userId: string, workoutId: string): Result {
  return deps.db.transaction((tx): Result => {
    if (!readOwnActiveWorkout(tx, userId, workoutId)) return fail(WORKOUT_ERRORS.notActive);
    removeWorkout(tx, deps, userId, workoutId);
    return ok();
  });
}

/** Deletes one of the user's saved (finished) workouts with everything in it. */
export function deleteWorkout(deps: RepositoryDeps, userId: string, workoutId: string): Result {
  return deps.db.transaction((tx): Result => {
    const saved = tx
      .select({ id: workouts.id })
      .from(workouts)
      .where(and(eq(workouts.id, workoutId), eq(workouts.userId, userId), isNotNull(workouts.endedAt)))
      .get();
    if (!saved) return fail(WORKOUT_ERRORS.notSaved);
    removeWorkout(tx, deps, userId, workoutId);
    return ok();
  });
}

/**
 * Saves an edited saved workout (#23) in one transaction: sets and exercises
 * removed in the editor are deleted, new and changed ones are written, and
 * every change goes to the outbox. Sets that are not ticked or lack a required
 * value are left out, and exercises left without sets go, as when finishing.
 * Fails with `notSaved` unless it is the user's finished workout, and with
 * `noCompletedSets` when nothing would be left (delete the workout instead).
 * A changed workout is published again once it has synced (#12); the server skips it
 * when nothing others can see has changed.
 */
export function saveWorkoutEdits(deps: RepositoryDeps, userId: string, draft: EditDraft): Result {
  return deps.db.transaction((tx): Result => {
    const workout = tx
      .select()
      .from(workouts)
      .where(and(eq(workouts.id, draft.workoutId), eq(workouts.userId, userId), isNotNull(workouts.endedAt)))
      .get();
    if (!workout) return fail(WORKOUT_ERRORS.notSaved);

    const exerciseIds = [...new Set(draft.exercises.map((e) => e.exerciseId))];
    const typeOf = new Map(
      (exerciseIds.length
        ? tx.select({ id: exercises.id, type: exercises.type }).from(exercises).where(inArray(exercises.id, exerciseIds)).all()
        : []
      ).map((r) => [r.id, r.type]),
    );
    const kept = draft.exercises
      .map((e) => ({
        ...e,
        sets: e.sets.filter((s) => {
          const type = typeOf.get(e.exerciseId);
          return s.completedAt !== null && type !== undefined && hasRequiredValues(type, s);
        }),
      }))
      .filter((e) => e.sets.length > 0);
    if (kept.length === 0) return fail(WORKOUT_ERRORS.noCompletedSets);

    const oldItems = tx.select().from(workoutExercises).where(eq(workoutExercises.workoutId, workout.id)).all();
    const oldSets = oldItems.length
      ? tx.select().from(sets).where(inArray(sets.workoutExerciseId, oldItems.map((i) => i.id))).all()
      : [];
    const keptItemIds = new Set(kept.map((e) => e.id));
    const keptSetIds = new Set(kept.flatMap((e) => e.sets.map((s) => s.id)));
    // Only rows the editor opened with can have been removed in it; a row a
    // pull added meanwhile is not in the draft and must stay.
    const openedItemIds = new Set(draft.baseline.itemIds);
    const openedSetIds = new Set(draft.baseline.setIds);

    let changed = false;
    for (const item of oldItems) {
      if (keptItemIds.has(item.id) || !openedItemIds.has(item.id)) continue;
      // Its sets go with it here and on the server (cascade); a set moved elsewhere is never the case.
      tx.delete(workoutExercises).where(eq(workoutExercises.id, item.id)).run();
      queueDelete(tx, deps, userId, 'workouts.workout_exercises', item.id);
      changed = true;
    }
    const goneItemIds = new Set(oldItems.filter((i) => !keptItemIds.has(i.id) && openedItemIds.has(i.id)).map((i) => i.id));
    for (const row of oldSets) {
      if (keptSetIds.has(row.id) || goneItemIds.has(row.workoutExerciseId) || !openedSetIds.has(row.id)) continue;
      tx.delete(sets).where(eq(sets.id, row.id)).run();
      queueDelete(tx, deps, userId, 'workouts.sets', row.id);
      changed = true;
    }

    const visibilityChanged = draft.visibility !== draft.baseline.visibility && draft.visibility !== workout.visibility;
    if (visibilityChanged) writeWorkout(tx, deps, { ...workout, visibility: draft.visibility });

    const oldItemById = new Map(oldItems.map((i) => [i.id, i]));
    const oldSetById = new Map(oldSets.map((r) => [r.id, r]));
    kept.forEach((e, position) => {
      const notes = trimOrNull(e.notes);
      const old = oldItemById.get(e.id);
      if (!old || old.position !== position || old.notes !== notes || old.exerciseId !== e.exerciseId) {
        writeWorkoutExercise(tx, deps, workout.id, { id: e.id, exerciseId: e.exerciseId, position, notes });
        changed = true;
      }
      e.sets.forEach((s, i) => {
        const prev = oldSetById.get(s.id);
        // A set ticked in the editor counts as done when the workout ended, like the rest.
        const completedAt = prev?.completedAt ?? workout.endedAt;
        const next = { ...s, position: i, completedAt };
        const same =
          prev &&
          prev.workoutExerciseId === e.id &&
          prev.position === i &&
          prev.setKind === next.setKind &&
          prev.weightKg === next.weightKg &&
          prev.reps === next.reps &&
          prev.durationS === next.durationS &&
          prev.distanceM === next.distanceM;
        if (same) return;
        writeSet(tx, deps, e.id, next);
        changed = true;
      });
    });

    // A Hevy import is private and never published; editing it must not do that, only sharing it.
    const unsharedImport = isDerivedId(workout.id) && workout.visibility === 'private';
    if (visibilityChanged || (changed && !unsharedImport)) queueWorkoutCompletedPublish(tx, workout.id);
    return ok();
  });
}
