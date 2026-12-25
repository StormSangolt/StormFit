/** Finished workouts waiting to publish `workout.completed.v1` once their rows have synced, kept in app_meta. */
import { and, eq, inArray, isNotNull } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { appMeta, workouts } from '@/db/schema';

type Reader = Pick<AppDb, 'select'>;
type Writer = Pick<AppDb, 'select' | 'insert' | 'delete'>;

const PENDING_PUBLISH_KEY = 'pending_completed_publishes';

/**
 * Finished workout ids waiting for `workouts.publish_workouts_completed` (#37).
 * Kept in `app_meta` rather than `outbox` so multi-workout upsert batching stays
 * intact and outbox problem counts stay tied to unsynced user data.
 */
export function readPendingPublishes(db: Reader): string[] {
  const raw = db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, PENDING_PUBLISH_KEY)).get()?.value;
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((v): v is string => typeof v === 'string' && v.length > 0))];
  } catch {
    return [];
  }
}

function writePendingPublishes(tx: Writer, ids: readonly string[]): void {
  const unique = [...new Set(ids)];
  if (unique.length === 0) {
    tx.delete(appMeta).where(eq(appMeta.key, PENDING_PUBLISH_KEY)).run();
    return;
  }
  const value = JSON.stringify(unique);
  tx.insert(appMeta)
    .values({ key: PENDING_PUBLISH_KEY, value })
    .onConflictDoUpdate({ target: appMeta.key, set: { value } })
    .run();
}

/** Marks a finished or edited workout to be published via `workout.completed.v1` after its rows sync; the server skips an unchanged one. */
export function queueWorkoutCompletedPublish(tx: Writer, workoutId: string): void {
  const current = readPendingPublishes(tx);
  if (current.includes(workoutId)) return;
  writePendingPublishes(tx, [...current, workoutId]);
}

/** Drops a workout from the pending publish list (e.g. deleted before syncing, or already published). */
export function removePendingPublishes(tx: Writer, workoutIds: readonly string[]): void {
  if (workoutIds.length === 0) return;
  const drop = new Set(workoutIds);
  const current = readPendingPublishes(tx);
  const next = current.filter((id) => !drop.has(id));
  if (next.length !== current.length) writePendingPublishes(tx, next);
}

/** Follows workouts that got new ids (see `adoptLocalUser`). */
export function renamePendingPublishes(tx: Writer, newIds: ReadonlyMap<string, string>): void {
  const current = readPendingPublishes(tx);
  if (current.some((id) => newIds.has(id))) writePendingPublishes(tx, current.map((id) => newIds.get(id) ?? id));
}

/** Drops pending publishes for workouts that no longer exist locally or are not finished. */
export function prunePendingPublishes(db: AppDb): void {
  const current = readPendingPublishes(db);
  if (current.length === 0) return;
  const finished = new Set<string>();
  for (let i = 0; i < current.length; i += 500) {
    const chunk = current.slice(i, i + 500);
    for (const row of db
      .select({ id: workouts.id })
      .from(workouts)
      .where(and(inArray(workouts.id, chunk), isNotNull(workouts.endedAt)))
      .all()) {
      finished.add(row.id);
    }
  }
  const stale = current.filter((id) => !finished.has(id));
  if (stale.length > 0) db.transaction((tx) => removePendingPublishes(tx, stale));
}

/** Pending publish ids owned by `userId`. */
export function readOwnPendingPublishes(db: AppDb, userId: string): string[] {
  const current = readPendingPublishes(db);
  if (current.length === 0) return current;
  const owned = new Set<string>();
  for (let i = 0; i < current.length; i += 500) {
    const chunk = current.slice(i, i + 500);
    for (const row of db
      .select({ id: workouts.id })
      .from(workouts)
      .where(and(inArray(workouts.id, chunk), eq(workouts.userId, userId), isNotNull(workouts.endedAt)))
      .all()) {
      owned.add(row.id);
    }
  }
  return current.filter((id) => owned.has(id));
}
