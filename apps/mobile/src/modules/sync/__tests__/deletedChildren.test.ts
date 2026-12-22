import { eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { appMeta, outbox } from '@/db/schema';
import { seedExerciseLibrary } from '@/modules/exercises';
import { getRoutine, saveRoutine } from '@/modules/routines';
import { pullOwnData, pushOutbox, readOutbox, type PullSource } from '@/modules/sync';
import {
  deleteSet,
  draftFromView,
  finishWorkout,
  getWorkoutView,
  removeDraftExercise,
  removeDraftSet,
  saveWorkoutEdits,
  startWorkoutFromPlan,
  updateSet,
  type RepositoryDeps,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES, TEST_SQUAT_ID } from '@/test/exerciseFixture';
import { createFakeCloud, type FakeCloud } from '@/test/fakeCloud';

const USER = '00000000-0000-4000-8000-0000000000aa';
const T0 = new Date('2026-12-10T17:00:00.000Z');

async function createPhone(prefix: string): Promise<RepositoryDeps & { db: AppDb }> {
  const db = await createTestDb();
  seedExerciseLibrary(db, TEST_EXERCISES);
  let n = 0;
  return { db, now: () => T0, newId: () => `${prefix}0000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
}

type Phone = Awaited<ReturnType<typeof createPhone>>;

describe('#64 exercises and sets deleted on another phone', () => {
  let cloud: FakeCloud;
  let a: Phone;
  let b: Phone;

  const push = (phone: Phone) => pushOutbox(phone.db, cloud.remoteFor(USER), phone.now, USER);
  const pull = async (phone: Phone, source: PullSource = cloud.remoteFor(USER)) => {
    const pulled = await pullOwnData(phone.db, source, USER, { newId: phone.newId, now: () => T0.getTime() });
    if (!pulled.ok) throw new Error(pulled.code);
    return pulled.value;
  };
  /** One round like useOutboxSync: push, pull, and push again when the pull queued something. */
  const sync = async (phone: Phone) => {
    await push(phone);
    if ((await pull(phone)).requeued > 0) await push(phone);
  };
  const view = (phone: Phone, id: string) => getWorkoutView(phone.db, id)!;
  const setIds = (phone: Phone, id: string) => view(phone, id).exercises.flatMap((e) => e.sets.map((s) => s.id));
  const edit = (phone: Phone, id: string, change: (draft: ReturnType<typeof draftFromView>) => ReturnType<typeof draftFromView>) => {
    const saved = saveWorkoutEdits(phone, USER, change(draftFromView(view(phone, id))));
    if (!saved.ok) throw new Error(saved.code);
  };

  /** An active workout on A with two exercises of two ticked sets each. */
  const startOnA = () => {
    const started = startWorkoutFromPlan(a, USER, {
      routineId: null,
      exercises: [{ exerciseId: TEST_BENCH_ID, sets: 2 }, { exerciseId: TEST_SQUAT_ID, sets: 2 }],
    });
    if (!started.ok) throw new Error(started.code);
    for (const id of setIds(a, started.value)) updateSet(a, id, { weightKg: 80, reps: 5 }, true);
    return started.value;
  };
  const finishedOnBoth = async () => {
    const id = startOnA();
    finishWorkout(a, USER, id);
    await sync(a);
    await sync(b);
    expect(setIds(b, id)).toHaveLength(4);
    return id;
  };

  beforeEach(async () => {
    cloud = createFakeCloud({ tombstones: true, serverUpdatedAt: true, serverTime: T0, advancePerRowMs: 1 });
    a = await createPhone('a');
    b = await createPhone('b');
  });

  test('Given both phones have a routine, when A removes an exercise and syncs, then it is removed on B, and B saving the routine does not bring it back', async () => {
    const saved = saveRoutine(a, USER, {
      name: 'Push',
      exercises: [{ exerciseId: TEST_BENCH_ID, targetSets: 3 }, { exerciseId: TEST_SQUAT_ID, targetSets: 3 }],
    });
    if (!saved.ok) throw new Error(saved.code);
    await sync(a);
    await sync(b);
    const [kept, removed] = getRoutine(b.db, USER, saved.value)!.exercises;

    saveRoutine(a, USER, { id: saved.value, name: 'Push', exercises: [kept!] });
    await sync(a);
    await sync(b);
    const onB = getRoutine(b.db, USER, saved.value)!;
    expect(onB.exercises.map((e) => e.id)).toEqual([kept!.id]);

    saveRoutine(b, USER, { ...onB, name: 'Push B' });
    await sync(b);
    await sync(a);
    expect(cloud.table('workouts.routine_exercises').has(removed!.id)).toBe(false);
    expect(getRoutine(a.db, USER, saved.value)).toEqual(getRoutine(b.db, USER, saved.value));
  });

  test('Given both phones have a workout, when A removes a set and an exercise and syncs, then they are removed on B, and B saving the workout does not bring them back', async () => {
    const id = await finishedOnBoth();
    const [first, second] = view(a, id).exercises;
    const removedSet = first!.sets[1]!.id;
    edit(a, id, (d) => removeDraftExercise(removeDraftSet(d, removedSet), second!.id));
    await sync(a);

    await sync(b);
    expect(setIds(b, id)).toEqual([first!.sets[0]!.id]);
    expect(view(b, id).exercises).toHaveLength(1);
    expect(readOutbox(b.db)).toEqual([]);

    edit(b, id, (d) => ({ ...d, exercises: d.exercises.map((e) => ({ ...e, notes: 'from B' })) }));
    await sync(b);
    await sync(a);
    expect([...cloud.table('workouts.sets').keys()]).toEqual([first!.sets[0]!.id]);
    expect([...cloud.table('workouts.workout_exercises').keys()]).toEqual([first!.id]);
    expect(view(a, id)).toEqual(view(b, id));
  });

  test('Given a workout is active on B too, when A deletes a set, then B keeps it until the workout is finished', async () => {
    const id = startOnA();
    await sync(a);
    await sync(b);
    const gone = setIds(a, id)[1]!;

    deleteSet(a, gone);
    await sync(a);
    await sync(b);
    expect(setIds(b, id)).toContain(gone);
    expect(readOutbox(b.db)).toEqual([]);

    // Long after the tombstone was first pulled.
    cloud.tick(60 * 60_000);
    finishWorkout(a, USER, id);
    await sync(a);
    await sync(b);
    expect(setIds(b, id)).not.toContain(gone);
    expect(view(b, id)).toEqual(view(a, id));
    expect(cloud.table('workouts.sets').has(gone)).toBe(false);
  });

  test('Given B has an unsent change to a set A deleted, when B pulls, then the set is kept and comes back', async () => {
    const id = await finishedOnBoth();
    const exercise = view(a, id).exercises[0]!;
    const setId = exercise.sets[1]!.id;
    edit(a, id, (d) => removeDraftSet(d, setId));
    await sync(a);
    updateSet(b, setId, { weightKg: 90, reps: 5 }, true);

    await pull(b);
    expect(setIds(b, id)).toContain(setId);

    await push(b);
    await sync(a);
    expect(cloud.tombstones.has(setId)).toBe(false);
    expect(setIds(a, id)).toContain(setId);
  });

  test('Given B edited a set in an exercise A deleted, when B syncs, then the exercise comes back with all its sets and nothing is refused', async () => {
    const id = await finishedOnBoth();
    const exercise = view(a, id).exercises[1]!;
    edit(a, id, (d) => removeDraftExercise(d, exercise.id));
    await sync(a);
    updateSet(b, exercise.sets[0]!.id, { weightKg: 90, reps: 5 }, true);

    await sync(b);
    // The set was refused before the pull put its exercise back in the queue; that also clears its backoff.
    expect(readOutbox(b.db)).toEqual([]);
    await sync(a);
    expect(view(a, id).exercises.find((e) => e.id === exercise.id)?.sets).toHaveLength(2);
    expect(view(a, id)).toEqual(view(b, id));
  });

  test.each([
    ['notes', (d: ReturnType<typeof draftFromView>) => ({ ...d, exercises: d.exercises.map((e, i) => (i === 1 ? { ...e, notes: 'from B' } : e)) })],
    ['position', (d: ReturnType<typeof draftFromView>) => removeDraftExercise(d, d.exercises[0]!.id)],
  ])('Given B changed only the %s of an exercise A deleted, when both sync, then its sets are on the server and both phones', async (_what, change) => {
    const id = await finishedOnBoth();
    const exercise = view(a, id).exercises[1]!;
    edit(a, id, (d) => removeDraftExercise(d, exercise.id));
    await sync(a);
    edit(b, id, change);

    await sync(b);
    await sync(a);
    expect([...cloud.table('workouts.sets').values()].filter((s) => s.workout_exercise_id === exercise.id)).toHaveLength(2);
    expect(view(a, id).exercises.find((e) => e.id === exercise.id)?.sets).toHaveLength(2);
    expect(view(a, id)).toEqual(view(b, id));

    // The tombstone stays on the server; it must not queue or delete anything again.
    expect((await pull(b)).requeued).toBe(0);
    await sync(a);
    expect(readOutbox(a.db)).toEqual([]);
    expect(view(a, id)).toEqual(view(b, id));
  });

  test('Given A deletes an exercise while B is reading the tables one by one, when B pulls, then nothing is queued and the next pull removes it', async () => {
    const id = await finishedOnBoth();
    const exercise = view(a, id).exercises[1]!;
    const before = await cloud.remoteFor(USER).fetchOwnData(USER);
    if (!before.ok) throw new Error(before.message);
    edit(a, id, (d) => removeDraftExercise(d, exercise.id));
    await sync(a);

    // Exercises were read before the delete, sets and tombstones after it.
    const pulled = await pull(b, {
      async fetchOwnData(userId, since) {
        const after = await cloud.remoteFor(USER).fetchOwnData(userId, since);
        return after.ok ? { ok: true, data: { ...after.data, workoutExercises: before.data.workoutExercises } } : after;
      },
    });
    expect(pulled.requeued).toBe(0);
    expect(readOutbox(b.db)).toEqual([]);

    await sync(b);
    expect(view(b, id).exercises.map((e) => e.id)).not.toContain(exercise.id);
    expect(cloud.table('workouts.workout_exercises').has(exercise.id)).toBe(false);
  });

  test('Given B sent its edit of a deleted set while a pull was under way, when the older answer merges, then the set is kept', async () => {
    const id = await finishedOnBoth();
    const exercise = view(a, id).exercises[0]!;
    const setId = exercise.sets[1]!.id;
    edit(a, id, (d) => removeDraftSet(d, setId));
    await sync(a);
    updateSet(b, setId, { weightKg: 90, reps: 5 }, true);

    await pull(b, {
      async fetchOwnData(userId, since) {
        const answer = await cloud.remoteFor(USER).fetchOwnData(userId, since);
        await push(b);
        return answer;
      },
    });
    expect(b.db.select().from(outbox).all()).toEqual([]);
    expect(setIds(b, id)).toContain(setId);

    await pull(b);
    expect(setIds(b, id)).toContain(setId);
  });

  test('Given a set is only missing from the answer, with no tombstone, when B pulls, then it is kept', async () => {
    const id = await finishedOnBoth();
    const setId = setIds(b, id)[0]!;
    cloud.table('workouts.sets').delete(setId);
    await pullOwnData(b.db, cloud.remoteFor(USER), USER, { full: true });
    expect(setIds(b, id)).toContain(setId);
  });

  test('Given an older app version already pulled past a tombstone it did not know, when the updated app pulls, then the set is removed', async () => {
    const id = await finishedOnBoth();
    const exercise = view(a, id).exercises[0]!;
    const setId = exercise.sets[1]!.id;
    edit(a, id, (d) => removeDraftSet(d, setId));
    await sync(a);
    const old = JSON.stringify({ at: new Date(T0.getTime() + 60 * 60_000).toISOString(), settled: true, seenAt: 0 });
    b.db.update(appMeta).set({ value: old }).where(eq(appMeta.key, `pull_cursor:${USER}`)).run();

    await pull(b);
    expect(setIds(b, id)).not.toContain(setId);
  });
});
