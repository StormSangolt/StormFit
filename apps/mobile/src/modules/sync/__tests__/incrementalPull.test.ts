import { count } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { workouts } from '@/db/schema';
import { seedExerciseLibrary } from '@/modules/exercises';
import { PULL_OVERLAP_MS, pullOwnData, pushOutbox } from '@/modules/sync';
import { finishWorkout, getWorkoutView, startWorkoutFromPlan, updateSet, type RepositoryDeps } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';
import { createFakeCloud } from '@/test/fakeCloud';

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = TEST_BENCH_ID;
const T0 = new Date('2026-12-10T17:00:00.000Z');
const MIN = 60_000;
const library = TEST_EXERCISES;

/** A server that stamps every write with its own clock and records how many rows each pull returns. */
function stampingCloud() {
  const cloud = createFakeCloud({ serverUpdatedAt: true, serverTime: T0 });
  const returned: number[] = [];
  const remote = {
    ...cloud.remote,
    async fetchOwnData(userId: string, since: string | null = null) {
      const result = await cloud.remote.fetchOwnData(userId, since);
      if (result.ok) {
        const data = result.data;
        returned.push(data.workouts.length + data.workoutExercises.length + data.sets.length + data.routines.length);
      }
      return result;
    },
  };
  return { ...cloud, remote, returned };
}

async function phone(clock: Date) {
  const db = await createTestDb();
  seedExerciseLibrary(db, library);
  let n = 0;
  const prefix = clock.getFullYear() === 2001 ? 'b' : 'a';
  const deps: RepositoryDeps = { db, now: () => clock, newId: () => `00000000-0000-4000-8000-${prefix}${String(++n).padStart(11, '0')}` };
  const logWorkout = () => {
    const started = startWorkoutFromPlan(deps, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 1 }] });
    if (!started.ok) throw new Error(started.code);
    const set = getWorkoutView(db, started.value)!.exercises[0]!.sets[0]!;
    updateSet(deps, set.id, { weightKg: 80, reps: 8 }, true);
    finishWorkout(deps, USER, started.value);
    return started.value;
  };
  return { db, logWorkout };
}

const workoutCount = (db: AppDb) => db.select({ n: count() }).from(workouts).get()!.n;

describe('#178 incremental pull', () => {
  test('Given a pull with no changes since the last one, then 0 rows are fetched', async () => {
    const cloud = stampingCloud();
    const a = await phone(T0);
    a.logWorkout();
    await pushOutbox(a.db, cloud.remote, undefined, USER);
    const fresh = await phone(T0);
    let phoneNow = 0;
    const pull = () => pullOwnData(fresh.db, cloud.remote, USER, { now: () => phoneNow });

    await pull();
    // The first pull after new changes checks the overlap window once more.
    phoneNow += 5 * MIN;
    await pull();
    phoneNow += 5 * MIN;
    await pull();

    expect(cloud.returned).toEqual([3, 3, 0]);
    expect(workoutCount(fresh.db)).toBe(1);
  });

  test('Given a row changed on another phone with a wrong clock, then it is in the next pull', async () => {
    const cloud = stampingCloud();
    const a = await phone(T0);
    a.logWorkout();
    await pushOutbox(a.db, cloud.remote, undefined, USER);
    let phoneNow = 0;
    const pull = () => pullOwnData(a.db, cloud.remote, USER, { now: () => phoneNow });
    await pull();
    phoneNow += 5 * MIN;
    await pull(); // settles: A's own rows are not asked for again

    // Phone B thinks it is 2001; the server stamps the change with its own time.
    cloud.tick(10 * MIN);
    const b = await phone(new Date('2001-01-01T12:00:00.000Z'));
    const fromB = b.logWorkout();
    await pushOutbox(b.db, cloud.remote, undefined, USER);
    cloud.tick(MIN);
    await pull();

    // Only B's workout, exercise and set.
    expect(cloud.returned.at(-1)).toBe(3);
    expect(getWorkoutView(a.db, fromB)).not.toBeNull();
    expect(workoutCount(a.db)).toBe(2);
  });

  test('Given a change committed just before the newest one already pulled, then the overlap still fetches it', async () => {
    const cloud = stampingCloud();
    const a = await phone(T0);
    const fresh = await phone(T0);
    a.logWorkout();
    await pushOutbox(a.db, cloud.remote, undefined, USER);
    await pullOwnData(fresh.db, cloud.remote, USER);

    // A slow transaction stamped a minute earlier than the newest row commits only now.
    const late = await phone(T0);
    const lateId = late.logWorkout();
    cloud.tick(-MIN);
    await pushOutbox(late.db, cloud.remote, undefined, USER);
    cloud.tick(2 * MIN);
    await pullOwnData(fresh.db, cloud.remote, USER);

    expect(getWorkoutView(fresh.db, lateId)).not.toBeNull();
  });

  test('Given a manual full pull, then everything is fetched again', async () => {
    const cloud = stampingCloud();
    const a = await phone(T0);
    a.logWorkout();
    await pushOutbox(a.db, cloud.remote, undefined, USER);
    await pullOwnData(a.db, cloud.remote, USER);
    cloud.tick(PULL_OVERLAP_MS + MIN);

    await pullOwnData(a.db, cloud.remote, USER, { full: true });

    expect(cloud.returned.at(-1)).toBe(3);
  });

  test('Given an own workout with an exercise this phone does not know yet, then the next pull asks for it again', async () => {
    const cloud = stampingCloud();
    const a = await phone(T0);
    const id = a.logWorkout();
    await pushOutbox(a.db, cloud.remote, undefined, USER);
    const unknown = '00000000-0000-4000-8000-00000000eeee';
    for (const row of cloud.tables.get('workouts.workout_exercises')!.values()) row.exercise_id = unknown;
    const fresh = await phone(T0);

    await pullOwnData(fresh.db, cloud.remote, USER);
    cloud.tick(PULL_OVERLAP_MS + MIN);
    await pullOwnData(fresh.db, cloud.remote, USER);

    expect(cloud.returned).toEqual([3, 3]);
    expect(getWorkoutView(fresh.db, id)!.exercises).toHaveLength(0);
    // Not settled either: it keeps asking until the exercise is known.
    await pullOwnData(fresh.db, cloud.remote, USER, { now: () => 10 * MIN });
    expect(cloud.returned.at(-1)).toBe(3);
  });
});
