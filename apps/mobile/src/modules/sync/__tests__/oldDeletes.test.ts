import { eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { outbox, sets, workoutExercises, workouts } from '@/db/schema';
import { seedExerciseLibrary } from '@/modules/exercises';
import { pullOwnData, pushOutbox, readOutbox, writeAndQueue, type RemoteStore } from '@/modules/sync';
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

const ALICE = '00000000-0000-4000-8000-0000000000aa';
const BOB = '00000000-0000-4000-8000-0000000000bb';
const T0 = new Date('2026-12-10T17:00:00.000Z');
const MINUTE = 60_000;

describe('#169 deletes that wait in the queue', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let cloud: FakeCloud;
  let clock: Date;
  const now = () => clock;

  beforeEach(async () => {
    db = await createTestDb();
    clock = T0;
    let n = 0;
    deps = { db, now, newId: () => `10000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
    seedExerciseLibrary(db, TEST_EXERCISES);
    cloud = createFakeCloud({ tombstones: true, serverUpdatedAt: true, serverTime: T0, advancePerRowMs: 1 });
  });

  function logWorkout(userId: string, setCount = 1): string {
    const started = startWorkoutFromPlan(deps, userId, { routineId: null, exercises: [{ exerciseId: TEST_BENCH_ID, sets: setCount }] });
    if (!started.ok) throw new Error(started.code);
    for (const set of getWorkoutView(db, started.value)!.exercises[0]!.sets) {
      updateSet(deps, set.id, { weightKg: 80, reps: 8 }, true);
    }
    const finished = finishWorkout(deps, userId, started.value);
    if (!finished.ok) throw new Error(finished.code);
    return started.value;
  }

  const push = (userId: string, remote: RemoteStore = cloud.remoteFor(userId)) => pushOutbox(db, remote, now, userId);
  const pull = (userId: string) => pullOwnData(db, cloud.remoteFor(userId), userId, { now: () => clock.getTime() });

  /** The server refuses every delete, as with a 403. */
  const refusingDeletes = (userId: string): RemoteStore => ({
    ...cloud.remoteFor(userId),
    remove: async () => ({ ok: false, message: 'not allowed', status: 403 }),
  });

  /** Makes the queued deletes look like they are from before the outbox knew its user. */
  const forgetUserOfDeletes = () => db.update(outbox).set({ userId: null }).where(eq(outbox.op, 'delete')).run();

  /** The rows of a workout, to write it again later with the same ids, as an import does. */
  function copyOf(workoutId: string) {
    const workout = db.select().from(workouts).where(eq(workouts.id, workoutId)).get()!;
    const item = db.select().from(workoutExercises).where(eq(workoutExercises.workoutId, workoutId)).get()!;
    const set = db.select().from(sets).where(eq(sets.workoutExerciseId, item.id)).get()!;
    const writeAgain = () =>
      db.transaction((tx) => {
        writeAndQueue(tx, deps, 'workouts.workouts', { ...workout, title: 'Ny' });
        writeAndQueue(tx, deps, 'workouts.workout_exercises', item);
        writeAndQueue(tx, deps, 'workouts.sets', set);
      });
    return { item, set, writeAgain };
  }

  function expectNewWorkoutEverywhere(workoutId: string, setId: string) {
    expect(cloud.table('workouts.workouts').get(workoutId)?.title).toBe('Ny');
    expect(cloud.table('workouts.sets').has(setId)).toBe(true);
    expect(getWorkoutView(db, workoutId)?.exercises[0]?.sets.map((s) => s.id)).toEqual([setId]);
    expect(readOutbox(db)).toEqual([]);
  }

  test.each([
    ['of a known user', false],
    ['that names no user', true],
  ])('Given a waiting delete %s in backoff, when the same row is written again and synced, then the delete is sent first and the new row stays', async (_name, unowned) => {
    const workoutId = logWorkout(ALICE);
    const { set, writeAgain } = copyOf(workoutId);
    await push(ALICE);
    deleteWorkout(deps, ALICE, workoutId);
    await push(ALICE, refusingDeletes(ALICE));
    expect(readOutbox(db)[0]!.nextRetryAt).not.toBeNull();
    if (unowned) forgetUserOfDeletes();

    writeAgain();
    await push(ALICE);
    await pull(ALICE);
    clock = new Date(T0.getTime() + 60 * MINUTE);
    await push(ALICE);

    expectNewWorkoutEverywhere(workoutId, set.id);
  });

  test('Given the server refuses the delete again, when the row was written again, then the row, its exercises and its sets wait for it, and other workouts are sent', async () => {
    const workoutId = logWorkout(ALICE);
    const { item, set, writeAgain } = copyOf(workoutId);
    await push(ALICE);
    deleteWorkout(deps, ALICE, workoutId);
    writeAgain();
    const other = logWorkout(ALICE);
    cloud.sent.length = 0;

    await push(ALICE, refusingDeletes(ALICE));

    const sent = cloud.sent.map((r) => r.id);
    expect(sent).toContain(other);
    for (const id of [workoutId, item.id, set.id]) expect(sent).not.toContain(id);

    clock = new Date(T0.getTime() + 60 * MINUTE);
    await push(ALICE);
    expectNewWorkoutEverywhere(workoutId, set.id);
  });

  test('Given deletes that name no user for an exercise and its sets, when the owner syncs, then the queue is empty', async () => {
    const workoutId = logWorkout(ALICE);
    const { item, set } = copyOf(workoutId);
    await push(ALICE);
    db.delete(workoutExercises).where(eq(workoutExercises.id, item.id)).run(); // its sets cascade
    const queueOld = (id: string, seq: number, entity: string, entityId: string) =>
      db.insert(outbox).values({ id, seq, userId: null, entity, entityId, op: 'delete', payload: JSON.stringify({ id: entityId }), createdAt: T0 }).run();
    queueOld('old-set', 1, 'workouts.sets', set.id);
    queueOld('old-item', 2, 'workouts.workout_exercises', item.id);

    await push(ALICE);
    expect(await pull(ALICE)).toMatchObject({ ok: true, value: { claimed: 2 } });
    await push(ALICE);

    expect(readOutbox(db)).toEqual([]);
    expect(cloud.table('workouts.workout_exercises').has(item.id)).toBe(false);
    expect(cloud.table('workouts.sets').has(set.id)).toBe(false);
  });

  /** A finished, unpublished workout of Alice where the server has a set she deleted, and the delete names no user. */
  async function workoutWithOldSetDelete() {
    const started = startWorkoutFromPlan(deps, ALICE, { routineId: null, exercises: [{ exerciseId: TEST_BENCH_ID, sets: 2 }] });
    if (!started.ok) throw new Error(started.code);
    const all = getWorkoutView(db, started.value)!.exercises[0]!.sets;
    for (const s of all) updateSet(deps, s.id, { weightKg: 80, reps: 8 }, true);
    await push(ALICE);
    deleteSet(deps, all[1]!.id);
    forgetUserOfDeletes();
    finishWorkout(deps, ALICE, started.value);
    return { workoutId: started.value, keptSet: all[0]!.id, deletedSet: all[1]!.id };
  }

  test('Given a delete that names no user in a finished workout, when the owner syncs, then the workout is published only after the delete is sent', async () => {
    const { workoutId, keptSet } = await workoutWithOldSetDelete();

    await push(ALICE);
    expect(cloud.publishCalls).toEqual([]);

    await pull(ALICE);
    await push(ALICE);
    expect(cloud.publishedWorkouts).toEqual([expect.objectContaining({ workoutId, setIds: [keptSet] })]);
    expect(readOutbox(db)).toEqual([]);
  });

  test('Given a delete that names no user and belongs to A, when B has pulled once, then it does not hold back what B publishes', async () => {
    const { deletedSet } = await workoutWithOldSetDelete();
    const theirs = logWorkout(BOB);

    await push(BOB);
    await pull(BOB);
    await push(BOB);

    expect(cloud.publishedWorkouts.map((p) => p.workoutId)).toEqual([theirs]);
    expect(readOutbox(db).find((r) => r.entityId === deletedSet)?.userId).toBeNull();
  });

  test('Given a server that sends no change times, when B has pulled once, then an old delete of A does not hold back what B publishes', async () => {
    cloud = createFakeCloud({ tombstones: true });
    await workoutWithOldSetDelete();
    const theirs = logWorkout(BOB);

    await push(BOB);
    expect(cloud.publishCalls).toEqual([]);
    await pull(BOB);
    await push(BOB);

    expect(cloud.publishedWorkouts.map((p) => p.workoutId)).toEqual([theirs]);
  });

  test('Given two users on the phone, when B pulls a set under an exercise of A, then it is not stored, and the delete of A does not get B as its user', async () => {
    const { workoutId, keptSet, deletedSet } = await workoutWithOldSetDelete();
    const itemId = getWorkoutView(db, workoutId)!.exercises[0]!.id;
    const leaked = [
      { ...cloud.table('workouts.sets').get(deletedSet)! },
      { ...cloud.table('workouts.sets').get(keptSet)!, id: 'new-set', workout_exercise_id: itemId },
    ];
    const source = {
      fetchOwnData: async () => ({
        ok: true as const,
        data: { exercises: [], routines: [], routineExercises: [], workouts: [], workoutExercises: [], sets: leaked, bodyMeasurements: [], tombstones: [] },
      }),
    };

    const pulled = await pullOwnData(db, source, BOB, { now: () => clock.getTime() });

    expect(pulled).toMatchObject({ ok: true, value: { sets: 0, claimed: 0 } });
    expect(db.select({ id: sets.id }).from(sets).all()).toEqual([{ id: keptSet }]);
    expect(readOutbox(db).find((r) => r.entityId === deletedSet)?.userId).toBeNull();
  });
});
