import type { AppDb } from '@/db';
import { seedExerciseLibrary } from '@/modules/exercises';
import { listRoutines, saveRoutine, startRoutine, type RepositoryDeps } from '@/modules/routines';
import { pullOwnData, pushOutbox, readOutbox } from '@/modules/sync';
import { finishWorkout, getWorkoutView, listFinishedWorkoutIds, updateSet } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';
import { createFakeCloud } from '@/test/fakeCloud';

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = TEST_BENCH_ID;
const T0 = new Date('2026-12-14T17:00:00.000Z');
const library = TEST_EXERCISES;

function sequentialIds(prefix: string): () => string {
  let n = 0;
  return () => `00000000-0000-4000-${prefix}-${String(++n).padStart(12, '0')}`;
}

async function phone(prefix: string, clock: () => Date): Promise<RepositoryDeps> {
  const db: AppDb = await createTestDb();
  seedExerciseLibrary(db, library);
  return { db, now: clock, newId: sequentialIds(prefix) };
}

/** One sync round like useOutboxSync: push, pull, and push again when the pull queued something. */
async function sync(deps: RepositoryDeps, server: ReturnType<typeof createFakeCloud>, full: boolean) {
  await pushOutbox(deps.db, server.remote, deps.now, USER);
  const pulled = await pullOwnData(deps.db, server.remote, USER, {
    full,
    now: () => deps.now().getTime(),
    newId: deps.newId,
  });
  if (!pulled.ok) throw new Error(pulled.code);
  if (pulled.value.requeued > 0) await pushOutbox(deps.db, server.remote, deps.now, USER);
}

describe('End-to-end flow: routine, workout, sync to a second phone', () => {
  test('Given a routine and a finished workout logged offline on phone A, when both phones sync, then phone B has the same data and an edit on B reaches A', async () => {
    const server = createFakeCloud({ serverUpdatedAt: true, serverTime: T0, advancePerRowMs: 1_000 });
    let clockA = T0;
    let clockB = T0;
    const a = await phone('a000', () => clockA);
    const b = await phone('b000', () => clockB);

    // Phone A creates a routine, starts it, logs two sets and finishes the workout, all offline.
    clockA = new Date(T0.getTime() + 60_000);
    const saved = saveRoutine(a, USER, {
      name: 'Push A',
      exercises: [{ exerciseId: BENCH, targetSets: 2 }],
    });
    if (!saved.ok) throw new Error(saved.code);
    const routineId = saved.value;

    clockA = new Date(T0.getTime() + 2 * 60_000);
    const started = startRoutine(a, USER, routineId);
    if (!started.ok) throw new Error(started.code);
    const workoutId = started.value;
    const sets = getWorkoutView(a.db, workoutId)!.exercises[0]!.sets;
    expect(updateSet(a, sets[0]!.id, { weightKg: 80, reps: 8 }, true).ok).toBe(true);
    expect(updateSet(a, sets[1]!.id, { weightKg: 85, reps: 6 }, true).ok).toBe(true);
    clockA = new Date(T0.getTime() + 15 * 60_000);
    expect(finishWorkout(a, USER, workoutId, { title: 'Push day', notes: 'Felt strong' }).ok).toBe(true);
    expect(readOutbox(a.db).length).toBeGreaterThan(0);

    // A syncs; the server has everything and the outbox is empty.
    clockA = new Date(T0.getTime() + 20 * 60_000);
    await sync(a, server, true);
    expect(readOutbox(a.db)).toEqual([]);

    // Phone B starts fresh and pulls: same routine and workout as A.
    clockB = new Date(T0.getTime() + 25 * 60_000);
    await sync(b, server, true);
    expect(readOutbox(b.db)).toEqual([]);
    expect(listRoutines(b.db, USER).map((r) => [r.name, r.exercises.map((e) => [e.exerciseId, e.targetSets])])).toEqual(
      listRoutines(a.db, USER).map((r) => [r.name, r.exercises.map((e) => [e.exerciseId, e.targetSets])]),
    );
    expect(listFinishedWorkoutIds(b.db, USER)).toEqual([workoutId]);
    expect(getWorkoutView(b.db, workoutId)).toEqual(getWorkoutView(a.db, workoutId));

    // B edits a set offline, syncs; A pulls the change.
    clockB = new Date(T0.getTime() + 30 * 60_000);
    expect(updateSet(b, sets[0]!.id, { weightKg: 82.5, reps: 8 }, true).ok).toBe(true);
    clockB = new Date(T0.getTime() + 35 * 60_000);
    await sync(b, server, false);
    expect(readOutbox(b.db)).toEqual([]);

    clockA = new Date(T0.getTime() + 40 * 60_000);
    await sync(a, server, false);
    expect(readOutbox(a.db)).toEqual([]);
    expect(getWorkoutView(a.db, workoutId)!.exercises[0]!.sets[0]!.weightKg).toBe(82.5);
    expect(getWorkoutView(a.db, workoutId)).toEqual(getWorkoutView(b.db, workoutId));
  });
});
