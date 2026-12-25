/** Moves data logged offline as the local user over to the signed-in account; exact copies already there are dropped, edited ones kept as both. */
import { and, asc, count, eq, inArray } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { bodyMeasurements, exerciseRest, exercises, outbox, routines, sets, workoutExercises, workouts } from '@/db/schema';
import {
  adoptedId,
  importedExerciseId,
  importedMeasurementDayKey,
  importedMeasurementId,
  importedSetId,
  importedWorkoutId,
  importedWorkoutSourceStart,
  isDerivedId,
} from '@/lib/importedIds';

import { ENTITIES, remoteColumn, SYNCED_ENTITIES } from './entities';
import { renamePendingPublishes } from './pendingPublishes';

/** Payload fields that name the user who owns a row, in the remote shape. */
const OWNER_FIELDS = [
  ...new Set(
    SYNCED_ENTITIES.flatMap((entity) => {
      const ownerField = ENTITIES[entity].ownerField;
      return ownerField ? [remoteColumn(entity, ownerField)] : [];
    }),
  ),
];

/** Payload fields that name another synced row: `id` plus each entity's parent foreign key. */
const ID_FIELDS = [
  'id',
  ...new Set(
    SYNCED_ENTITIES.flatMap((entity) => {
      const parent = ENTITIES[entity].parent;
      return parent ? [remoteColumn(entity, parent.field)] : [];
    }),
  ),
];

export interface AdoptResult {
  workouts: number;
  routines: number;
  bodyMeasurements: number;
}

type Tx = Parameters<Parameters<AppDb['transaction']>[0]>[0];

/** Extra positions to try beyond the row count, for rows moved or deleted after import. */
const POSITION_SLACK = 10;

/** The position `derive(p)` gave `id`: the row's own position first (the usual case), then the others in range. */
function findPosition(id: string, current: number, max: number, derive: (p: number) => string): number | null {
  if (derive(current) === id) return current;
  for (let p = 0; p <= max; p++) if (p !== current && derive(p) === id) return p;
  return null;
}

type WorkoutRow = typeof workouts.$inferSelect;

/** What the user logged in a workout: exercises in order, each with its sets' values. */
function loggedContent(tx: Tx, workoutId: string): string {
  const exerciseRows = tx
    .select()
    .from(workoutExercises)
    .where(eq(workoutExercises.workoutId, workoutId))
    .orderBy(asc(workoutExercises.position))
    .all();
  return JSON.stringify(
    exerciseRows.map((e) => [
      e.exerciseId,
      e.notes,
      tx
        .select()
        .from(sets)
        .where(eq(sets.workoutExerciseId, e.id))
        .orderBy(asc(sets.position))
        .all()
        .map((r) => [r.setKind, r.weightKg, r.reps, r.durationS, r.distanceM, r.completedAt !== null]),
    ]),
  );
}

/** True when the offline copy holds nothing the account's copy lacks, so dropping it loses nothing. */
function sameWorkout(tx: Tx, offline: WorkoutRow, account: WorkoutRow): boolean {
  return (
    offline.title === account.title &&
    offline.notes === account.notes &&
    offline.visibility === account.visibility &&
    offline.routineId === account.routineId &&
    offline.startedAt.getTime() === account.startedAt.getTime() &&
    offline.endedAt?.getTime() === account.endedAt?.getTime() &&
    loggedContent(tx, offline.id) === loggedContent(tx, account.id)
  );
}

const findWorkout = (tx: Tx, id: string) => tx.select().from(workouts).where(eq(workouts.id, id)).get();

/** An id for `oldId` under the account that no exercise row has: an earlier kept copy may have the first ones. */
function freeExerciseId(tx: Tx, toUserId: string, oldId: string): string {
  let id = adoptedId(toUserId, oldId);
  while (tx.select({ id: workoutExercises.id }).from(workoutExercises).where(eq(workoutExercises.id, id)).get()) {
    id = adoptedId(toUserId, id);
  }
  return id;
}

/** The same for a set row. */
function freeSetId(tx: Tx, toUserId: string, oldId: string): string {
  let id = adoptedId(toUserId, oldId);
  while (tx.select({ id: sets.id }).from(sets).where(eq(sets.id, id)).get()) id = adoptedId(toUserId, id);
  return id;
}

/**
 * Gives Hevy workouts imported in offline mode the ids the account would have
 * given them (#204, #205). Offline ids follow from the fixed offline user, so
 * they are the same for everyone who imported offline, and differ from the
 * ids the same import gets on a signed-in phone. With account ids, two people
 * never share a row, and the same file imported on two phones is one workout.
 *
 * The file's start time is found again from the workout's start; when that
 * fails (time zone changed), the row gets an id of its own from the account
 * and the old id instead. Rows the user added after the import keep their ids.
 * A workout the account already has on this phone under the new id is the
 * same import: the offline copy is dropped when it holds the same values, and
 * kept with ids of its own when it was edited, so no edit is lost. The same goes for a copy kept that
 * way at an earlier sign-in: importing the file offline again gives the same old ids once more. Offline
 * rows were never sent, so only local rows and the queue are rewritten.
 */
function rekeyImportedWorkouts(tx: Tx, fromUserId: string, toUserId: string): void {
  const imported = tx
    .select()
    .from(workouts)
    .where(eq(workouts.userId, fromUserId))
    .all()
    .filter((w) => isDerivedId(w.id));
  if (imported.length === 0) return;

  const newIds = new Map<string, string>();
  const dropped: string[] = [];

  for (const w of imported) {
    const source = importedWorkoutSourceStart(fromUserId, w.id, w.startedAt);
    const importedId = source ? importedWorkoutId(toUserId, source) : null;
    const exerciseRows = tx.select().from(workoutExercises).where(eq(workoutExercises.workoutId, w.id)).all();
    const setRows = exerciseRows.length
      ? tx.select().from(sets).where(inArray(sets.workoutExerciseId, exerciseRows.map((e) => e.id))).all()
      : [];

    // The account's copies of this import: the one under the import's own id, then those kept earlier.
    let workoutId = importedId ?? adoptedId(toUserId, w.id);
    let accountCopy = findWorkout(tx, workoutId);
    while (accountCopy && !sameWorkout(tx, w, accountCopy)) {
      // Edited: keep both rather than lose the edit. The offline copy gets ids of its own.
      workoutId = adoptedId(toUserId, workoutId === importedId ? w.id : workoutId);
      accountCopy = findWorkout(tx, workoutId);
    }
    if (accountCopy) {
      dropped.push(w.id, ...exerciseRows.map((e) => e.id), ...setRows.map((r) => r.id));
      tx.delete(workouts).where(eq(workouts.id, w.id)).run(); // Cascades to its exercises and sets.
      continue;
    }
    const sameImport = workoutId === importedId;

    newIds.set(w.id, workoutId);
    tx.insert(workouts).values({ ...w, id: workoutId }).run();
    for (const e of exerciseRows) {
      const position = sameImport
        ? findPosition(e.id, e.position, exerciseRows.length + POSITION_SLACK, (p) => importedExerciseId(w.id, p))
        : null;
      const exerciseId =
        position !== null ? importedExerciseId(workoutId, position) : isDerivedId(e.id) ? freeExerciseId(tx, toUserId, e.id) : e.id;
      if (exerciseId === e.id) {
        // Added by the user after the import: a random id, already unique.
        tx.update(workoutExercises).set({ workoutId }).where(eq(workoutExercises.id, e.id)).run();
        continue;
      }
      newIds.set(e.id, exerciseId);
      tx.insert(workoutExercises).values({ ...e, id: exerciseId, workoutId }).run();
      const ownSets = setRows.filter((r) => r.workoutExerciseId === e.id);
      for (const r of ownSets) {
        const setPosition =
          position === null
            ? null
            : findPosition(r.id, r.position, ownSets.length + POSITION_SLACK, (p) => importedSetId(w.id, position, p));
        const setId =
          setPosition !== null && position !== null
            ? importedSetId(workoutId, position, setPosition)
            : isDerivedId(r.id)
              ? freeSetId(tx, toUserId, r.id)
              : r.id;
        if (setId !== r.id) newIds.set(r.id, setId);
        tx.update(sets).set({ id: setId, workoutExerciseId: exerciseId }).where(eq(sets.id, r.id)).run();
      }
      tx.delete(workoutExercises).where(eq(workoutExercises.id, e.id)).run();
    }
    tx.delete(workouts).where(eq(workouts.id, w.id)).run();
  }

  rewriteQueuedIds(tx, newIds, dropped);
  renamePendingPublishes(tx, newIds);
}

/** Points queued changes at the new ids, and removes those of rows that were dropped. */
function rewriteQueuedIds(tx: Tx, newIds: ReadonlyMap<string, string>, dropped: readonly string[]): void {
  for (let i = 0; i < dropped.length; i += 500) {
    tx.delete(outbox).where(inArray(outbox.entityId, dropped.slice(i, i + 500))).run();
  }
  if (newIds.size === 0) return;
  const mapped = (v: unknown) => (typeof v === 'string' ? (newIds.get(v) ?? v) : v);
  for (const row of tx.select().from(outbox).all()) {
    const payload = JSON.parse(row.payload) as Record<string, unknown>;
    const fields = ID_FIELDS.filter((f) => mapped(payload[f]) !== payload[f]);
    const entityId = newIds.get(row.entityId) ?? row.entityId;
    if (fields.length === 0 && entityId === row.entityId) continue;
    for (const f of fields) payload[f] = mapped(payload[f]);
    tx.update(outbox).set({ entityId, payload: JSON.stringify(payload) }).where(eq(outbox.id, row.id)).run();
  }
}

const MEASUREMENT_META = new Set(['id', 'userId', 'updatedAt', 'measuredAt']);

/**
 * Gives measurements imported from Hevy in offline mode the ids the account would have given them (#60),
 * for the same reasons as the workouts above. When the account already has the same import on this phone,
 * an exact copy is dropped and an edited one is kept with an id of its own.
 */
function rekeyImportedMeasurements(tx: Tx, fromUserId: string, toUserId: string): void {
  const imported = tx
    .select()
    .from(bodyMeasurements)
    .where(eq(bodyMeasurements.userId, fromUserId))
    .all()
    .filter((m) => isDerivedId(m.id));
  const newIds = new Map<string, string>();
  const dropped: string[] = [];
  for (const m of imported) {
    const dayKey = importedMeasurementDayKey(fromUserId, m.id, m.measuredAt);
    const importedId = dayKey ? importedMeasurementId(toUserId, dayKey) : null;
    const findCopy = (id: string) => tx.select().from(bodyMeasurements).where(eq(bodyMeasurements.id, id)).get();
    const same = (copy: typeof m) =>
      (Object.keys(m) as (keyof typeof m)[]).every((k) => MEASUREMENT_META.has(k) || m[k] === copy[k]);
    let id = importedId ?? adoptedId(toUserId, m.id);
    let accountCopy = findCopy(id);
    while (accountCopy && !same(accountCopy)) {
      id = adoptedId(toUserId, id === importedId ? m.id : id);
      accountCopy = findCopy(id);
    }
    if (accountCopy) {
      dropped.push(m.id);
      tx.delete(bodyMeasurements).where(eq(bodyMeasurements.id, m.id)).run();
      continue;
    }
    newIds.set(m.id, id);
    tx.update(bodyMeasurements).set({ id }).where(eq(bodyMeasurements.id, m.id)).run();
  }
  rewriteQueuedIds(tx, newIds, dropped);
}

/**
 * Moves everything stored on the phone under `fromUserId` (the fixed local
 * user of an offline build) to `toUserId` (the account that just signed in),
 * so the history, routines and rest times follow the account and sync sends
 * them with the right owner. Queued changes are rewritten in place, so their
 * order is kept. Idempotent: a second run finds nothing to move.
 */
export function adoptLocalUser(db: AppDb, fromUserId: string, toUserId: string): AdoptResult {
  if (fromUserId === toUserId) return { workouts: 0, routines: 0, bodyMeasurements: 0 };
  return db.transaction((tx) => {
    rekeyImportedWorkouts(tx, fromUserId, toUserId);
    rekeyImportedMeasurements(tx, fromUserId, toUserId);
    const movedWorkouts = tx.select({ n: count() }).from(workouts).where(eq(workouts.userId, fromUserId)).get()?.n ?? 0;
    const movedRoutines = tx.select({ n: count() }).from(routines).where(eq(routines.ownerId, fromUserId)).get()?.n ?? 0;
    const movedBodyMeasurements =
      tx.select({ n: count() }).from(bodyMeasurements).where(eq(bodyMeasurements.userId, fromUserId)).get()?.n ?? 0;
    tx.update(workouts).set({ userId: toUserId }).where(eq(workouts.userId, fromUserId)).run();
    tx.update(routines).set({ ownerId: toUserId }).where(eq(routines.ownerId, fromUserId)).run();
    tx.update(bodyMeasurements).set({ userId: toUserId }).where(eq(bodyMeasurements.userId, fromUserId)).run();
    tx.update(exercises).set({ ownerId: toUserId }).where(eq(exercises.ownerId, fromUserId)).run();

    // Rest times: the account's own choice wins where both have one.
    for (const row of tx.select().from(exerciseRest).where(eq(exerciseRest.userId, fromUserId)).all()) {
      tx.insert(exerciseRest).values({ ...row, userId: toUserId }).onConflictDoNothing().run();
      tx.delete(exerciseRest)
        .where(and(eq(exerciseRest.userId, fromUserId), eq(exerciseRest.exerciseId, row.exerciseId)))
        .run();
    }

    // Deletes name no owner in the payload, so the queue's own user column moves too.
    tx.update(outbox).set({ userId: toUserId }).where(eq(outbox.userId, fromUserId)).run();
    for (const row of tx.select({ id: outbox.id, payload: outbox.payload }).from(outbox).all()) {
      const payload = JSON.parse(row.payload) as Record<string, unknown>;
      const owned = OWNER_FIELDS.filter((f) => payload[f] === fromUserId);
      if (owned.length === 0) continue;
      for (const f of owned) payload[f] = toUserId;
      tx.update(outbox).set({ payload: JSON.stringify(payload) }).where(eq(outbox.id, row.id)).run();
    }

    return { workouts: movedWorkouts, routines: movedRoutines, bodyMeasurements: movedBodyMeasurements };
  });
}
