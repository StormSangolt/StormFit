/** Sync status for the UI: stale, rejected and failing rows, per workout card and app-wide. */
import { and, countDistinct, eq, gt, isNotNull, lte, or } from 'drizzle-orm';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import type { AppDb } from '@/db';
import { outbox } from '@/db/schema';
import { dbChanges, DbQueryPausedContext } from '@/db/useDbQuery';

import { isRejectionError, resetFailedOutbox } from './outbox';
import { isServerFailing } from './serverHealth';

/**
 * A change that has waited this long is shown as a problem. Normally sync
 * runs seconds after a write; offline at the gym, it runs when the phone has
 * network again. A day covers a long offline session, the trip home and a
 * phone that was off overnight, so the warning only shows when something is
 * actually stuck and the data exists on this phone alone.
 */
export const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

/** What the UI warns about: the server rejected a change, or it has waited too long. */
export type SyncProblem = 'failed' | 'stale';

export interface OutboxProblemRow {
  entityId: string;
  attempts: number;
  lastError: string | null;
  createdAt: Date;
}

export interface SyncNotice {
  kind: SyncProblem;
  count: number;
}

export interface SyncProblems {
  /** null when everything is fine or just waiting a short while: the UI shows nothing then. */
  notice: SyncNotice | null;
  /** Problem per outbox entity id (workout, exercise or set), for the history cards. */
  byEntity: ReadonlyMap<string, SyncProblem>;
}

const NO_PROBLEMS: SyncProblems = { notice: null, byEntity: new Map() };

/** Same notice and same problem per entity: lets the hook keep the old object so Profile does not re-render. */
function sameProblems(a: SyncProblems, b: SyncProblems): boolean {
  if (a.notice?.kind !== b.notice?.kind || a.notice?.count !== b.notice?.count) return false;
  if (a.byEntity.size !== b.byEntity.size) return false;
  for (const [id, problem] of a.byEntity) if (b.byEntity.get(id) !== problem) return false;
  return true;
}

function keepIfSame(next: SyncProblems): (prev: SyncProblems) => SyncProblems {
  return (prev) => (sameProblems(prev, next) ? prev : next);
}

/** The server rejected the row itself (by HTTP status). A network error is not a rejection: it is retried on its own. */
function isRejected(row: OutboxProblemRow): boolean {
  return row.attempts > 0 && isRejectionError(row.lastError);
}

/**
 * Pure: which rows are problems at `now`, and the one notice to show (failures before waiting).
 * `serverFailing` is the number of changed rows waiting while the server has been failing
 * for over an hour (#235): they are shown as «Synk feilet» too, since retrying is all the user can do.
 */
export function summarizeSyncProblems(rows: readonly OutboxProblemRow[], now: Date, serverFailing = 0): SyncProblems {
  const cutoff = now.getTime() - STALE_AFTER_MS;
  const byEntity = new Map<string, SyncProblem>();
  for (const row of rows) {
    if (isRejected(row)) byEntity.set(row.entityId, 'failed');
    else if (row.createdAt.getTime() <= cutoff && !byEntity.has(row.entityId)) byEntity.set(row.entityId, 'stale');
  }
  // Count changed rows (a set edited five times is one change), not queue entries.
  let failed = 0;
  let stale = 0;
  for (const problem of byEntity.values()) {
    if (problem === 'failed') failed++;
    else stale++;
  }
  if (failed > 0) return { notice: { kind: 'failed', count: failed }, byEntity };
  if (serverFailing > 0) return { notice: { kind: 'failed', count: serverFailing }, byEntity };
  if (stale > 0) return { notice: { kind: 'stale', count: stale }, byEntity };
  return NO_PROBLEMS;
}

/** Pure: the problem to show on one workout card, given the ids of its workout, exercises and sets. */
export function workoutSyncProblem(
  entityIds: readonly string[],
  byEntity: ReadonlyMap<string, SyncProblem>,
): SyncProblem | undefined {
  if (byEntity.size === 0) return undefined;
  let result: SyncProblem | undefined;
  for (const id of entityIds) {
    const problem = byEntity.get(id);
    if (problem === 'failed') return 'failed';
    if (problem) result = problem;
  }
  return result;
}

/**
 * Reads only the user's rows that may be problems: old enough to be stale, or with an
 * error. Normally none, so this stays cheap however long the queue gets.
 */
export function readOutboxProblems(db: Pick<AppDb, 'select'>, userId: string, now: Date): OutboxProblemRow[] {
  return db
    .select({ entityId: outbox.entityId, attempts: outbox.attempts, lastError: outbox.lastError, createdAt: outbox.createdAt })
    .from(outbox)
    .where(
      and(
        eq(outbox.userId, userId),
        or(
          lte(outbox.createdAt, new Date(now.getTime() - STALE_AFTER_MS)),
          and(gt(outbox.attempts, 0), isNotNull(outbox.lastError)),
        ),
      ),
    )
    .all();
}

/** The user's changed rows waiting in the queue (a set edited five times is one). */
function countWaiting(db: Pick<AppDb, 'select'>, userId: string): number {
  return db.select({ n: countDistinct(outbox.entityId) }).from(outbox).where(eq(outbox.userId, userId)).get()?.n ?? 0;
}

/** When the server started failing (ms), kept by `useOutboxSync`; null while it answers fine. */
let serverFailingSince: number | null = null;

/** Called by `useOutboxSync` after each round. Notifies the UI only when the value changes. */
export function setServerFailingSince(since: number | null): void {
  if (since === serverFailingSince) return;
  serverFailingSince = since;
  notifySyncStatus();
}

/** Rows to show as failed because the server has been failing for over an hour, else 0. */
export function serverFailingCount(db: Pick<AppDb, 'select'>, userId: string, now: Date): number {
  return isServerFailing({ failingSince: serverFailingSince }, now.getTime()) ? countWaiting(db, userId) : 0;
}

const statusListeners = new Set<() => void>();
const triggerListeners = new Set<() => void>();

/** Subscribes to sync completion/failure notifications (outbox writes are ignored by dbChanges). */
export function subscribeSyncStatus(listener: () => void): () => void {
  statusListeners.add(listener);
  return () => void statusListeners.delete(listener);
}

/** Notifies UI listeners that outbox status changed after a push/pull round. */
export function notifySyncStatus(): void {
  for (const listener of [...statusListeners]) listener();
}

/** Subscribes `useOutboxSync` to manual retry requests from the UI. */
export function subscribeSyncTrigger(listener: () => void): () => void {
  triggerListeners.add(listener);
  return () => void triggerListeners.delete(listener);
}

/** Resets backoff on the user's failed outbox rows and requests an immediate sync run. */
export function requestSyncNow(db: Pick<AppDb, 'update'>, userId: string): void {
  resetFailedOutbox(db, userId);
  for (const listener of [...triggerListeners]) listener();
  notifySyncStatus();
}

/**
 * Sync problems for the UI, for the signed-in user's own changes (`userId`
 * undefined: signed out or offline build, nothing is shown). Refreshes after local writes and after each sync
 * round. The hook has no timer of its own: a change becomes stale on time
 * because `useOutboxSync` runs, and notifies, every minute while the app is open.
 * While the screen is hidden (`PauseWhenHidden`) it reads nothing and
 * catches up once when it shows again.
 */
export function useSyncStatus(
  db: AppDb,
  userId: string | undefined,
  now: () => Date = () => new Date(),
): SyncProblems & { retry: () => void } {
  const paused = useContext(DbQueryPausedContext);
  // Hidden on mount: nothing is read until the screen shows.
  const needsRefresh = useRef(paused);
  const read = () => {
    if (!userId) return NO_PROBLEMS;
    const at = now();
    return summarizeSyncProblems(readOutboxProblems(db, userId, at), at, serverFailingCount(db, userId, at));
  };
  const [problems, setProblems] = useState(() => (paused ? NO_PROBLEMS : read()));
  const readRef = useRef(read);
  const pausedRef = useRef(paused);
  const firstRun = useRef(true);
  useEffect(() => {
    readRef.current = read;
    pausedRef.current = paused;
  });

  useEffect(() => {
    const refresh = () => {
      if (pausedRef.current) {
        needsRefresh.current = true;
        return;
      }
      needsRefresh.current = false;
      setProblems(keepIfSame(readRef.current()));
    };
    // The initial state already read once; re-read only when `db` or `userId` changes.
    if (firstRun.current) firstRun.current = false;
    else refresh();
    if (!userId) return;
    const unsubDb = dbChanges().subscribe(refresh);
    const unsubSync = subscribeSyncStatus(refresh);
    return () => {
      unsubDb();
      unsubSync();
    };
  }, [db, userId]);

  useEffect(() => {
    if (paused || !needsRefresh.current) return;
    needsRefresh.current = false;
    setProblems(keepIfSame(readRef.current()));
  }, [paused]);

  const retry = useCallback(() => {
    if (!userId) return;
    requestSyncNow(db, userId);
  }, [db, userId]);

  return useMemo(() => ({ ...problems, retry }), [problems, retry]);
}
