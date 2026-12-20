/** Clearing the link from workouts to a routine that is being deleted. */
import { and, eq, inArray } from 'drizzle-orm';

import { outbox, workouts } from '@/db/schema';
import { remoteColumn } from '@/modules/sync';

import type { RepositoryDeps, Tx } from './types';
import { writeWorkout } from './writes';

/**
 * A routine is being deleted (inside the caller's transaction): the user's
 * workouts from it keep everything but lose the link, so they can sync
 * without a routine the server may never have seen. Queued snapshots of those
 * workouts are fixed in place, so each workout stays ahead of its exercises
 * and sets in the queue; a workout with nothing queued gets a new upsert.
 */
export function detachRoutineFromWorkouts(tx: Tx, deps: RepositoryDeps, userId: string, routineId: string): void {
  const linked = tx
    .select()
    .from(workouts)
    .where(and(eq(workouts.userId, userId), eq(workouts.routineId, routineId)))
    .all();
  if (linked.length === 0) return;
  const ids = linked.map((w) => w.id);
  const pending = tx
    .select()
    .from(outbox)
    .where(and(eq(outbox.entity, 'workouts.workouts'), eq(outbox.op, 'upsert'), inArray(outbox.entityId, ids)))
    .all();
  const routineIdColumn = remoteColumn('workouts.workouts', 'routineId');
  for (const row of pending) {
    const payload = { ...(JSON.parse(row.payload) as Record<string, unknown>), [routineIdColumn]: null };
    tx.update(outbox).set({ payload: JSON.stringify(payload) }).where(eq(outbox.id, row.id)).run();
  }
  const queued = new Set(pending.map((r) => r.entityId));
  for (const w of linked) {
    if (queued.has(w.id)) {
      tx.update(workouts).set({ routineId: null }).where(eq(workouts.id, w.id)).run();
      continue;
    }
    // Already synced: the server needs to hear about the change.
    writeWorkout(tx, deps, {
      id: w.id,
      userId: w.userId,
      routineId: null,
      title: w.title,
      startedAt: w.startedAt,
      endedAt: w.endedAt,
      notes: w.notes,
      visibility: w.visibility,
    });
  }
}
