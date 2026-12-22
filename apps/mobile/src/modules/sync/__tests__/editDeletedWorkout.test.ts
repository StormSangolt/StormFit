import type { AppDb } from '@/db';
import { seedExerciseLibrary } from '@/modules/exercises';
import { pullOwnData, pushOutbox, readOutbox } from '@/modules/sync';
import {
  deleteWorkout,
  finishWorkout,
  getWorkoutView,
  listFinishedWorkoutIds,
  startWorkoutFromPlan,
  updateSet,
  type RepositoryDeps,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';
import { createFakeCloud } from '@/test/fakeCloud';

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = TEST_BENCH_ID;
const T0 = new Date('2026-12-13T17:00:00.000Z');
const library = TEST_EXERCISES;

function idsFrom(prefix: string): () => string {
  let n = 0;
  return () => `00000000-0000-4000-${prefix}-${String(++n).padStart(12, '0')}`;
}

async function phone(prefix: string, clock: () => Date): Promise<RepositoryDeps> {
  const db: AppDb = await createTestDb();
  seedExerciseLibrary(db, library);
  return { db, now: clock, newId: idsFrom(prefix) };
}

/** One sync round like useOutboxSync: push, pull, and push again when the pull queued something. */
async function sync(deps: RepositoryDeps, server: ReturnType<typeof createFakeCloud>) {
  await pushOutbox(deps.db, server.remote, deps.now, USER);
  const pulled = await pullOwnData(deps.db, server.remote, USER, { full: true, now: () => deps.now().getTime(), newId: deps.newId });
  if (!pulled.ok) throw new Error(pulled.code);
  if (pulled.value.requeued > 0) await pushOutbox(deps.db, server.remote, deps.now, USER);
}

describe('#242 a workout edited on one phone and deleted on another', () => {
  test('Given a workout deleted on phone A and edited on phone B before push, when B syncs, then the phones and the server agree and no sync error is left', async () => {
    const server = createFakeCloud({ tombstones: true });
    let clock = T0;
    const a = await phone('a000', () => clock);
    const b = await phone('b000', () => clock);

    // Phone A logs a workout and syncs; phone B gets it.
    const started = startWorkoutFromPlan(a, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 2 }] });
    if (!started.ok) throw new Error(started.code);
    const workoutId = started.value;
    for (const s of getWorkoutView(a.db, workoutId)!.exercises[0]!.sets) updateSet(a, s.id, { weightKg: 100, reps: 5 }, true);
    finishWorkout(a, USER, workoutId);
    await sync(a, server);
    await sync(b, server);
    expect(listFinishedWorkoutIds(b.db, USER)).toEqual([workoutId]);

    // B edits a set offline; A deletes the workout and syncs.
    clock = new Date(T0.getTime() + 60_000);
    const setId = getWorkoutView(b.db, workoutId)!.exercises[0]!.sets[0]!.id;
    updateSet(b, setId, { weightKg: 105, reps: 5 }, true);
    expect(deleteWorkout(a, USER, workoutId).ok).toBe(true);
    await sync(a, server);
    expect(server.table('workouts.workouts').has(workoutId)).toBe(false);

    // B syncs: the edit wins and the whole workout is back on the server.
    clock = new Date(T0.getTime() + 120_000);
    await sync(b, server);
    expect(readOutbox(b.db)).toEqual([]);
    expect(server.table('workouts.workouts').has(workoutId)).toBe(true);
    expect(server.tombstones.has(workoutId)).toBe(false);
    expect(server.table('workouts.sets').size).toBe(2);
    expect(server.table('workouts.sets').get(setId)?.weight_kg).toBe(105);

    // A syncs and gets it back, so both phones show the same workout.
    await sync(a, server);
    expect(readOutbox(a.db)).toEqual([]);
    const onA = getWorkoutView(a.db, workoutId);
    const onB = getWorkoutView(b.db, workoutId);
    expect(onA).not.toBeNull();
    expect(onA).toEqual(onB);
    expect(onA!.exercises[0]!.sets.find((s) => s.id === setId)?.weightKg).toBe(105);
  });

  test('Given a workout deleted on phone A and not edited on phone B, when B syncs, then it is deleted on B too', async () => {
    const server = createFakeCloud({ tombstones: true });
    const a = await phone('a000', () => T0);
    const b = await phone('b000', () => T0);
    const started = startWorkoutFromPlan(a, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 1 }] });
    if (!started.ok) throw new Error(started.code);
    for (const s of getWorkoutView(a.db, started.value)!.exercises[0]!.sets) updateSet(a, s.id, { weightKg: 100, reps: 5 }, true);
    finishWorkout(a, USER, started.value);
    await sync(a, server);
    await sync(b, server);
    expect(listFinishedWorkoutIds(b.db, USER)).toEqual([started.value]);
    expect(deleteWorkout(a, USER, started.value).ok).toBe(true);
    await sync(a, server);

    await sync(b, server);
    expect(listFinishedWorkoutIds(b.db, USER)).toEqual([]);
    expect(server.table('workouts.workouts').size).toBe(0);
    expect(readOutbox(b.db)).toEqual([]);
  });

  test('Given my active workout was deleted on another phone, when I sync and later log a set, then the workout is back on the server and nothing is refused', async () => {
    const server = createFakeCloud({ tombstones: true });
    let clock = T0;
    const b = await phone('b000', () => clock);
    const started = startWorkoutFromPlan(b, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 1 }] });
    if (!started.ok) throw new Error(started.code);
    await sync(b, server);
    await server.remote.remove('workouts.workouts', [started.value]);

    await sync(b, server);
    expect(server.table('workouts.workouts').has(started.value)).toBe(true);

    clock = new Date(T0.getTime() + 60_000);
    const setId = getWorkoutView(b.db, started.value)!.exercises[0]!.sets[0]!.id;
    updateSet(b, setId, { weightKg: 60, reps: 10 }, true);
    await sync(b, server);
    expect(readOutbox(b.db)).toEqual([]);
    expect(server.table('workouts.sets').get(setId)?.weight_kg).toBe(60);
  });

  test('Given the workout and its routine were deleted on phone A and the workout edited on phone B, when B syncs, then the workout comes back without the routine and nothing is refused', async () => {
    const server = createFakeCloud({ tombstones: true });
    let clock = T0;
    const b = await phone('b000', () => clock);
    const ROUTINE = '00000000-0000-4000-c000-000000000001';
    await server.remote.upsert('workouts.routines', [
      { id: ROUTINE, owner_id: USER, name: 'Push A', created_at: T0.toISOString(), updated_at: T0.toISOString() },
    ]);
    await sync(b, server);
    const started = startWorkoutFromPlan(b, USER, { routineId: ROUTINE, exercises: [{ exerciseId: BENCH, sets: 1 }] });
    if (!started.ok) throw new Error(started.code);
    const setId = getWorkoutView(b.db, started.value)!.exercises[0]!.sets[0]!.id;
    updateSet(b, setId, { weightKg: 100, reps: 5 }, true);
    finishWorkout(b, USER, started.value);
    await sync(b, server);
    expect(server.table('workouts.workouts').get(started.value)?.routine_id).toBe(ROUTINE);

    // Phone A deletes the workout and the routine; B edits the set before it syncs.
    await server.remote.remove('workouts.workouts', [started.value]);
    await server.remote.remove('workouts.routines', [ROUTINE]);
    clock = new Date(T0.getTime() + 60_000);
    updateSet(b, setId, { weightKg: 110, reps: 5 }, true);

    await sync(b, server);
    expect(readOutbox(b.db)).toEqual([]);
    expect(server.table('workouts.workouts').get(started.value)?.routine_id).toBeNull();
    expect(server.table('workouts.sets').get(setId)?.weight_kg).toBe(110);
  });
});
