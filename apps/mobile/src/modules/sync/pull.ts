/** Pulls server changes since the last cursor into SQLite; rows with unsent local changes are kept, otherwise the server's version wins. */
import { randomUUID } from 'expo-crypto';
import { and, eq, gt, inArray, isNotNull, or } from 'drizzle-orm';

import type { AppDb } from '@/db';
import {
  appMeta,
  bodyMeasurements,
  exercises,
  outbox,
  routineExercises,
  routines,
  sets,
  workoutExercises,
  workouts,
} from '@/db/schema';
import { ENTITIES, fromRemoteRow, remoteColumn, SYNCED_ENTITIES, type SyncedEntity } from './entities';
import { SYNC_ERRORS } from './errors';
import { queueWorkoutCompletedPublish } from './pendingPublishes';
import { queueUpsert, upsertLocalRow } from './writes';

/** Raw rows returned by Postgres (snake_case, ISO timestamps, numeric possibly string). */
export interface RemoteSnapshot {
  /** The user's own exercises; the library ships with the app. */
  exercises: Record<string, unknown>[];
  routines: Record<string, unknown>[];
  routineExercises: Record<string, unknown>[];
  workouts: Record<string, unknown>[];
  workoutExercises: Record<string, unknown>[];
  sets: Record<string, unknown>[];
  bodyMeasurements: Record<string, unknown>[];
  /** Server-side deletion markers (`workouts.tombstones`): `{ entity_id, kind }`, see `TOMBSTONE_KINDS`. */
  tombstones: Record<string, unknown>[];
}

/** A failed fetch. `status` is the HTTP status, or null/absent when the server never answered. */
export interface PullFailure {
  ok: false;
  message: string;
  status?: number | null;
  retryAfter?: string | null;
}

export interface PullSource {
  /**
   * Own routines, workouts and their rows. With `since` (a server time, ISO), only rows the
   * server changed after it (`server_updated_at`, tombstones' `deleted_at`); without, everything.
   */
  fetchOwnData(userId: string, since?: string | null): Promise<{ ok: true; data: RemoteSnapshot } | PullFailure>;
  /** Renews the session after a 401, like push does (see `RemoteStore.refreshSession`). */
  refreshSession?(): Promise<{ ok: true } | PullFailure>;
}

/** Why a pull failed, so the caller can pause when the server is failing (#235). */
export type PullOutcome =
  | { ok: true; value: PullResult }
  | { ok: false; code: string; status: number | null; retryAfter: string | null };

export interface PullResult {
  routines: number;
  workouts: number;
  sets: number;
  bodyMeasurements: number;
  /**
   * Rows this pull made sendable: workouts (#242) and workout exercises (#64) deleted on another
   * phone but edited here, queued again so they come back, and workouts started from a routine
   * deleted on another phone (#65). Push them now.
   */
  requeued: number;
  /** Changes queued before the outbox knew its user, now known to be this user's. Push them now. */
  claimed: number;
  /** Rows left out because this phone does not have their exercise (#365). They are pulled again. */
  missingExercise: number;
}

/** How far back an incremental pull reaches before the newest change already seen. */
export const PULL_OVERLAP_MS = 2 * 60_000;
/** A transaction in flight at a pull has committed after this long (PostgREST statements time out sooner). */
const SETTLE_AFTER_MS = 30_000;

/**
 * Raised when pull starts using data it skipped before, so a cursor from an older app version
 * counts as none and everything is pulled once. 2: tombstones for exercises and sets (#64).
 * 3: `template_day_id` on routines (#75).
 */
const CURSOR_VERSION = 3;

const TOMBSTONE_KINDS = ['workout', 'routine', 'body_measurement', 'routine_exercise', 'workout_exercise', 'set'] as const;
type TombstoneKind = (typeof TOMBSTONE_KINDS)[number];

const cursorKey = (userId: string) => `pull_cursor:${userId}`;

/**
 * Where the next pull starts. `at` is the newest server change time pulled (ms).
 * A transaction that started before `at` may commit after the pull, with an
 * older time, so the first pull after a new `at` asks from `at - PULL_OVERLAP_MS`.
 * Once a pull at least `SETTLE_AFTER_MS` later found nothing newer, the window is
 * `settled`, and later pulls ask only for changes after `at`.
 */
interface PullCursor {
  at: number;
  settled: boolean;
  /** This phone's time when `at` was set; only elapsed time is used, so a wrong clock is fine. */
  seenAt: number;
}

function readPullCursor(db: Pick<AppDb, 'select'>, userId: string): PullCursor | null {
  const value = db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, cursorKey(userId))).get()?.value;
  if (value === undefined) return null;
  try {
    const parsed = JSON.parse(value) as { v?: unknown; at?: unknown; settled?: unknown; seenAt?: unknown };
    if (parsed.v !== CURSOR_VERSION) return null;
    const at = typeof parsed.at === 'string' ? Date.parse(parsed.at) : NaN;
    if (Number.isNaN(at)) return null;
    return { at, settled: parsed.settled === true, seenAt: typeof parsed.seenAt === 'number' ? parsed.seenAt : 0 };
  } catch {
    return null;
  }
}

function writePullCursor(tx: Pick<AppDb, 'insert'>, userId: string, cursor: PullCursor): void {
  const value = JSON.stringify({ v: CURSOR_VERSION, at: new Date(cursor.at).toISOString(), settled: cursor.settled, seenAt: cursor.seenAt });
  tx.insert(appMeta).values({ key: cursorKey(userId), value }).onConflictDoUpdate({ target: appMeta.key, set: { value } }).run();
}

const claimedKey = (userId: string) => `outbox_claimed:${userId}`;

/**
 * True once a full pull has claimed the user's changes that named no user. Those still
 * without one are then not theirs. Migration 0012 cleared the cursors, so a cursor also
 * means a full pull has run since; the marker covers a full pull that could not set one.
 */
export function hasClaimedOldChanges(db: Pick<AppDb, 'select'>, userId: string): boolean {
  if (readPullCursor(db, userId) !== null) return true;
  return db.select({ key: appMeta.key }).from(appMeta).where(eq(appMeta.key, claimedKey(userId))).get() !== undefined;
}

/**
 * The newest server time in a snapshot, or null when no row carries one (empty, or
 * before the migration). Tombstones count only once rows carry `server_updated_at`
 * (or the pull was already incremental), so a server without the migration never
 * gets a cursor from tombstones alone.
 */
function newestServerTime(data: RemoteSnapshot, incremental: boolean): number | null {
  let newest: number | null = null;
  const consider = (value: unknown) => {
    const ms = typeof value === 'string' ? Date.parse(value) : NaN;
    if (!Number.isNaN(ms) && (newest === null || ms > newest)) newest = ms;
  };
  for (const entity of SYNCED_ENTITIES) {
    for (const row of data[ENTITIES[entity].snapshotKey]) consider(row.server_updated_at);
  }
  if (newest === null && !incremental) return null;
  for (const row of data.tombstones) consider(row.deleted_at);
  return newest;
}

/**
 * Fetches the signed-in user's routines, workouts, workout exercises, sets and
 * body measurements from the server and merges them into local SQLite without queueing outbox
 * rows. Rows with pending local changes in `outbox` are never overwritten.
 * Every other row takes the server's version, also when the local `updated_at`
 * is newer: the server keeps the write that reached it last, so following it is
 * the only way phones agree on the rows it has.
 *
 * The queue is read again in the merge transaction, so a change made while the
 * request was under way is protected too. A row that was queued when the request
 * started but has been sent since may be older in the answer: it is left alone,
 * and the cursor stays so the next pull brings it. `isActive` false after the
 * request (signed out meanwhile) drops the answer.
 *
 * Local rows are deleted only when the server has a tombstone for them. A row
 * that is merely missing from the response (empty project, RLS filter, paging
 * gap) is kept. Exercises and sets under an active workout are not deleted yet:
 * the cursor stays, so their tombstones come again until the workout is finished.
 *
 * Incremental (#178): after a pull, the newest server change time is kept in
 * `app_meta`, and the next pull asks only for rows the server changed after it
 * (see `PullCursor` for the overlap). The server sets that time itself, so a
 * phone with a wrong clock cannot hide a change. `full` pulls everything
 * (manual «Synk nå»).
 */
export async function pullOwnData(
  db: AppDb,
  source: PullSource,
  userId: string,
  {
    full = false,
    now = Date.now,
    newId = randomUUID,
    isActive = () => true,
  }: { full?: boolean; now?: () => number; newId?: () => string; isActive?: () => boolean } = {},
): Promise<PullOutcome> {
  const cursor = full ? null : readPullCursor(db, userId);
  const since = cursor === null ? null : new Date(cursor.settled ? cursor.at : cursor.at - PULL_OVERLAP_MS).toISOString();
  const queuedAtStart = new Set(db.select({ entityId: outbox.entityId }).from(outbox).all().map((r) => r.entityId));
  let fetched = await source.fetchOwnData(userId, since);
  if (!fetched.ok && fetched.status === 401 && source.refreshSession) {
    // Same as push: renew once and fetch again. A refused renewal signs out in the remote.
    const renewed = await source.refreshSession();
    if (renewed.ok) {
      fetched = await source.fetchOwnData(userId, since);
      if (!fetched.ok && fetched.status === 401) {
        // Still 401 with a renewed session: the server is failing, not the user.
        return { ok: false, code: SYNC_ERRORS.sessionExpired.code, status: 401, retryAfter: fetched.retryAfter ?? null };
      }
    } else {
      fetched = renewed;
    }
  }
  if (!fetched.ok) {
    return { ok: false, code: SYNC_ERRORS.pullFailed.code, status: fetched.status ?? null, retryAfter: fetched.retryAfter ?? null };
  }

  const data = fetched.data;
  const counts: PullResult = { routines: 0, workouts: 0, sets: 0, bodyMeasurements: 0, requeued: 0, claimed: 0, missingExercise: 0 };
  if (!isActive()) return { ok: true, value: counts };

  db.transaction((tx) => {
    let incomplete = false;
    const queued = tx.select({ id: outbox.id, entityId: outbox.entityId, userId: outbox.userId }).from(outbox).all();
    const pendingIds = new Set(queued.map((r) => r.entityId));
    const unowned = queued.filter((r) => r.userId === null);
    const knownExercises = new Set(tx.select({ id: exercises.id }).from(exercises).all().map((r) => r.id));

    const localRoutines = new Set(
      tx.select({ id: routines.id }).from(routines).where(eq(routines.ownerId, userId)).all().map((r) => r.id),
    );
    const localWorkouts = new Map(
      tx.select({ id: workouts.id, endedAt: workouts.endedAt }).from(workouts).where(eq(workouts.userId, userId)).all().map((r) => [r.id, r]),
    );
    const localWorkoutExercises = new Map(
      tx
        .select({ id: workoutExercises.id, workoutId: workoutExercises.workoutId })
        .from(workoutExercises)
        .innerJoin(workouts, eq(workouts.id, workoutExercises.workoutId))
        .where(eq(workouts.userId, userId))
        .all()
        .map((r) => [r.id, r]),
    );
    const localSets = new Map(
      tx.select({ id: sets.id, workoutExerciseId: sets.workoutExerciseId }).from(sets).all().map((r) => [r.id, r]),
    );
    const localBodyMeasurements = new Set(
      tx.select({ id: bodyMeasurements.id }).from(bodyMeasurements).where(eq(bodyMeasurements.userId, userId)).all().map((r) => r.id),
    );

    /** Rows stored here, so a child is applied only under a parent that exists. */
    const presentIds: Record<SyncedEntity, Set<string>> = {
      'workouts.exercises': new Set(),
      'workouts.routines': new Set(localRoutines),
      'workouts.routine_exercises': new Set(),
      'workouts.workouts': new Set(localWorkouts.keys()),
      'workouts.workout_exercises': new Set(localWorkoutExercises.keys()),
      'workouts.sets': new Set(),
      'workouts.body_measurements': new Set(),
    };
    const remoteIds: Record<SyncedEntity, Set<string>> = {
      'workouts.exercises': new Set(),
      'workouts.routines': new Set(),
      'workouts.routine_exercises': new Set(),
      'workouts.workouts': new Set(),
      'workouts.workout_exercises': new Set(),
      'workouts.sets': new Set(),
      'workouts.body_measurements': new Set(),
    };

    /** This user's rows, here or in the answer, also those deleted here: tells whose an old delete is. */
    const ownIds: Record<SyncedEntity, Set<string>> = {
      'workouts.exercises': new Set(),
      'workouts.routines': new Set(localRoutines),
      'workouts.routine_exercises': new Set(),
      'workouts.workouts': new Set(localWorkouts.keys()),
      'workouts.workout_exercises': new Set(localWorkoutExercises.keys()),
      'workouts.sets': new Set(),
      'workouts.body_measurements': new Set(),
    };
    const ownRemoteIds = new Set<string>();

    for (const entity of SYNCED_ENTITIES) {
      const def = ENTITIES[entity];
      for (const raw of data[def.snapshotKey]) {
        const row = fromRemoteRow(entity, raw);
        if (!row) continue;
        if (def.ownerField && row[def.ownerField] !== userId) continue;
        if (def.parent && !ownIds[def.parent.entity].has(String(row[def.parent.field]))) continue;
        ownIds[entity].add(row.id);
        ownRemoteIds.add(row.id);
        if (def.parent && !presentIds[def.parent.entity].has(String(row[def.parent.field]))) continue;
        if (def.exerciseField && !knownExercises.has(String(row[def.exerciseField]))) {
          incomplete = true; // An own row this phone cannot store yet: pull it again next time.
          counts.missingExercise++;
          continue;
        }
        remoteIds[entity].add(row.id);
        if (pendingIds.has(row.id)) continue;
        if (queuedAtStart.has(row.id)) {
          incomplete = true; // Sent while this answer was on its way, so the answer may be older: pull it again.
          continue;
        }
        upsertLocalRow(tx, entity, row);
        presentIds[entity].add(row.id);
        if (entity === 'workouts.exercises') knownExercises.add(row.id); // Before the rows that use it.
        if (def.countKey) counts[def.countKey]++;
      }
    }

    // Changes from before the outbox knew its user: the server shows the row is this user's. A set
    // counts also when its exercise is deleted here, so its own delete does not stay behind (#169).
    for (const r of unowned) {
      if (!ownRemoteIds.has(r.entityId)) continue;
      tx.update(outbox).set({ userId }).where(eq(outbox.id, r.id)).run();
      counts.claimed++;
    }
    if (since === null && unowned.length > 0) {
      tx.insert(appMeta).values({ key: claimedKey(userId), value: '1' }).onConflictDoNothing().run();
    }

    const tombstoned = Object.fromEntries(TOMBSTONE_KINDS.map((kind) => [kind, new Set<string>()])) as Record<
      TombstoneKind,
      Set<string>
    >;
    for (const raw of data.tombstones) {
      const id = raw.entity_id === null || raw.entity_id === undefined ? null : String(raw.entity_id);
      const kind = TOMBSTONE_KINDS.find((k) => k === raw.kind);
      if (id && kind) tombstoned[kind].add(id);
    }

    // Exercises and sets removed on another phone (#64). Before whole workouts, so
    // a workout queued again below does not bring back a set that was removed.
    const removed = removeTombstonedChildren(tx, {
      userId,
      restoredExercises: restoredAfterTombstone(data),
      tombstoned,
      remoteIds,
      pendingIds,
      queuedAtStart,
      deps: { newId, now: () => new Date(now()) },
    });
    counts.requeued += removed.requeued;
    if (removed.deferred) incomplete = true;

    // Apply deletions made on another device: remove local workouts the server marked as
    // deleted, unless they have pending local changes or are active with ticked sets.
    const workoutsWithPendingChildren = new Set<string>();
    const workoutsSentMeanwhile = new Set<string>();
    for (const we of localWorkoutExercises.values()) {
      if (pendingIds.has(we.id)) workoutsWithPendingChildren.add(we.workoutId);
      if (queuedAtStart.has(we.id)) workoutsSentMeanwhile.add(we.workoutId);
    }
    for (const s of localSets.values()) {
      const we = localWorkoutExercises.get(s.workoutExerciseId);
      if (we && pendingIds.has(s.id)) workoutsWithPendingChildren.add(we.workoutId);
      if (we && queuedAtStart.has(s.id)) workoutsSentMeanwhile.add(we.workoutId);
    }
    for (const w of localWorkouts.values()) {
      if (!tombstoned.workout.has(w.id) || remoteIds['workouts.workouts'].has(w.id)) continue;
      const active = w.endedAt === null;
      if (pendingIds.has(w.id) || workoutsWithPendingChildren.has(w.id) || (active && hasTickedSet(tx, w.id))) {
        // Deleted on another phone, but edited here or active here with ticked sets (#242):
        // this phone wins. The server no longer has the workout, so pushing only
        // the edited rows would be refused forever. Queue the whole workout
        // again; the insert clears the tombstone. The other phone may not have seen the sets.
        const routineGone = (id: string) => tombstoned.routine.has(id) && !remoteIds['workouts.routines'].has(id);
        requeueWorkout(tx, w.id, new Date(now()), newId, routineGone);
        counts.requeued++;
        continue;
      }
      if (active && (queuedAtStart.has(w.id) || workoutsSentMeanwhile.has(w.id))) {
        incomplete = true; // Sent while this answer was on its way: ask again before the active workout goes.
        continue;
      }
      // An active workout with nothing ticked was discarded on the other phone (#384).
      tx.delete(workouts).where(eq(workouts.id, w.id)).run();
    }

    // Same for routines. Their workouts lose the link first, also when the routine is already gone
    // here (deleted by an earlier pull). A routine with its own change waiting comes back, so it keeps them.
    const linkGone = (id: string) =>
      tombstoned.routine.has(id) && !remoteIds['workouts.routines'].has(id) && !pendingIds.has(id);
    counts.requeued += detachWorkouts(tx, userId, linkGone);
    for (const routineId of localRoutines) {
      if (!tombstoned.routine.has(routineId) || remoteIds['workouts.routines'].has(routineId) || pendingIds.has(routineId)) continue;
      const hasPendingChild = tx
        .select({ id: routineExercises.id })
        .from(routineExercises)
        .where(eq(routineExercises.routineId, routineId))
        .all()
        .some((re) => pendingIds.has(re.id));
      if (!hasPendingChild) tx.delete(routines).where(eq(routines.id, routineId)).run();
    }

    // Same for body measurements: delete locally unless pending in outbox or re-present in snapshot.
    for (const measurementId of localBodyMeasurements) {
      if (
        !tombstoned.body_measurement.has(measurementId) ||
        remoteIds['workouts.body_measurements'].has(measurementId) ||
        pendingIds.has(measurementId)
      ) {
        continue;
      }
      tx.delete(bodyMeasurements).where(eq(bodyMeasurements.id, measurementId)).run();
    }

    // Next time, ask only for what changed after the newest change in this answer.
    if (incomplete) return;
    const newest = newestServerTime(data, since !== null);
    if (newest !== null && (cursor === null || newest > cursor.at)) {
      writePullCursor(tx, userId, { at: newest, settled: false, seenAt: now() });
    } else if (cursor && !cursor.settled && now() - cursor.seenAt >= SETTLE_AFTER_MS) {
      writePullCursor(tx, userId, { ...cursor, settled: true });
    }
  });

  return { ok: true, value: counts };
}

type Tx = Parameters<Parameters<AppDb['transaction']>[0]>[0];

function hasTickedSet(tx: Tx, workoutId: string): boolean {
  const ticked = tx
    .select({ id: sets.id })
    .from(sets)
    .innerJoin(workoutExercises, eq(workoutExercises.id, sets.workoutExerciseId))
    .where(and(eq(workoutExercises.workoutId, workoutId), isNotNull(sets.completedAt)))
    .limit(1)
    .get();
  return ticked !== undefined;
}

/**
 * Clears the link from the user's workouts to routines deleted on the server, as its
 * `on delete set null` did. An upsert still waiting with the link would be refused forever (#65),
 * so its payload is fixed in place, and it and the workout's exercises and sets, refused
 * because the workout was, are due again. A workout with nothing waiting only changes
 * here: the server already cleared its link. Returns how many waiting workouts were fixed.
 */
function detachWorkouts(tx: Tx, userId: string, routineGone: (routineId: string) => boolean): number {
  const linked = tx
    .select({ id: workouts.id, routineId: workouts.routineId })
    .from(workouts)
    .where(and(eq(workouts.userId, userId), isNotNull(workouts.routineId)))
    .all()
    .filter((w) => w.routineId !== null && routineGone(w.routineId));
  const routineIdColumn = remoteColumn('workouts.workouts', 'routineId');
  const due = { attempts: 0, lastError: null, nextRetryAt: null };
  let fixed = 0;
  for (const { id } of linked) {
    tx.update(workouts).set({ routineId: null }).where(eq(workouts.id, id)).run();
    const waiting = tx
      .select({ id: outbox.id, payload: outbox.payload })
      .from(outbox)
      .where(and(eq(outbox.entity, 'workouts.workouts'), eq(outbox.op, 'upsert'), eq(outbox.entityId, id)))
      .all();
    if (waiting.length === 0) continue;
    fixed++;
    for (const row of waiting) {
      const payload = { ...(JSON.parse(row.payload) as Record<string, unknown>), [routineIdColumn]: null };
      tx.update(outbox).set({ payload: JSON.stringify(payload), ...due }).where(eq(outbox.id, row.id)).run();
    }
    const itemIds = tx.select({ id: workoutExercises.id }).from(workoutExercises).where(eq(workoutExercises.workoutId, id));
    const setIds = tx.select({ id: sets.id }).from(sets).where(inArray(sets.workoutExerciseId, itemIds));
    tx.update(outbox)
      .set(due)
      .where(and(gt(outbox.attempts, 0), or(inArray(outbox.entityId, itemIds), inArray(outbox.entityId, setIds))))
      .run();
  }
  return fixed;
}

/**
 * Queues a local workout with all its exercises and sets as upserts, using the
 * shared entity mapping in `entities.ts`. Rows already waiting keep their place
 * and get this payload (see `enqueue`); push sends parents first.
 */
function requeueWorkout(
  tx: Tx,
  workoutId: string,
  createdAt: Date,
  newId: () => string,
  routineGone: (routineId: string) => boolean,
): void {
  const deps = { newId, now: () => createdAt };

  const found = tx.select().from(workouts).where(eq(workouts.id, workoutId)).get();
  if (!found) return;
  // A routine deleted on the server too would make the insert fail its foreign key
  // forever. Detach it, as the server's `on delete set null` did.
  let w = found;
  if (w.routineId !== null && routineGone(w.routineId)) {
    w = { ...w, routineId: null };
    tx.update(workouts).set({ routineId: null }).where(eq(workouts.id, w.id)).run();
  }
  queueUpsert(tx, deps, 'workouts.workouts', w);
  if (w.endedAt !== null) queueWorkoutCompletedPublish(tx, w.id);

  const wes = tx.select().from(workoutExercises).where(eq(workoutExercises.workoutId, workoutId)).all();
  for (const we of wes) queueUpsert(tx, deps, 'workouts.workout_exercises', we);
  if (wes.length === 0) return;

  const rows = tx.select().from(sets).where(inArray(sets.workoutExerciseId, wes.map((we) => we.id))).all();
  for (const s of rows) queueUpsert(tx, deps, 'workouts.sets', s);
}

/**
 * Workout exercises the server stored after their tombstone was written. The tables are read
 * one by one, so an answer can also hold an exercise that was deleted while it was being read.
 */
function restoredAfterTombstone(data: RemoteSnapshot): Set<string> {
  const deletedAt = new Map(data.tombstones.map((t) => [String(t.entity_id), Date.parse(String(t.deleted_at))]));
  const restored = data.workoutExercises.filter((row) => {
    const at = deletedAt.get(String(row.id));
    return at !== undefined && Date.parse(String(row.server_updated_at)) > at;
  });
  return new Set(restored.map((row) => String(row.id)));
}

/**
 * Deletes exercises and sets the server has a tombstone for (#64). Kept:
 * - rows with unsent changes, which come back when they are pushed. A workout exercise
 *   that was edited here, or has an edited set, is queued again with all its sets: the
 *   server deleted those too, and would refuse the set without its exercise;
 * - a workout exercise that is back on the server. Push runs before pull, so an edit of
 *   only the exercise puts it back without the sets that were deleted with it. The server
 *   keeps its tombstone, and the sets missing there are queued. Sets back on the server are
 *   newer than the tombstone, so an answer with the tombstone has them too;
 * - rows under an active workout, and rows sent while the answer was on its way.
 *   Those are `deferred`: the same tombstones must be pulled again.
 */
function removeTombstonedChildren(
  tx: Tx,
  ctx: {
    userId: string;
    /** Workout exercises put back on the server after they were deleted. */
    restoredExercises: Set<string>;
    tombstoned: Record<TombstoneKind, Set<string>>;
    remoteIds: Record<SyncedEntity, Set<string>>;
    pendingIds: Set<string>;
    queuedAtStart: Set<string>;
    deps: { newId: () => string; now: () => Date };
  },
): { requeued: number; deferred: boolean } {
  const { userId, restoredExercises, tombstoned, remoteIds, pendingIds, queuedAtStart, deps } = ctx;
  let requeued = 0;
  let deferred = false;

  for (const id of tombstoned.routine_exercise) {
    if (remoteIds['workouts.routine_exercises'].has(id) || pendingIds.has(id)) continue;
    const own = tx
      .select({ id: routineExercises.id })
      .from(routineExercises)
      .innerJoin(routines, eq(routines.id, routineExercises.routineId))
      .where(and(eq(routineExercises.id, id), eq(routines.ownerId, userId)))
      .get();
    if (!own) continue;
    if (queuedAtStart.has(id)) deferred = true;
    else tx.delete(routineExercises).where(eq(routineExercises.id, id)).run();
  }

  // `endedAt` is read here, after the merge: a workout finished in this answer is no longer active.
  for (const id of tombstoned.set) {
    if (remoteIds['workouts.sets'].has(id) || pendingIds.has(id)) continue;
    const own = tx
      .select({ endedAt: workouts.endedAt })
      .from(sets)
      .innerJoin(workoutExercises, eq(workoutExercises.id, sets.workoutExerciseId))
      .innerJoin(workouts, eq(workouts.id, workoutExercises.workoutId))
      .where(and(eq(sets.id, id), eq(workouts.userId, userId)))
      .get();
    if (!own) continue;
    if (own.endedAt === null || queuedAtStart.has(id)) deferred = true;
    else tx.delete(sets).where(eq(sets.id, id)).run();
  }

  for (const id of tombstoned.workout_exercise) {
    const own = tx
      .select({ row: workoutExercises, endedAt: workouts.endedAt })
      .from(workoutExercises)
      .innerJoin(workouts, eq(workouts.id, workoutExercises.workoutId))
      .where(and(eq(workoutExercises.id, id), eq(workouts.userId, userId)))
      .get();
    if (!own) continue;
    const ownSets = tx.select().from(sets).where(eq(sets.workoutExerciseId, id)).all();
    if (remoteIds['workouts.workout_exercises'].has(id)) {
      // Older than its tombstone: read just before it was deleted. The next pull has only the tombstone.
      if (!restoredExercises.has(id)) continue;
      const missing = ownSets.filter(
        (s) => !remoteIds['workouts.sets'].has(s.id) && !tombstoned.set.has(s.id) && !pendingIds.has(s.id),
      );
      const unsent = missing.filter((s) => !queuedAtStart.has(s.id));
      if (unsent.length < missing.length) deferred = true;
      for (const s of unsent) queueUpsert(tx, deps, 'workouts.sets', s);
      if (unsent.length > 0) requeued++;
      continue;
    }
    const ids = [id, ...ownSets.map((s) => s.id)];
    if (ids.some((x) => pendingIds.has(x))) {
      queueUpsert(tx, deps, 'workouts.workout_exercises', own.row);
      for (const s of ownSets) queueUpsert(tx, deps, 'workouts.sets', s);
      requeued++;
    } else if (own.endedAt === null || ids.some((x) => queuedAtStart.has(x))) {
      deferred = true;
    } else {
      tx.delete(workoutExercises).where(eq(workoutExercises.id, id)).run(); // Its sets cascade.
    }
  }

  return { requeued, deferred };
}
