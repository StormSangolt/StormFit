import type { AppDb } from '@/db';
import { seedExerciseLibrary } from '@/modules/exercises';
import { pullOwnData, pushOutbox, readOutbox, type PullSource } from '@/modules/sync';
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
import { createFakeCloud, type FakeCloud } from '@/test/fakeCloud';

const USER = '00000000-0000-4000-8000-0000000000aa';
const T0 = new Date('2026-12-10T17:00:00.000Z');
const minutes = (n: number) => new Date(T0.getTime() + n * 60_000);

interface Phone {
  db: AppDb;
  deps: RepositoryDeps;
  setClock(at: Date): void;
}

async function createPhone(prefix: string): Promise<Phone> {
  const db = await createTestDb();
  seedExerciseLibrary(db, TEST_EXERCISES);
  let clock = T0;
  let n = 0;
  return {
    db,
    deps: { db, now: () => clock, newId: () => `${prefix}0000000-0000-4000-8000-${String(++n).padStart(12, '0')}` },
    setClock: (at) => void (clock = at),
  };
}

describe('the server wins when a row has no unsent local changes', () => {
  let cloud: FakeCloud;
  let a: Phone;
  let b: Phone;
  let workoutId: string;
  let setId: string;

  const push = (phone: Phone) => pushOutbox(phone.db, cloud.remoteFor(USER), phone.deps.now, USER);
  const pull = (phone: Phone, source: PullSource = cloud.remoteFor(USER)) => pullOwnData(phone.db, source, USER);
  const weight = (phone: Phone) => getWorkoutView(phone.db, workoutId)?.exercises[0]?.sets[0]?.weightKg;
  const edit = (phone: Phone, at: Date, weightKg: number) => {
    phone.setClock(at);
    updateSet(phone.deps, setId, { weightKg, reps: 5 }, true);
  };

  /** Runs `during` after the server has answered but before the pull merges, like a tap while the request is under way. */
  const sourceWith = (during: () => void): PullSource => ({
    async fetchOwnData(userId, since) {
      const answer = await cloud.remoteFor(USER).fetchOwnData(userId, since);
      during();
      return answer;
    },
  });

  beforeEach(async () => {
    cloud = createFakeCloud({ tombstones: true, serverUpdatedAt: true, serverTime: T0, advancePerRowMs: 1 });
    a = await createPhone('a');
    b = await createPhone('b');
    const started = startWorkoutFromPlan(a.deps, USER, { routineId: null, exercises: [{ exerciseId: TEST_BENCH_ID, sets: 1 }] });
    if (!started.ok) throw new Error(started.code);
    workoutId = started.value;
    setId = getWorkoutView(a.db, workoutId)!.exercises[0]!.sets[0]!.id;
    updateSet(a.deps, setId, { weightKg: 80, reps: 5 }, true);
    finishWorkout(a.deps, USER, workoutId);
    await push(a);
    await pull(b);
  });

  test('Given two phones edited the same set and the older edit reached the server last, when both sync, then both show what the server has', async () => {
    edit(b, minutes(10), 90);
    edit(a, minutes(20), 100);
    await push(a);
    await push(b);
    expect(cloud.table('workouts.sets').get(setId)?.weight_kg).toBe(90);

    await pull(a);
    await pull(b);

    expect(weight(b)).toBe(90);
    expect(weight(a)).toBe(90);
    expect(readOutbox(a.db)).toEqual([]);
  });

  test('Given I edit a set while a pull is under way, when the pull merges, then my edit is kept and reaches the server', async () => {
    edit(b, minutes(30), 90);
    await push(b);

    await pull(a, sourceWith(() => edit(a, minutes(20), 100)));
    expect(weight(a)).toBe(100);

    await push(a);
    await pull(b);
    expect(cloud.table('workouts.sets').get(setId)?.weight_kg).toBe(100);
    expect(weight(b)).toBe(100);
  });

  test('Given I delete a workout while a pull is under way, when the pull merges, then it does not come back', async () => {
    edit(b, minutes(30), 90);
    await push(b);

    await pull(a, sourceWith(() => void deleteWorkout(a.deps, USER, workoutId)));
    expect(getWorkoutView(a.db, workoutId)).toBeNull();

    await push(a);
    expect(cloud.table('workouts.workouts').has(workoutId)).toBe(false);
  });

  test('Given my edit was sent while a pull was under way, when the pull merges its older answer, then my edit is kept and the next pull settles the row', async () => {
    edit(b, minutes(30), 90);
    await push(b);
    edit(a, minutes(20), 100);

    // The answer is from before the push; the push finishes before the merge.
    const source: PullSource = {
      async fetchOwnData(userId, since) {
        const answer = await cloud.remoteFor(USER).fetchOwnData(userId, since);
        await push(a);
        return answer;
      },
    };
    await pull(a, source);
    expect(readOutbox(a.db)).toEqual([]);
    expect(weight(a)).toBe(100);

    edit(b, minutes(5), 70);
    await push(b);
    await pull(a);
    expect(weight(a)).toBe(70);
  });
});
