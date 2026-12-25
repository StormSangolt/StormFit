/** Sends outbox rows to the server in order, in batches, with backoff on failure. */
import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { outbox, sets, workoutExercises, type OutboxRow } from '@/db/schema';

import { ENTITIES, isSyncedEntity, remoteColumn, SYNCED_ENTITIES } from './entities';
import { SYNC_ERRORS } from './errors';
import { classifySyncError, readDueOutbox, rejectionError } from './outbox';
import { prunePendingPublishes, readOwnPendingPublishes, removePendingPublishes } from './pendingPublishes';
import { hasClaimedOldChanges } from './pull';

/** A failed request. `status` is the HTTP status, or null/absent when the server never answered. */
export interface RemoteFailure {
  ok: false;
  message: string;
  status?: number | null;
  /** The `Retry-After` header of the failed answer, when the server sent one. */
  retryAfter?: string | null;
  /** The server has no such endpoint yet (migration not deployed): keep the work and try later without failing sync. */
  notDeployed?: boolean;
}

export type RemoteResult = { ok: true } | RemoteFailure;

/**
 * The server side of sync. Payloads are already in the remote (Postgres) shape.
 * Both calls are idempotent: upsert on the row's own UUID, delete by id.
 */
export interface RemoteStore {
  upsert(entity: string, rows: Record<string, unknown>[]): Promise<RemoteResult>;
  remove(entity: string, ids: string[]): Promise<RemoteResult>;
  /** Publishes `workout.completed.v1` for finished workouts that are new or changed, once their rows have synced (#37, #12). */
  publishCompletedWorkouts?(workoutIds: string[]): Promise<RemoteResult>;
  /**
   * Renews the session after a 401. When the server refuses the renewal, it
   * signs out on this phone, so the app shows the sign-in screen.
   */
  refreshSession?(): Promise<RemoteResult>;
}

/**
 * Drops queued upserts whose row no longer exists locally (already deleted in
 * SQLite, e.g. a workout or set discarded before sync). Pushing those after the
 * parent delete would fail with Postgres RLS/FK 403 forever.
 */
function pruneStaleUpserts(db: AppDb): void {
  const queued = db
    .select({ id: outbox.id, entity: outbox.entity, entityId: outbox.entityId })
    .from(outbox)
    .where(eq(outbox.op, 'upsert'))
    .all();
  if (queued.length === 0) return;

  const byEntity = new Map<string, typeof queued>();
  for (const row of queued) {
    const list = byEntity.get(row.entity);
    if (list) list.push(row);
    else byEntity.set(row.entity, [row]);
  }

  const staleIds: string[] = [];
  for (const [entity, rows] of byEntity) {
    if (!isSyncedEntity(entity)) continue;
    const local = ENTITIES[entity];
    const ids = [...new Set(rows.map((r) => r.entityId))];
    const live = new Set<string>();
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      for (const found of db.select({ id: local.idColumn }).from(local.table).where(inArray(local.idColumn, chunk)).all()) {
        live.add(String(found.id));
      }
    }
    for (const r of rows) {
      if (!live.has(r.entityId)) staleIds.push(r.id);
    }
  }

  for (let i = 0; i < staleIds.length; i += 500) {
    db.delete(outbox).where(inArray(outbox.id, staleIds.slice(i, i + 500))).run();
  }
}

/**
 * Merges upserts of the same row that are waiting one after another (no
 * delete in between) into the first one, with the newest payload. `enqueue`
 * already does this for new writes; this handles queues written before it
 * (#172), so an older version can never be sent after a newer one.
 */
function collapseQueuedUpserts(db: AppDb): void {
  const rows = db
    .select({ id: outbox.id, userId: outbox.userId, entity: outbox.entity, entityId: outbox.entityId, op: outbox.op })
    .from(outbox)
    .orderBy(asc(outbox.seq))
    .all();
  const open = new Map<string, string>(); // user + entity + id -> outbox row that holds its waiting upsert
  const merges: { keep: string; drop: string }[] = [];
  for (const row of rows) {
    const key = `${row.userId ?? ''}:${row.entity}:${row.entityId}`;
    if (row.op === 'delete') {
      open.delete(key);
      continue;
    }
    const keep = open.get(key);
    if (keep) merges.push({ keep, drop: row.id });
    else open.set(key, row.id);
  }
  if (merges.length === 0) return;
  db.transaction((tx) => {
    for (const m of merges) {
      // Merges run in queue order, so the last one leaves the newest payload.
      const payload = tx.select({ payload: outbox.payload }).from(outbox).where(eq(outbox.id, m.drop)).get()!.payload;
      tx.update(outbox)
        .set({ payload, attempts: 0, lastError: null, nextRetryAt: null })
        .where(eq(outbox.id, m.keep))
        .run();
      tx.delete(outbox).where(eq(outbox.id, m.drop)).run();
    }
  });
}

/**
 * Removes rows the server now has. A row whose payload changed while it was
 * being sent (a newer version merged in by `enqueue`) stays, so it is sent too.
 */
function removeSent(db: AppDb, rows: OutboxRow[]): number {
  return db.transaction((tx) => {
    let removed = 0;
    for (const row of rows) {
      removed += tx
        .delete(outbox)
        .where(and(eq(outbox.id, row.id), eq(outbox.payload, row.payload)))
        .returning({ id: outbox.id })
        .all().length;
    }
    return removed;
  });
}

/** Initial backoff after a failed sync attempt (15 s). */
export const BASE_RETRY_MS = 15_000;
/** Cap for exponential backoff (15 min). */
export const MAX_RETRY_MS = 15 * 60_000;

/**
 * Exponential backoff for failed outbox rows: 15 s, 30 s, 60 s, 120 s, … up to 15 min.
 */
export function retryDelayMs(attempts: number): number {
  if (attempts <= 0) return 0;
  return Math.min(BASE_RETRY_MS * 2 ** (attempts - 1), MAX_RETRY_MS);
}

export interface PushResult {
  /** Outbox rows sent and removed. */
  pushed: number;
  /** Set when at least one row or batch failed; failing rows stay queued with backoff. */
  failedCode?: string;
  /** HTTP status of the failure that stopped the round, or null when the server never answered. */
  status?: number | null;
  /** True when the round stopped because there was no network answer (offline). */
  offline?: boolean;
  /**
   * Set when the round stopped because the server failed without judging the
   * rows: 408, 429 or 5xx, or a 401 that stayed after renewing the session.
   * Not set when there was no answer at all (offline). See `serverHealth.ts`.
   */
  server?: { retryAfter: string | null };
}

/** How many queued rows one round reads; with grouping, a round is at most a few requests. */
const WINDOW = 500;
/** Rows per delete request: the ids are part of the address, which servers refuse when it gets too long. */
const MAX_DELETES = 100;

type Batch = { entity: string; op: 'upsert' | 'delete'; rows: OutboxRow[] };

/**
 * Splits the start of the queue into batches. Upserts up to the first delete
 * are grouped per table and sent parents first: they are full-row snapshots
 * on client UUIDs, so their order within the window does not matter beyond
 * foreign keys. A delete is sent on its own place in the queue, together with
 * the deletes right after it on the same table, at most `MAX_DELETES`; the round loop takes
 * the rest, so `isActive` is asked and sent rows are removed between the requests.
 */
export function planBatches(rows: OutboxRow[]): Batch[] {
  const first = rows[0];
  if (!first) return [];
  if (first.op === 'delete') {
    const end = rows.findIndex((r) => r.op !== 'delete' || r.entity !== first.entity);
    return [{ entity: first.entity, op: 'delete', rows: rows.slice(0, Math.min(end === -1 ? rows.length : end, MAX_DELETES)) }];
  }
  const end = rows.findIndex((r) => r.op !== 'upsert');
  const upserts = end === -1 ? rows : rows.slice(0, end);
  const entities = [...new Set(upserts.map((r) => r.entity))].sort((a, b) => rank(a) - rank(b));
  return entities.map((entity) => ({ entity, op: 'upsert', rows: upserts.filter((r) => r.entity === entity) }));
}

const rank = (entity: string) => {
  const i = (SYNCED_ENTITIES as readonly string[]).indexOf(entity);
  return i === -1 ? SYNCED_ENTITIES.length : i;
};

const rowKey = (entity: string, id: string) => `${entity}:${id}`;

/**
 * The next due rows to send, without upserts that must wait for a delete (#169). A delete
 * the server refused waits in backoff; if the same row was written again meanwhile, sending
 * the new row first would let the delete remove it later. Its exercises and sets wait too,
 * since the server deletes them with their parent.
 */
function readSendable(db: AppDb, userId: string, now: Date, skipped: ReadonlySet<string>): OutboxRow[] {
  const isWaiting = (r: { id: string; nextRetryAt: Date | null }) =>
    skipped.has(r.id) || (r.nextRetryAt !== null && r.nextRetryAt.getTime() > now.getTime());
  const held = new Set(
    db
      .select({ id: outbox.id, entity: outbox.entity, entityId: outbox.entityId, nextRetryAt: outbox.nextRetryAt })
      .from(outbox)
      .where(and(eq(outbox.userId, userId), eq(outbox.op, 'delete')))
      .all()
      .filter(isWaiting)
      .map((r) => rowKey(r.entity, r.entityId)),
  );
  if (held.size === 0) return readDueOutbox(db, userId, now, WINDOW).filter((r) => !skipped.has(r.id));

  // Parents first, so a held workout holds its exercises, and they hold their sets.
  for (const entity of SYNCED_ENTITIES) {
    const { parent } = ENTITIES[entity];
    if (!parent) continue;
    const parentColumn = remoteColumn(entity, parent.field);
    const upserts = db
      .select({ entityId: outbox.entityId, payload: outbox.payload })
      .from(outbox)
      .where(and(eq(outbox.userId, userId), eq(outbox.op, 'upsert'), eq(outbox.entity, entity)))
      .all();
    for (const r of upserts) {
      const parentId = (JSON.parse(r.payload) as Record<string, unknown>)[parentColumn];
      if (held.has(rowKey(parent.entity, String(parentId)))) held.add(rowKey(entity, r.entityId));
    }
  }
  // Filtered before the window is cut, so held rows never fill it and block the rest.
  return readDueOutbox(db, userId, now)
    .filter((r) => !skipped.has(r.id) && !(r.op === 'upsert' && held.has(rowKey(r.entity, r.entityId))))
    .slice(0, WINDOW);
}

/** The newest payload per entity id: Postgres refuses one upsert that touches a row twice. */
function latestPayloads(rows: OutboxRow[]): Record<string, unknown>[] {
  const byId = new Map<string, Record<string, unknown>>();
  for (const row of rows) byId.set(row.entityId, JSON.parse(row.payload) as Record<string, unknown>);
  return [...byId.values()];
}

function groupByEntityId(rows: OutboxRow[]): OutboxRow[][] {
  const byId = new Map<string, OutboxRow[]>();
  for (const row of rows) {
    const list = byId.get(row.entityId);
    if (list) list.push(row);
    else byId.set(row.entityId, [row]);
  }
  return [...byId.values()];
}

/** Marks rows the server rejected: `attempts + 1`, the rejection and backoff. */
function markRejected(db: AppDb, rows: OutboxRow[], status: number | null, message: string, now: Date) {
  const clipped = rejectionError(status, message);
  db.transaction((tx) => {
    for (const row of rows) {
      const nextAttempts = row.attempts + 1;
      const nextRetryAt = new Date(now.getTime() + retryDelayMs(nextAttempts));
      // A newer version merged in meanwhile was never tried: leave it due.
      tx.update(outbox)
        .set({ attempts: nextAttempts, lastError: clipped, nextRetryAt })
        .where(and(eq(outbox.id, row.id), eq(outbox.payload, row.payload)))
        .run();
    }
  });
}

/**
 * True when a workout still has unsent writes (upsert or delete) in the outbox,
 * so `publish_workouts_completed` must wait until its exercises and sets have
 * reached the server (#37). Only the user's own rows count: another user's
 * unsent changes on this phone must not hold back the event. A delete that names
 * no user may be this user's until a pull has looked for its owner (#169).
 */
function hasPendingWorkoutWrites(db: AppDb, userId: string, workoutId: string): boolean {
  const mayBeOwn = hasClaimedOldChanges(db, userId)
    ? eq(outbox.userId, userId)
    : or(eq(outbox.userId, userId), isNull(outbox.userId));
  const pendingChildDelete = db
    .select({ id: outbox.id })
    .from(outbox)
    .where(
      and(
        mayBeOwn,
        eq(outbox.op, 'delete'),
        inArray(outbox.entity, ['workouts.workout_exercises', 'workouts.sets']),
      ),
    )
    .limit(1)
    .get();
  if (pendingChildDelete) return true;

  const itemIds = db
    .select({ id: workoutExercises.id })
    .from(workoutExercises)
    .where(eq(workoutExercises.workoutId, workoutId))
    .all()
    .map((r) => r.id);
  const setIds = itemIds.length
    ? db
        .select({ id: sets.id })
        .from(sets)
        .where(inArray(sets.workoutExerciseId, itemIds))
        .all()
        .map((r) => r.id)
    : [];
  const ids = [workoutId, ...itemIds, ...setIds];
  for (let i = 0; i < ids.length; i += 500) {
    const pending = db
      .select({ id: outbox.id })
      .from(outbox)
      .where(and(eq(outbox.userId, userId), inArray(outbox.entityId, ids.slice(i, i + 500))))
      .limit(1)
      .get();
    if (pending) return true;
  }
  return false;
}

async function sendBatch(remote: RemoteStore, batch: Batch) {
  return batch.op === 'upsert'
    ? remote.upsert(batch.entity, latestPayloads(batch.rows))
    : remote.remove(batch.entity, [...new Set(batch.rows.map((r) => r.entityId))]);
}

/**
 * Sends the user's due outbox rows to the server, oldest first, and removes each row once
 * the server has it. What happens on failure depends on the HTTP status (#176):
 * - The server rejected the rows (4xx, also 403 from RLS): a batch with several
 *   rows is retried one entity at a time, so one bad row does not block the
 *   rest. Rejected rows get `attempts + 1`, the rejection in `lastError` and
 *   exponential `nextRetryAt`.
 * - No answer, 408, 429 or 5xx: the round stops and the rows are left as they
 *   are, so they are not shown as rejected. The next round tries again.
 * - 401: the session is renewed once and the round goes on. If renewal fails,
 *   the round stops with `sessionExpired`; the rows stay untouched.
 * An upsert waits while a delete of the same row, or of its parent, is in backoff
 * (see `readSendable`).
 * A stop caused by the server (not by missing network) sets `server`, so the
 * caller can pause before the next round (#235).
 *
 * `userId` must be the signed-in user: rows other users left on this phone stay
 * queued until they sign in again. `isActive` is asked before every request, so
 * a round that is still running after a sign-out sends nothing as the next user.
 */
export async function pushOutbox(
  db: AppDb,
  remote: RemoteStore,
  now: () => Date = () => new Date(),
  userId: string,
  isActive: () => boolean = () => true,
): Promise<PushResult> {
  pruneStaleUpserts(db);
  collapseQueuedUpserts(db);
  let pushed = 0;
  let failedCode: string | undefined;
  let failedStatus: number | null | undefined;
  let refreshed = false;
  const skipped = new Set<string>();

  const failureResult = (): PushResult =>
    failedCode
      ? {
          pushed,
          failedCode,
          ...(failedStatus !== undefined ? { status: failedStatus } : {}),
        }
      : { pushed };

  /** Stops the round; marks a server failure when the server answered (offline has no status). */
  const stopped = (code: string, failure: RemoteFailure): PushResult => {
    const answered = failure.status !== null && failure.status !== undefined && failure.status > 0;
    failedStatus ??= answered ? failure.status : null;
    return answered
      ? { pushed, failedCode: code, status: failure.status, server: { retryAfter: failure.retryAfter ?? null } }
      : { pushed, failedCode: code, status: null, offline: true };
  };

  /** Handles a request that failed for a reason other than the rows: returns the result to stop with, or null to go on. */
  const stopFor = async (failure: RemoteFailure): Promise<PushResult | null> => {
    const kind = classifySyncError(failure.status);
    if (kind === 'transport') return stopped(SYNC_ERRORS.pushFailed.code, failure);
    if (kind === 'auth') {
      if (!refreshed && remote.refreshSession) {
        refreshed = true;
        const renewed = await remote.refreshSession();
        if (renewed.ok) return null;
        // A network or server error while renewing is not an expired session.
        if (classifySyncError(renewed.status) === 'transport') return stopped(SYNC_ERRORS.pushFailed.code, renewed);
        // The server refused the renewal: this phone is signed out and shows sign-in.
        return { pushed, failedCode: SYNC_ERRORS.sessionExpired.code, status: renewed.status ?? null };
      }
      // Still 401 with a renewed session: the server is failing, not the user.
      failedStatus ??= failure.status ?? null;
      return { pushed, failedCode: SYNC_ERRORS.sessionExpired.code, status: failure.status ?? null, server: { retryAfter: failure.retryAfter ?? null } };
    }
    return null;
  };

  round: for (;;) {
    const due = readSendable(db, userId, now(), skipped);
    const batches = planBatches(due);
    if (batches.length === 0) break;

    for (const batch of batches) {
      if (!isActive()) return failureResult();
      if (rank(batch.entity) === SYNCED_ENTITIES.length) {
        markRejected(db, batch.rows, null, SYNC_ERRORS.unknownEntity.meaning, now());
        for (const r of batch.rows) skipped.add(r.id);
        failedCode ??= SYNC_ERRORS.unknownEntity.code;
        continue;
      }

      const result = await sendBatch(remote, batch);
      if (result.ok) {
        // Only the rows that were sent: anything queued meanwhile stays.
        pushed += removeSent(db, batch.rows);
        continue;
      }

      if (classifySyncError(result.status) !== 'rejected') {
        const stop = await stopFor(result);
        if (stop) return stop;
        // The session was renewed: read the queue again and resend.
        continue round;
      }

      const groups = groupByEntityId(batch.rows);
      if (groups.length === 1) {
        markRejected(db, batch.rows, result.status ?? null, result.message, now());
        for (const r of batch.rows) skipped.add(r.id);
        failedCode ??= SYNC_ERRORS.pushFailed.code;
        failedStatus ??= result.status ?? null;
        continue;
      }

      // Isolate the bad row(s): good rows in the same batch still go through.
      for (const groupRows of groups) {
        if (!isActive()) return failureResult();
        const single = await sendBatch(remote, { entity: batch.entity, op: batch.op, rows: groupRows });
        if (single.ok) {
          pushed += removeSent(db, groupRows);
        } else if (classifySyncError(single.status) === 'rejected') {
          markRejected(db, groupRows, single.status ?? null, single.message, now());
          for (const r of groupRows) skipped.add(r.id);
          failedCode ??= SYNC_ERRORS.pushFailed.code;
          failedStatus ??= single.status ?? null;
        } else {
          // The network or session failed mid-way: the remaining rows were never judged.
          const stop = await stopFor(single);
          if (stop) return stop;
          continue round;
        }
      }
    }
  }

  /** An edit saved while the call was on its way is not in what was published: that workout stays pending (#12). */
  const removePublished = (ids: readonly string[]) =>
    db.transaction((tx) => removePendingPublishes(tx, ids.filter((id) => !hasPendingWorkoutWrites(db, userId, id))));

  // Publish workout.completed.v1 for the signed-in user's finished or edited workouts whose rows are all synced (#37, #12).
  prunePendingPublishes(db);
  for (;;) {
    if (!isActive()) return failureResult();
    const readyToPublish = readOwnPendingPublishes(db, userId).filter((id) => !hasPendingWorkoutWrites(db, userId, id));
    if (readyToPublish.length === 0) return failureResult();
    if (!remote.publishCompletedWorkouts) {
      db.transaction((tx) => removePendingPublishes(tx, readyToPublish));
      return failureResult();
    }
    const published = await remote.publishCompletedWorkouts(readyToPublish);
    // Before the #37 migration is deployed: keep the pending ids, do not pause or report a failed sync.
    if (!published.ok && published.notDeployed) return failureResult();
    if (published.ok) {
      removePublished(readyToPublish);
      return failureResult();
    }
    if (classifySyncError(published.status) !== 'rejected') {
      const stop = await stopFor(published);
      if (stop) return stop;
      continue;
    }
    if (readyToPublish.length === 1) {
      failedCode ??= SYNC_ERRORS.pushFailed.code;
      failedStatus ??= published.status ?? null;
      return failureResult();
    }
    // Isolate a rejected id so valid finished workouts still publish.
    let renewed = false;
    for (const id of readyToPublish) {
      if (!isActive()) return failureResult();
      const single = await remote.publishCompletedWorkouts([id]);
      if (single.ok) {
        removePublished([id]);
      } else if (classifySyncError(single.status) === 'rejected') {
        failedCode ??= SYNC_ERRORS.pushFailed.code;
        failedStatus ??= single.status ?? null;
      } else {
        const stop = await stopFor(single);
        if (stop) return stop;
        renewed = true;
        break;
      }
    }
    if (renewed) continue;
    return failureResult();
  }
}
