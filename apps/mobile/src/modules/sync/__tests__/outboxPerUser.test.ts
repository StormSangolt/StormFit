import { renderHook } from '@testing-library/react-native';

import type { AppDb } from '@/db';
import { seedExerciseLibrary } from '@/modules/exercises';
import { adoptLocalUser, pullOwnData, pushOutbox, readOutbox, STALE_AFTER_MS, useSyncStatus } from '@/modules/sync';
import {
  deleteSet,
  deleteWorkout,
  finishWorkout,
  getWorkoutView,
  startWorkoutFromPlan,
  updateSet,
  type RepositoryDeps,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';
import { createFakeCloud, type FakeCloud } from '@/test/fakeCloud';

const OFFLINE_USER = '00000000-0000-4000-8000-000000000001';
const ALICE = '00000000-0000-4000-8000-0000000000aa';
const BOB = '00000000-0000-4000-8000-0000000000bb';
const T0 = new Date('2026-12-10T17:00:00.000Z');
const now = () => T0;

function sequentialIds(): () => string {
  let n = 0;
  return () => `10000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('unsent changes belong to the user who made them', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let cloud: FakeCloud;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now, newId: sequentialIds() };
    seedExerciseLibrary(db, TEST_EXERCISES);
    cloud = createFakeCloud({ tombstones: true });
  });

  function logWorkout(userId: string, sets = 1): string {
    const started = startWorkoutFromPlan(deps, userId, { routineId: null, exercises: [{ exerciseId: TEST_BENCH_ID, sets }] });
    if (!started.ok) throw new Error(started.code);
    for (const set of getWorkoutView(db, started.value)!.exercises[0]!.sets) {
      updateSet(deps, set.id, { weightKg: 80, reps: 8 }, true);
    }
    const finished = finishWorkout(deps, userId, started.value);
    if (!finished.ok) throw new Error(finished.code);
    return started.value;
  }

  const push = (userId: string) => pushOutbox(db, cloud.remoteFor(userId), now, userId);

  test('Given A signed out with an unsent delete, when B signs in and syncs, then the delete waits and is sent when A is back', async () => {
    const workoutId = logWorkout(ALICE);
    await push(ALICE);
    expect(deleteWorkout(deps, ALICE, workoutId).ok).toBe(true);

    await push(BOB);

    expect(cloud.table('workouts.workouts').has(workoutId)).toBe(true);
    expect(readOutbox(db).map((r) => [r.op, r.entityId])).toEqual([['delete', workoutId]]);

    await push(ALICE);
    expect(cloud.table('workouts.workouts').has(workoutId)).toBe(false);
    expect(readOutbox(db)).toEqual([]);
  });

  test('Given A signed out with an unsent workout, when B syncs, then nothing of it is sent or marked as rejected, and B syncs as usual', async () => {
    const mine = logWorkout(ALICE);
    const theirs = logWorkout(BOB);

    const result = await push(BOB);

    expect(result.failedCode).toBeUndefined();
    expect([...cloud.table('workouts.workouts').keys()]).toEqual([theirs]);
    expect(cloud.sent.some((row) => row.id === mine)).toBe(false);
    const left = readOutbox(db);
    expect(left.length).toBeGreaterThan(0);
    expect(left.every((r) => r.attempts === 0 && r.lastError === null)).toBe(true);

    expect((await push(ALICE)).failedCode).toBeUndefined();
    expect(cloud.countOf('workouts.sets', ALICE)).toBe(1);
    expect(readOutbox(db)).toEqual([]);
  });

  test('Given A has an unsent set delete, when B finishes a workout and syncs, then the finished workout of B is still published', async () => {
    const mine = logWorkout(ALICE, 2);
    await push(ALICE);
    const setId = getWorkoutView(db, mine)!.exercises[0]!.sets[1]!.id;
    expect(deleteSet(deps, setId).ok).toBe(true);
    const theirs = logWorkout(BOB);

    await push(BOB);

    expect(cloud.publishedWorkouts.map((p) => p.workoutId)).toContain(theirs);
    expect(readOutbox(db).map((r) => [r.op, r.entityId])).toContainEqual(['delete', setId]);
  });

  test('Given A signs out while a round is running, then the rest of it is not sent as the next user and stays queued for A', async () => {
    const workoutId = logWorkout(ALICE);
    let signedIn = true;
    cloud.whileSending(() => void (signedIn = false));

    await pushOutbox(db, cloud.remoteFor(ALICE), now, ALICE, () => signedIn);

    expect(cloud.table('workouts.workouts').has(workoutId)).toBe(true);
    expect(cloud.table('workouts.sets').size).toBe(0);
    expect(readOutbox(db).map((r) => r.entity)).toEqual(expect.arrayContaining(['workouts.workout_exercises', 'workouts.sets']));

    await push(ALICE);
    expect(cloud.table('workouts.sets').size).toBe(1);
    expect(readOutbox(db)).toEqual([]);
  });

  test('Given A signs out while a pull is under way, then its answer is dropped', async () => {
    const workoutId = logWorkout(ALICE);
    await push(ALICE);
    const other = await createTestDb();
    seedExerciseLibrary(other, TEST_EXERCISES);

    const pulled = await pullOwnData(other, cloud.remoteFor(ALICE), ALICE, { isActive: () => false });

    expect(pulled).toMatchObject({ ok: true, value: { workouts: 0 } });
    expect(getWorkoutView(other, workoutId)).toBeNull();
  });

  test('Given A has a change that has waited for over a day, when B looks at Profile, then no sync problem is shown, but A sees it', async () => {
    const workoutId = logWorkout(ALICE);
    const later = () => new Date(T0.getTime() + STALE_AFTER_MS + 1);

    const bob = await renderHook(() => useSyncStatus(db, BOB, later));
    const alice = await renderHook(() => useSyncStatus(db, ALICE, later));

    expect(bob.result.current.notice).toBeNull();
    expect(alice.result.current.notice?.kind).toBe('stale');
    expect(alice.result.current.byEntity.get(workoutId)).toBe('stale');
    await bob.unmount();
    await alice.unmount();
  });

  test('Given changes made offline, deletes too, when the account adopts them, then all are sent as the account', async () => {
    const kept = logWorkout(OFFLINE_USER);
    const deleted = logWorkout(OFFLINE_USER);
    deleteWorkout(deps, OFFLINE_USER, deleted);

    adoptLocalUser(db, OFFLINE_USER, ALICE);
    const result = await push(ALICE);

    expect(result.failedCode).toBeUndefined();
    expect([...cloud.table('workouts.workouts').keys()]).toEqual([kept]);
    expect(readOutbox(db)).toEqual([]);
  });
});
