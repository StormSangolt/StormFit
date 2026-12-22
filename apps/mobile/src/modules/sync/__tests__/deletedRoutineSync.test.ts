import { eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { routines, workouts } from '@/db/schema';
import { seedExerciseLibrary } from '@/modules/exercises';
import { deleteRoutine, getRoutine, saveRoutine } from '@/modules/routines';
import { pullOwnData, pushOutbox, readOutbox } from '@/modules/sync';
import { finishWorkout, getWorkoutView, startWorkoutFromPlan, updateSet, type RepositoryDeps } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';
import { createFakeCloud } from '@/test/fakeCloud';

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = TEST_BENCH_ID;
const T0 = new Date('2026-12-13T17:00:00.000Z');
const now = () => T0;

function idsFrom(prefix: string): () => string {
  let n = 0;
  return () => `00000000-0000-4000-${prefix}-${String(++n).padStart(12, '0')}`;
}

async function phone(prefix: string): Promise<RepositoryDeps> {
  const db: AppDb = await createTestDb();
  seedExerciseLibrary(db, TEST_EXERCISES);
  return { db, now, newId: idsFrom(prefix) };
}

type Server = ReturnType<typeof createFakeCloud>;

const push = (deps: RepositoryDeps, server: Server) => pushOutbox(deps.db, server.remote, now, USER);

async function pull(deps: RepositoryDeps, server: Server) {
  const pulled = await pullOwnData(deps.db, server.remote, USER, { full: true, now: () => T0.getTime(), newId: deps.newId });
  if (!pulled.ok) throw new Error(pulled.code);
  return pulled.value;
}

function startFrom(deps: RepositoryDeps, routineId: string): string {
  const started = startWorkoutFromPlan(deps, USER, { routineId, exercises: [{ exerciseId: BENCH, sets: 2 }] });
  if (!started.ok) throw new Error(started.code);
  for (const s of getWorkoutView(deps.db, started.value)!.exercises[0]!.sets) updateSet(deps, s.id, { weightKg: 100, reps: 5 }, true);
  return started.value;
}

const localWorkout = (deps: RepositoryDeps, id: string) => deps.db.select().from(workouts).where(eq(workouts.id, id)).get();

/** Phones A and B, both with the same synced routine. */
async function twoPhonesWithRoutine() {
  const server = createFakeCloud({ tombstones: true });
  const a = await phone('a000');
  const b = await phone('b000');
  const saved = saveRoutine(a, USER, { name: 'Push A', exercises: [{ exerciseId: BENCH, targetSets: 2 }] });
  if (!saved.ok) throw new Error(saved.code);
  await push(a, server);
  await pull(b, server);
  expect(getRoutine(b.db, USER, saved.value)).not.toBeNull();
  return { server, a, b, routineId: saved.value };
}

describe('#65 a routine deleted on one phone while another has an unsent workout from it', () => {
  test.each([
    ['active', false],
    ['finished', true],
  ])('Given a workout (%s) from the routine, refused with 409, when the pull applies the tombstone, then the link is cleared here and in the outbox and the next push syncs everything', async (_name, finished) => {
    const { server, a, b, routineId } = await twoPhonesWithRoutine();
    const workoutId = startFrom(b, routineId);
    if (finished) finishWorkout(b, USER, workoutId);
    expect(deleteRoutine(a, USER, routineId).ok).toBe(true);
    await push(a, server);

    // B is back online: the server refuses the workout, and then its exercise and sets.
    expect((await push(b, server)).status).toBe(409);
    expect(readOutbox(b.db)).toHaveLength(4);
    expect(readOutbox(b.db).every((r) => r.attempts === 1 && r.nextRetryAt !== null)).toBe(true);

    expect((await pull(b, server)).requeued).toBe(1);
    expect(localWorkout(b, workoutId)?.routineId).toBeNull();
    expect(getRoutine(b.db, USER, routineId)).toBeNull();
    const queued = readOutbox(b.db);
    expect(JSON.parse(queued.find((r) => r.entity === 'workouts.workouts')!.payload)).toMatchObject({ id: workoutId, routine_id: null });
    expect(queued.every((r) => r.attempts === 0 && r.lastError === null && r.nextRetryAt === null)).toBe(true);

    // The clock has not moved, so nothing here waits for backoff.
    expect(await push(b, server)).toEqual({ pushed: 4 });
    expect(readOutbox(b.db)).toEqual([]);
    expect(server.table('workouts.workouts').get(workoutId)?.routine_id).toBeNull();
    expect(server.table('workouts.sets').size).toBe(2);
  });

  test('Given a phone that already deleted the routine but kept the link, when it pulls everything, then the stuck workout syncs', async () => {
    const { server, a, b, routineId } = await twoPhonesWithRoutine();
    const workoutId = startFrom(b, routineId);
    deleteRoutine(a, USER, routineId);
    await push(a, server);
    await push(b, server);
    b.db.delete(routines).where(eq(routines.id, routineId)).run(); // what the pull did before #65

    await pull(b, server);
    expect(await push(b, server)).toEqual({ pushed: 4 });
    expect(server.table('workouts.workouts').get(workoutId)?.routine_id).toBeNull();
  });

  test('Given a synced workout from the routine, when the pull applies the tombstone, then the link is cleared without queueing anything', async () => {
    const { server, a, b, routineId } = await twoPhonesWithRoutine();
    const workoutId = startFrom(b, routineId);
    await push(b, server);
    deleteRoutine(a, USER, routineId);
    await push(a, server);

    expect((await pull(b, server)).requeued).toBe(0);
    expect(localWorkout(b, workoutId)?.routineId).toBeNull();
    expect(readOutbox(b.db)).toEqual([]);
  });

  test('Given the routine has its own unsent change here, when the pull sees the tombstone, then the workout keeps the link and both sync', async () => {
    const { server, a, b, routineId } = await twoPhonesWithRoutine();
    const workoutId = startFrom(b, routineId);
    deleteRoutine(a, USER, routineId);
    await push(a, server);
    expect(saveRoutine(b, USER, { id: routineId, name: 'Push B', exercises: [{ exerciseId: BENCH, targetSets: 2 }] }).ok).toBe(true);

    await pull(b, server);
    expect(localWorkout(b, workoutId)?.routineId).toBe(routineId);
    await push(b, server);
    expect(server.table('workouts.routines').get(routineId)?.name).toBe('Push B');
    expect(server.table('workouts.workouts').get(workoutId)?.routine_id).toBe(routineId);
  });
});
