import { eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { outbox, workouts } from '@/db/schema';
import { seedExerciseLibrary } from '@/modules/exercises';
import {
  BASE_RETRY_MS,
  MAX_RETRY_MS,
  pushOutbox,
  readOutbox,
  resetFailedOutbox,
  resetTransportFailedOutbox,
  retryDelayMs,
  SYNC_ERRORS,
} from '@/modules/sync';
import { finishWorkout, getWorkoutView, startWorkoutFromPlan, updateSet, type RepositoryDeps } from '@/modules/workout';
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

describe('#36 outbox retry and per-row isolation', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let clock: Date;

  beforeEach(async () => {
    db = await createTestDb();
    clock = T0;
    deps = { db, now: () => clock, newId: sequentialIds() };
    seedExerciseLibrary(db, library);
  });

  function logWorkout(minutesLater: number): string {
    clock = new Date(T0.getTime() + minutesLater * 60_000);
    const started = startWorkoutFromPlan(deps, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 1 }] });
    if (!started.ok) throw new Error(started.code);
    const set = getWorkoutView(db, started.value)!.exercises[0]!.sets[0]!;
    updateSet(deps, set.id, { weightKg: 80, reps: 8 }, true);
    finishWorkout(deps, USER, started.value);
    return started.value;
  }

  test('Given the server rejects a row, when sync runs, then the other rows are synced, the failing row gets attempts and last_error, and it is retried with increasing backoff', async () => {
    const badWorkoutId = logWorkout(0);
    const goodWorkoutId = logWorkout(60);
    const rejected = new Set([badWorkoutId]);
    const server = createFakeCloud({ rejectIds: rejected });

    // Run 1 at T1: good workout succeeds, bad workout fails with attempts = 1 and 15 s backoff.
    const t1 = new Date(T0.getTime() + 120 * 60_000);
    clock = t1;
    const first = await pushOutbox(db, server.remote, () => clock, USER);

    expect(first.failedCode).toBe(SYNC_ERRORS.pushFailed.code);
    expect(server.table('workouts.workouts').has(goodWorkoutId)).toBe(true);
    expect(server.table('workouts.sets').size).toBe(1);
    expect(server.table('workouts.workouts').has(badWorkoutId)).toBe(false);

    const badAfterFirst = readOutbox(db).filter((r) => r.entityId === badWorkoutId);
    expect(badAfterFirst.length).toBeGreaterThan(0);
    for (const row of badAfterFirst) {
      expect(row.attempts).toBe(1);
      expect(row.lastError).toBe('REJECTED 400: row violates check constraint');
      expect(row.nextRetryAt?.getTime()).toBe(t1.getTime() + retryDelayMs(1));
    }

    // Before backoff elapses (10 s later): failing row is NOT retried.
    const countBeforeWait = server.attemptsByEntityId.get(badWorkoutId) ?? 0;
    clock = new Date(t1.getTime() + BASE_RETRY_MS - 1_000);
    await pushOutbox(db, server.remote, () => clock, USER);
    expect(server.attemptsByEntityId.get(badWorkoutId)).toBe(countBeforeWait);

    // After first backoff elapses (15 s): retried and fails again -> attempts = 2, backoff doubles (30 s).
    const t2 = new Date(t1.getTime() + retryDelayMs(1));
    clock = t2;
    await pushOutbox(db, server.remote, () => clock, USER);

    const badAfterSecond = readOutbox(db).filter((r) => r.entityId === badWorkoutId);
    for (const row of badAfterSecond) {
      expect(row.attempts).toBe(2);
      expect(row.nextRetryAt?.getTime()).toBe(t2.getTime() + retryDelayMs(2));
    }
    expect(retryDelayMs(2)).toBeGreaterThan(retryDelayMs(1));
    expect(retryDelayMs(20)).toBe(MAX_RETRY_MS);

    // Once the server accepts the row after backoff, it syncs and empties the outbox.
    rejected.delete(badWorkoutId);
    clock = new Date(t2.getTime() + retryDelayMs(2));
    const third = await pushOutbox(db, server.remote, () => clock, USER);
    expect(third.failedCode).toBeUndefined();
    expect(server.table('workouts.workouts').has(badWorkoutId)).toBe(true);
    expect(readOutbox(db)).toEqual([]);
  });

  test('Given a failed row is waiting in backoff, when resetFailedOutbox is called, then sync retries it right away', async () => {
    const badWorkoutId = logWorkout(0);
    const rejected = new Set([badWorkoutId]);
    const server = createFakeCloud({ rejectIds: rejected });

    clock = new Date(T0.getTime() + 60_000);
    await pushOutbox(db, server.remote, () => clock, USER);
    expect(readOutbox(db).some((r) => r.attempts === 1)).toBe(true);

    rejected.delete(badWorkoutId);
    resetFailedOutbox(db, USER);
    // Without advancing the clock, the row is now due immediately.
    const retried = await pushOutbox(db, server.remote, () => clock, USER);
    expect(retried.failedCode).toBeUndefined();
    expect(server.table('workouts.workouts').has(badWorkoutId)).toBe(true);
    expect(readOutbox(db)).toEqual([]);
  });

  test('Given a row marked by an older app version after a network error and a server-rejected row, when resetTransportFailedOutbox runs, then only the old network failure becomes due right away', async () => {
    const serverBadId = logWorkout(0);
    const netOnlyWorkout = logWorkout(60);

    clock = new Date(T0.getTime() + 60 * 60_000);
    // The server rejects serverBadId; netOnlyWorkout goes through but is then marked as an old app version would have.
    await pushOutbox(db, createFakeCloud({ rejectIds: new Set([serverBadId]) }).remote, () => clock, USER);
    const legacyRetryAt = new Date(clock.getTime() + 60_000);
    db.insert(outbox)
      .values({
        id: 'legacy',
        userId: USER,
        seq: 1000,
        entity: 'workouts.workouts',
        entityId: netOnlyWorkout,
        op: 'upsert',
        payload: JSON.stringify({ id: netOnlyWorkout }),
        createdAt: clock,
        attempts: 1,
        lastError: 'Network request failed',
        nextRetryAt: legacyRetryAt,
      })
      .run();

    resetTransportFailedOutbox(db, USER);

    const remaining = readOutbox(db);
    const serverRows = remaining.filter((r) => r.entityId === serverBadId);
    const networkRows = remaining.filter((r) => r.entityId === netOnlyWorkout);
    expect(serverRows.length).toBeGreaterThan(0);
    expect(networkRows).toHaveLength(1);
    expect(serverRows.every((r) => r.nextRetryAt !== null)).toBe(true);
    expect(networkRows[0]!.nextRetryAt).toBeNull();
  });

  test('Given orphaned upsert rows in the outbox for a workout already deleted locally, when sync runs, then the stale upserts are pruned instead of failing with 403', async () => {
    const deletedId = logWorkout(0);
    const liveId = logWorkout(60);

    // Simulate a workout deleted locally while its child upserts remained in the outbox (causes 403 RLS on server).
    db.delete(workouts).where(eq(workouts.id, deletedId)).run();

    const server = createFakeCloud();
    const result = await pushOutbox(db, server.remote, () => clock, USER);

    expect(result.failedCode).toBeUndefined();
    expect(readOutbox(db)).toEqual([]);
    expect(server.table('workouts.workouts').has(liveId)).toBe(true);
    expect(server.table('workouts.workouts').has(deletedId)).toBe(false);
    expect(server.table('workouts.sets').size).toBe(1);
  });
});
