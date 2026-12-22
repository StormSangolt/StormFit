import type { AppDb } from '@/db';
import { seedExerciseLibrary } from '@/modules/exercises';
import { planBatches, pushOutbox, readOutbox, SYNC_ERRORS } from '@/modules/sync';
import {
  deleteWorkout,
  finishWorkout,
  getWorkoutView,
  startWorkoutFromPlan,
  updateSet,
  type RepositoryDeps,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';
import { createFakeCloud } from '@/test/fakeCloud';

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = TEST_BENCH_ID;
const T0 = new Date('2026-12-10T17:00:00.000Z');
const library = TEST_EXERCISES;

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('#35 push outbox when online', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let clock: Date;

  beforeEach(async () => {
    db = await createTestDb();
    clock = T0;
    deps = { db, now: () => clock, newId: sequentialIds() };
    seedExerciseLibrary(db, library);
  });

  /** Starts a workout with two sets of bench, ticks both, and finishes it. Returns its id. */
  function logWorkout(minutesLater: number): string {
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

  test('Given three workouts logged in airplane mode, when the network comes back, then all are on the server and the outbox is empty', async () => {
    const server = createFakeCloud();
    server.setOffline(true);
    const ids = [logWorkout(0), logWorkout(90), logWorkout(180)];

    const offline = await pushOutbox(db, server.remote, () => clock, USER);
    expect(offline).toEqual({ pushed: 0, failedCode: SYNC_ERRORS.pushFailed.code, status: null, offline: true });
    expect(readOutbox(db).length).toBeGreaterThan(0);
    // A network error is not a rejection: the rows are left as they were.
    expect(readOutbox(db).every((r) => r.attempts === 0 && r.lastError === null)).toBe(true);

    server.setOffline(false);
    clock = new Date(clock.getTime() + 60_000);
    const online = await pushOutbox(db, server.remote, () => clock, USER);

    expect(online.failedCode).toBeUndefined();
    expect(readOutbox(db)).toEqual([]);
    expect([...server.table('workouts.workouts').keys()].sort()).toEqual([...ids].sort());
    expect(server.table('workouts.sets').size).toBe(6);
    for (const w of server.table('workouts.workouts').values()) expect(w.ended_at).not.toBeNull();
  });

  test('Given the server stored a batch but the reply was lost, when sync sends the same rows again, then there are no duplicates and no lost sets', async () => {
    const server = createFakeCloud();
    const id = logWorkout(0);
    server.loseNextReply();

    const first = await pushOutbox(db, server.remote, () => clock, USER);
    expect(first.failedCode).toBe(SYNC_ERRORS.pushFailed.code);
    clock = new Date(clock.getTime() + 60_000);
    const second = await pushOutbox(db, server.remote, () => clock, USER);

    expect(second.failedCode).toBeUndefined();
    expect(readOutbox(db)).toEqual([]);
    expect([...server.table('workouts.workouts').keys()]).toEqual([id]);
    expect(server.table('workouts.sets').size).toBe(2);
    expect([...server.table('workouts.sets').values()].every((s) => s.weight_kg === 100 && s.reps === 5)).toBe(true);
  });

  test('Given a workout that was synced and then deleted, when sync runs, then it is gone from the server', async () => {
    const server = createFakeCloud();
    const id = logWorkout(0);
    await pushOutbox(db, server.remote, undefined, USER);
    expect(server.table('workouts.workouts').has(id)).toBe(true);

    const deleted = deleteWorkout(deps, USER, id);
    expect(deleted.ok).toBe(true);
    await pushOutbox(db, server.remote, undefined, USER);

    expect(server.table('workouts.workouts').size).toBe(0);
    expect(server.table('workouts.sets').size).toBe(0);
    expect(readOutbox(db)).toEqual([]);
  });

  test('Given a set changed several times before sync, then the server gets one upsert with the newest values', () => {
    logWorkout(0);
    const batches = planBatches(readOutbox(db));
    expect(batches.map((b) => b.entity)).toEqual(['workouts.workouts', 'workouts.workout_exercises', 'workouts.sets']);
    const setRows = batches[2]?.rows ?? [];
    expect(new Set(setRows.map((r) => r.entityId)).size).toBe(2);
    // One queued row per set (#172): the changes were merged into it.
    expect(setRows.length).toBe(2);
  });
});
