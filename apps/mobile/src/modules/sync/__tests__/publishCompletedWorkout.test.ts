import type { SupabaseClient } from '@supabase/supabase-js';

import type { AppDb } from '@/db';
import { seedExerciseLibrary } from '@/modules/exercises';
import {
  pullOwnData,
  pushOutbox,
  queueWorkoutCompletedPublish,
  readOutbox,
  readPendingPublishes,
  supabaseRemote,
  SYNC_ERRORS,
} from '@/modules/sync';
import {
  deleteWorkout,
  draftFromView,
  finishWorkout,
  getWorkoutView,
  saveWorkoutEdits,
  startWorkoutFromPlan,
  updateSet,
  type RepositoryDeps,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';
import { createFakeCloud } from '@/test/fakeCloud';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER_USER = '00000000-0000-4000-8000-000000000002';
const BENCH = TEST_BENCH_ID;
const T0 = new Date('2026-12-17T17:00:00.000Z');
const library = TEST_EXERCISES;

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('#37 publish workout.completed.v1 after syncing a finished workout', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let clock: Date;

  beforeEach(async () => {
    db = await createTestDb();
    clock = T0;
    deps = { db, now: () => clock, newId: sequentialIds() };
    seedExerciseLibrary(db, library);
  });

  function finishOfflineWorkout(minutesLater = 0): string {
    clock = new Date(T0.getTime() + minutesLater * 60_000);
    const started = startWorkoutFromPlan(deps, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 2 }] });
    if (!started.ok) throw new Error(started.code);
    const view = getWorkoutView(db, started.value)!;
    for (const set of view.exercises[0]?.sets ?? []) {
      const updated = updateSet(deps, set.id, { weightKg: 100, reps: 5 }, true);
      if (!updated.ok) throw new Error(updated.code);
    }
    const finished = finishWorkout(deps, USER, started.value);
    if (!finished.ok) throw new Error(finished.code);
    return started.value;
  }

  test('Given a finished workout logged offline, when pushOutbox syncs it, then publish runs after exercises and sets are stored and is idempotent on retry', async () => {
    const server = createFakeCloud();
    const workoutId = finishOfflineWorkout();

    const first = await pushOutbox(db, server.remoteFor(USER), () => clock, USER);
    expect(first.failedCode).toBeUndefined();
    expect(readOutbox(db)).toEqual([]);
    expect(server.publishedWorkouts).toHaveLength(1);
    expect(server.publishedWorkouts[0]).toMatchObject({ workoutId });
    expect(server.publishedWorkouts[0]!.exerciseIds).toHaveLength(1);
    expect(server.publishedWorkouts[0]!.setIds).toHaveLength(2);

    // Syncing / publishing the same workout a second time produces no duplicate event.
    db.transaction((tx) => queueWorkoutCompletedPublish(tx, workoutId));
    const second = await pushOutbox(db, server.remoteFor(USER), () => clock, USER);
    expect(second.failedCode).toBeUndefined();
    expect(readOutbox(db)).toEqual([]);
    expect(readPendingPublishes(db)).toEqual([]);
    expect(server.publishCalls).toHaveLength(2);
    expect(server.publishedWorkouts).toHaveLength(1);
  });

  test('Given the network drops right before publish, when sync runs again, then the publish retries and completes with all sets present', async () => {
    const server = createFakeCloud();
    const workoutId = finishOfflineWorkout();
    server.failNextPublish(null, 'Network request failed');

    const failed = await pushOutbox(db, server.remoteFor(USER), () => clock, USER);
    expect(failed.failedCode).toBe(SYNC_ERRORS.pushFailed.code);
    expect(failed.offline).toBe(true);
    expect(server.publishedWorkouts).toEqual([]);
    expect(readOutbox(db)).toEqual([]);
    expect(readPendingPublishes(db)).toEqual([workoutId]);

    clock = new Date(clock.getTime() + 60_000);
    const retried = await pushOutbox(db, server.remoteFor(USER), () => clock, USER);
    expect(retried.failedCode).toBeUndefined();
    expect(readOutbox(db)).toEqual([]);
    expect(readPendingPublishes(db)).toEqual([]);
    expect(server.publishedWorkouts).toHaveLength(1);
    expect(server.publishedWorkouts[0]!.setIds).toHaveLength(2);
  });

  test('Given a set upsert is rejected, then publish is deferred so the server never publishes an incomplete workout', async () => {
    const rejectIds = new Set<string>();
    const server = createFakeCloud({ rejectIds });
    const workoutId = finishOfflineWorkout();
    const badSetId = getWorkoutView(db, workoutId)!.exercises[0]!.sets[0]!.id;
    rejectIds.add(badSetId);

    const first = await pushOutbox(db, server.remoteFor(USER), () => clock, USER);
    expect(first.failedCode).toBe(SYNC_ERRORS.pushFailed.code);
    expect(server.publishedWorkouts).toEqual([]);
    // Publish stayed queued in pending publishes without polluting the outbox.
    expect(readPendingPublishes(db)).toEqual([workoutId]);

    // Once the set succeeds, publish runs in the next round with both sets stored.
    rejectIds.delete(badSetId);
    clock = new Date(clock.getTime() + 60_000);
    const second = await pushOutbox(db, server.remoteFor(USER), () => clock, USER);
    expect(second.failedCode).toBeUndefined();
    expect(readOutbox(db)).toEqual([]);
    expect(readPendingPublishes(db)).toEqual([]);
    expect(server.publishedWorkouts).toHaveLength(1);
    expect(server.publishedWorkouts[0]!.setIds).toHaveLength(2);
  });

  test('Given a finished workout edited offline before syncing, when sync runs, then all edited sets are pushed before publish', async () => {
    const server = createFakeCloud();
    const workoutId = finishOfflineWorkout();
    const saved = getWorkoutView(db, workoutId)!;

    // Add a third completed set offline after finishing (queued after the publish row).
    clock = new Date(clock.getTime() + 5 * 60_000);
    const draft = draftFromView(saved);
    draft.exercises[0]!.sets.push({
      id: deps.newId(),
      position: 2,
      setKind: 'normal',
      weightKg: 105,
      reps: 5,
      durationS: null,
      distanceM: null,
      completedAt: clock,
    });
    const edited = saveWorkoutEdits(deps, USER, draft);
    expect(edited.ok).toBe(true);

    const result = await pushOutbox(db, server.remoteFor(USER), () => clock, USER);
    expect(result.failedCode).toBeUndefined();
    expect(readOutbox(db)).toEqual([]);
    expect(server.publishedWorkouts).toHaveLength(1);
    expect(server.publishedWorkouts[0]!.setIds).toHaveLength(3);
  });

  test('Given a finished workout deleted offline before syncing, when sync runs, then no publish RPC is called', async () => {
    const server = createFakeCloud();
    const workoutId = finishOfflineWorkout();
    expect(deleteWorkout(deps, USER, workoutId).ok).toBe(true);

    const result = await pushOutbox(db, server.remoteFor(USER), () => clock, USER);
    expect(result.failedCode).toBeUndefined();
    expect(readOutbox(db)).toEqual([]);
    expect(server.publishCalls).toEqual([]);
    expect(server.publishedWorkouts).toEqual([]);
  });

  test('Given supabaseRemote publishes completed workouts, then it calls workouts.publish_workouts_completed RPC and maps errors', async () => {
    const calls: { schema: string; fn: string; args: unknown }[] = [];
    const okClient = {
      schema: (schema: string) => ({
        rpc: async (fn: string, args: unknown) => {
          calls.push({ schema, fn, args });
          return { data: 1, error: null, status: 200 };
        },
      }),
    } as unknown as SupabaseClient;

    const okResult = await supabaseRemote(okClient).publishCompletedWorkouts!(['00000000-0000-4000-8000-000000000099']);
    expect(okResult).toEqual({ ok: true });
    expect(calls).toEqual([
      {
        schema: 'workouts',
        fn: 'publish_workouts_completed',
        args: { p_workout_ids: ['00000000-0000-4000-8000-000000000099'] },
      },
    ]);

    const errClient = {
      schema: () => ({
        rpc: async () => ({ data: null, error: { message: 'boom' }, status: 500 }),
      }),
    } as unknown as SupabaseClient;
    const errResult = await supabaseRemote(errClient).publishCompletedWorkouts!(['00000000-0000-4000-8000-000000000099']);
    expect(errResult).toEqual({ ok: false, message: 'boom', status: 500, retryAfter: null });

    const missingRpcClient = {
      schema: () => ({
        rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'not found' }, status: 404 }),
      }),
    } as unknown as SupabaseClient;
    const missingResult = await supabaseRemote(missingRpcClient).publishCompletedWorkouts!(['00000000-0000-4000-8000-000000000099']);
    expect(missingResult).toEqual({ ok: false, message: 'not found', status: 404, retryAfter: null, notDeployed: true });
  });

  test('Given the server does not have the publish function yet, when the phone syncs, then normal sync succeeds without pausing and the publish stays pending', async () => {
    const server = createFakeCloud();
    const workoutId = finishOfflineWorkout();
    const base = server.remoteFor(USER);
    const remote = {
      ...base,
      publishCompletedWorkouts: async () => ({ ok: false as const, message: 'not found', status: 404, notDeployed: true }),
    };

    const result = await pushOutbox(db, remote, () => clock, USER);

    expect(result.failedCode).toBeUndefined();
    expect(result.server).toBeFalsy();
    expect(readOutbox(db)).toEqual([]);
    expect(readPendingPublishes(db)).toEqual([workoutId]);
  });

  test("Given User A has a pending publish after network failure, when User B signs in and syncs, then User A's publish is preserved until User A syncs", async () => {
    const server = createFakeCloud();
    const workoutId = finishOfflineWorkout();
    server.failNextPublish(null, 'Network request failed');

    const failed = await pushOutbox(db, server.remoteFor(USER), () => clock, USER);
    expect(failed.offline).toBe(true);
    expect(readPendingPublishes(db)).toEqual([workoutId]);

    // User B signs in on the same device: must neither publish nor drop User A's workout.
    const otherSync = await pushOutbox(db, server.remoteFor(OTHER_USER), () => clock, OTHER_USER);
    expect(otherSync.failedCode).toBeUndefined();
    expect(readPendingPublishes(db)).toEqual([workoutId]);
    expect(server.publishedWorkouts).toEqual([]);

    // User A signs back in and syncs: the pending workout now publishes.
    const ownerSync = await pushOutbox(db, server.remoteFor(USER), () => clock, USER);
    expect(ownerSync.failedCode).toBeUndefined();
    expect(readPendingPublishes(db)).toEqual([]);
    expect(server.publishedWorkouts).toHaveLength(1);
    expect(server.publishedWorkouts[0]!.workoutId).toBe(workoutId);
  });

  test('Given a finished workout deleted on another phone is resurrected by local edits (#242), when sync pushes it back, then workout.completed.v1 is published again', async () => {
    const server = createFakeCloud({ tombstones: true });
    const workoutId = finishOfflineWorkout();
    await pushOutbox(db, server.remoteFor(USER), () => clock, USER);
    expect(server.publishedWorkouts).toHaveLength(1);

    // Another phone deletes the workout on the server (writes tombstone and clears published state).
    await server.remoteFor(USER).remove('workouts.workouts', [workoutId]);
    // Local phone edits a set offline while the deletion happened.
    clock = new Date(clock.getTime() + 60_000);
    const setId = getWorkoutView(db, workoutId)!.exercises[0]!.sets[0]!.id;
    expect(updateSet(deps, setId, { weightKg: 105, reps: 5 }, true).ok).toBe(true);

    const pulled = await pullOwnData(db, server.remoteFor(USER), USER, { full: true, now: () => clock.getTime(), newId: deps.newId });
    expect(pulled.ok).toBe(true);
    if (!pulled.ok) throw new Error(pulled.code);
    expect(pulled.value.requeued).toBe(1);
    expect(readPendingPublishes(db)).toEqual([workoutId]);

    const repushed = await pushOutbox(db, server.remoteFor(USER), () => clock, USER);
    expect(repushed.failedCode).toBeUndefined();
    expect(readPendingPublishes(db)).toEqual([]);
    expect(server.publishedWorkouts).toHaveLength(2);
  });
});
