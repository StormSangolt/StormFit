/** The outbox queue: enqueue changes, read due rows, and classify server errors as retry or rejected. */
import { and, asc, desc, eq, gt, inArray, isNull, lte, max, or } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { outbox, type OutboxRow } from '@/db/schema';

/** A database or an open transaction: anything that can read and write the outbox. */
type Writer = Pick<AppDb, 'select' | 'insert' | 'update'>;

export interface QueuedChange {
  id: string;
  /** The user who made the change; only their session sends it. */
  userId: string;
  entity: string;
  entityId: string;
  op: 'upsert' | 'delete';
  payload: Record<string, unknown>;
  createdAt: Date;
}

/**
 * Queues one change for sync, after everything already queued. Call it in
 * the same transaction as the local write. The order is `seq`: one more than
 * the highest in the queue, so it is fixed even within one millisecond.
 *
 * An upsert whose row already has an upsert waiting (with no delete after it)
 * replaces that one's payload and keeps its place. A row then never has two
 * versions waiting, so an older version can never reach the server after a
 * newer one (#172). Backoff is cleared, since the new version may be fine.
 *
 * A delete of the same row still waiting is due now, so the row does not wait out
 * its backoff: push never sends an upsert before it (see `readSendable`, #169).
 */
export function enqueue(tx: Writer, change: QueuedChange): void {
  if (change.op === 'upsert') {
    // An old change to this row that names no user is this user's too. Give it to them now, so
    // it is sent before this one: a delete claimed later by pull would remove the new row.
    tx.update(outbox)
      .set({ userId: change.userId })
      .where(and(eq(outbox.entity, change.entity), eq(outbox.entityId, change.entityId), isNull(outbox.userId)))
      .run();
    tx.update(outbox)
      .set({ nextRetryAt: null })
      .where(
        and(
          eq(outbox.entity, change.entity),
          eq(outbox.entityId, change.entityId),
          eq(outbox.userId, change.userId),
          eq(outbox.op, 'delete'),
        ),
      )
      .run();
    const latest = tx
      .select({ id: outbox.id, op: outbox.op })
      .from(outbox)
      .where(
        and(
          eq(outbox.entity, change.entity),
          eq(outbox.entityId, change.entityId),
          eq(outbox.userId, change.userId),
        ),
      )
      .orderBy(desc(outbox.seq))
      .get();
    if (latest?.op === 'upsert') {
      tx.update(outbox)
        .set({ payload: JSON.stringify(change.payload), attempts: 0, lastError: null, nextRetryAt: null })
        .where(eq(outbox.id, latest.id))
        .run();
      return;
    }
  }
  const last = tx.select({ seq: max(outbox.seq) }).from(outbox).get()?.seq ?? 0;
  tx.insert(outbox)
    .values({ ...change, payload: JSON.stringify(change.payload), seq: last + 1 })
    .run();
}

/**
 * The whole queue, every user's changes, in the order sync sends it (oldest
 * first, by `seq`). Sync itself reads one user's rows with `readDueOutbox`.
 */
export function readOutbox(db: Pick<AppDb, 'select'>, limit?: number): OutboxRow[] {
  const query = db.select().from(outbox).orderBy(asc(outbox.seq));
  return limit === undefined ? query.all() : query.limit(limit).all();
}

/**
 * The user's queued rows that are ready to send at `now`: never failed (`nextRetryAt` null)
 * or their backoff window has elapsed.
 */
export function readDueOutbox(db: Pick<AppDb, 'select'>, userId: string, now: Date, limit?: number): OutboxRow[] {
  const query = db
    .select()
    .from(outbox)
    .where(and(eq(outbox.userId, userId), or(isNull(outbox.nextRetryAt), lte(outbox.nextRetryAt, now))))
    .orderBy(asc(outbox.seq));
  return limit === undefined ? query.all() : query.limit(limit).all();
}

/**
 * How push treats a failed request, by its HTTP status (#176):
 * - `auth` (401): the session is not accepted. Renew it; the rows are fine.
 * - `transport` (no status, 408, 429, 5xx): the server never judged the rows. Retry later.
 * - `rejected` (any other 4xx, including 403 from RLS): the server refused the rows themselves.
 */
export type SyncFailureKind = 'auth' | 'transport' | 'rejected';

export function classifySyncError(status: number | null | undefined): SyncFailureKind {
  if (status === null || status === undefined || status <= 0) return 'transport';
  if (status === 401) return 'auth';
  if (status === 408 || status === 429 || status >= 500) return 'transport';
  if (status >= 400) return 'rejected';
  return 'transport';
}

const REJECTED_PREFIX = /^REJECTED( \d{3})?: /;

/**
 * The `lastError` stored for a row the server rejected. Only rejections are
 * stored: network and auth failures leave the row as it was, so a rejection
 * is never hidden by a later network error.
 */
export function rejectionError(status: number | null, message: string): string {
  return `REJECTED${status ? ` ${status}` : ''}: ${message}`.slice(0, 500);
}

/** True when `lastError` records a server rejection (written by `rejectionError`). */
export function isRejectionError(lastError: string | null): boolean {
  return lastError !== null && REJECTED_PREFIX.test(lastError);
}

/** Clears backoff on the user's failed rows so a manual retry tries them right away. */
export function resetFailedOutbox(db: Pick<AppDb, 'update'>, userId: string): void {
  db.update(outbox)
    .set({ nextRetryAt: null })
    .where(and(eq(outbox.userId, userId), gt(outbox.attempts, 0)))
    .run();
}

/**
 * Clears backoff on the user's failed rows the server did not reject, e.g. when the app
 * returns to the foreground. Push no longer marks network failures, so these
 * are rows marked by an older version of the app.
 */
export function resetTransportFailedOutbox(db: Pick<AppDb, 'select' | 'update'>, userId: string): void {
  const rows = db
    .select({ id: outbox.id, lastError: outbox.lastError })
    .from(outbox)
    .where(and(eq(outbox.userId, userId), gt(outbox.attempts, 0)))
    .all();
  const ids = rows.filter((r) => !isRejectionError(r.lastError)).map((r) => r.id);
  for (let i = 0; i < ids.length; i += 500) {
    db.update(outbox).set({ nextRetryAt: null }).where(inArray(outbox.id, ids.slice(i, i + 500))).run();
  }
}
