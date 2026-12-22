import { count, eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { sets, workoutExercises, workouts } from '@/db/schema';
import { OFFLINE_USER_ID } from '@/lib/offlineMode';
import { seedExerciseLibrary } from '@/modules/exercises';
import { type HevyFile, importHevyWorkouts, parseHevyCsv } from '@/modules/hevyImport';
import { adoptLocalUser, pushOutbox, readOutbox } from '@/modules/sync';
import {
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

const ALICE = '00000000-0000-4000-8000-0000000000aa';
const BOB = '00000000-0000-4000-8000-0000000000bb';
const TODAY = new Date('2026-12-10T17:00:00.000Z');
const { readFileSync } = jest.requireActual('fs') as { readFileSync: (path: string, encoding: 'utf8') => string };
const SAMPLE = readFileSync('src/modules/hevyImport/__tests__/fixtures/hevy-sample.csv', 'utf8');
const library = TEST_EXERCISES;

function parsedSample(): HevyFile {
  const parsed = parseHevyCsv(SAMPLE);
  if (!parsed.ok) throw new Error(parsed.code);
  return parsed.value;
}

async function phone(): Promise<{ db: AppDb; deps: RepositoryDeps }> {
  const db = await createTestDb();
  seedExerciseLibrary(db, library);
  let n = 0;
  return { db, deps: { db, now: () => TODAY, newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` } };
}

const localCounts = (db: AppDb) => ({
  workouts: db.select({ n: count() }).from(workouts).get()!.n,
  exercises: db.select({ n: count() }).from(workoutExercises).get()!.n,
  sets: db.select({ n: count() }).from(sets).get()!.n,
});

describe('#205 / #204 Hevy workouts imported offline get the account ids when moved to the account', () => {
  test('#205 Given two phones that import the same start time offline and adopt to two different accounts, when both sync, then both accounts sync without conflict', async () => {
    const server = createFakeCloud();
    const a = await phone();
    const b = await phone();
    importHevyWorkouts(a.deps, OFFLINE_USER_ID, parsedSample());
    importHevyWorkouts(b.deps, OFFLINE_USER_ID, parsedSample());

    adoptLocalUser(a.db, OFFLINE_USER_ID, ALICE);
    adoptLocalUser(b.db, OFFLINE_USER_ID, BOB);
    const pushedA = await pushOutbox(a.db, server.remoteFor(ALICE), undefined, ALICE);
    const pushedB = await pushOutbox(b.db, server.remoteFor(BOB), undefined, BOB);

    expect(pushedA.failedCode).toBeUndefined();
    expect(pushedB.failedCode).toBeUndefined();
    expect(readOutbox(a.db)).toHaveLength(0);
    expect(readOutbox(b.db)).toHaveLength(0);
    expect(server.countOf('workouts.workouts', ALICE)).toBe(2);
    expect(server.countOf('workouts.workouts', BOB)).toBe(2);
    expect(server.countOf('workouts.sets', BOB)).toBe(10);
  });

  test('#204 Given the account phone imported file F, and another phone imported F offline, when that phone signs in and adopts, then the account has each workout once', async () => {
    const server = createFakeCloud();
    const accountPhone = await phone();
    importHevyWorkouts(accountPhone.deps, ALICE, parsedSample());
    await pushOutbox(accountPhone.db, server.remoteFor(ALICE), undefined, ALICE);

    const offlinePhone = await phone();
    importHevyWorkouts(offlinePhone.deps, OFFLINE_USER_ID, parsedSample());
    adoptLocalUser(offlinePhone.db, OFFLINE_USER_ID, ALICE);
    const pushed = await pushOutbox(offlinePhone.db, server.remoteFor(ALICE), undefined, ALICE);

    expect(pushed.failedCode).toBeUndefined();
    expect(server.countOf('workouts.workouts', ALICE)).toBe(2);
    expect(server.countOf('workouts.workout_exercises', ALICE)).toBe(localCounts(accountPhone.db).exercises);
    expect(server.countOf('workouts.sets', ALICE)).toBe(10);
    // Both phones now hold the same ids, so pulling later merges instead of adding.
    expect(listFinishedWorkoutIds(offlinePhone.db, ALICE).sort()).toEqual(listFinishedWorkoutIds(accountPhone.db, ALICE).sort());
  });

  test('Given an offline import that was edited before signing in, when it is adopted, then the edit and all sets are kept under the new ids', async () => {
    const p = await phone();
    importHevyWorkouts(p.deps, OFFLINE_USER_ID, parsedSample());
    const [workoutId] = listFinishedWorkoutIds(p.db, OFFLINE_USER_ID);
    const set = getWorkoutView(p.db, workoutId!)!.exercises[0]!.sets[0]!;
    updateSet(p.deps, set.id, { weightKg: 123 }, true);
    const before = localCounts(p.db);

    adoptLocalUser(p.db, OFFLINE_USER_ID, ALICE);

    expect(localCounts(p.db)).toEqual(before);
    expect(p.db.select().from(workouts).where(eq(workouts.id, workoutId!)).get()).toBeUndefined();
    const weights = p.db.select({ w: sets.weightKg }).from(sets).all().map((r) => r.w);
    expect(weights).toContain(123);
    // Every queued row names a row that exists locally.
    const ids = new Set([
      ...p.db.select({ id: workouts.id }).from(workouts).all().map((r) => r.id),
      ...p.db.select({ id: workoutExercises.id }).from(workoutExercises).all().map((r) => r.id),
      ...p.db.select({ id: sets.id }).from(sets).all().map((r) => r.id),
    ]);
    expect(readOutbox(p.db).every((r) => ids.has(r.entityId))).toBe(true);
    // Payloads name the new ids and the parents' new ids.
    for (const row of readOutbox(p.db)) {
      const payload = JSON.parse(row.payload) as Record<string, unknown>;
      expect(payload.id).toBe(row.entityId);
      for (const parent of ['workout_id', 'workout_exercise_id']) {
        if (parent in payload) expect(ids.has(String(payload[parent]))).toBe(true);
      }
    }
  });

  test('Given an offline import whose start no longer matches this time zone, when it is adopted, then it still gets the account id', async () => {
    const server = createFakeCloud();
    const accountPhone = await phone();
    importHevyWorkouts(accountPhone.deps, ALICE, parsedSample());
    await pushOutbox(accountPhone.db, server.remoteFor(ALICE), undefined, ALICE);

    // Imported one hour further west: same wall clock text, start an hour later.
    const p = await phone();
    const elsewhere = parsedSample();
    for (const w of elsewhere.workouts) {
      w.startedAt = new Date(w.startedAt.getTime() + 3_600_000);
      w.endedAt = new Date(w.endedAt.getTime() + 3_600_000);
    }
    importHevyWorkouts(p.deps, OFFLINE_USER_ID, elsewhere);
    adoptLocalUser(p.db, OFFLINE_USER_ID, ALICE);
    await pushOutbox(p.db, server.remoteFor(ALICE), undefined, ALICE);

    expect(listFinishedWorkoutIds(p.db, ALICE).sort()).toEqual(listFinishedWorkoutIds(accountPhone.db, ALICE).sort());
    expect(server.countOf('workouts.workouts', ALICE)).toBe(2);
  });

  test('Given a workout logged in the app offline (not imported), when it is adopted, then its ids are kept', async () => {
    const p = await phone();
    const started = startWorkoutFromPlan(p.deps, OFFLINE_USER_ID, {
      routineId: null,
      exercises: [{ exerciseId: TEST_BENCH_ID, sets: 1 }],
    });
    if (!started.ok) throw new Error(started.code);
    const set = getWorkoutView(p.db, started.value)!.exercises[0]!.sets[0]!;
    updateSet(p.deps, set.id, { weightKg: 80, reps: 8 }, true);
    finishWorkout(p.deps, OFFLINE_USER_ID, started.value);

    adoptLocalUser(p.db, OFFLINE_USER_ID, ALICE);
    adoptLocalUser(p.db, OFFLINE_USER_ID, ALICE);

    expect(listFinishedWorkoutIds(p.db, ALICE)).toEqual([started.value]);
  });

  test('Given the account already has the same import on this phone, when the offline copy is adopted, then the workout is there once', async () => {
    const p = await phone();
    importHevyWorkouts(p.deps, ALICE, parsedSample());
    importHevyWorkouts(p.deps, OFFLINE_USER_ID, parsedSample());

    adoptLocalUser(p.db, OFFLINE_USER_ID, ALICE);

    const accountIds = listFinishedWorkoutIds(p.db, ALICE);
    adoptLocalUser(p.db, OFFLINE_USER_ID, ALICE);

    expect(localCounts(p.db)).toMatchObject({ workouts: 2, sets: 10 });
    expect(listFinishedWorkoutIds(p.db, ALICE).sort()).toEqual(accountIds.sort());
    // The dropped copy leaves nothing queued under its old ids.
    const ids = new Set(p.db.select({ id: sets.id }).from(sets).all().map((r) => r.id));
    expect(readOutbox(p.db).filter((r) => r.entity === 'workouts.sets').every((r) => ids.has(r.entityId))).toBe(true);
  });

  test('Given the account has the same import on this phone and the offline copy was edited, when it is adopted, then the edit is kept', async () => {
    const p = await phone();
    importHevyWorkouts(p.deps, ALICE, parsedSample());
    importHevyWorkouts(p.deps, OFFLINE_USER_ID, parsedSample());
    const [offlineWorkout] = listFinishedWorkoutIds(p.db, OFFLINE_USER_ID);
    const set = getWorkoutView(p.db, offlineWorkout!)!.exercises[0]!.sets[0]!;
    updateSet(p.deps, set.id, { weightKg: 123 }, true);

    adoptLocalUser(p.db, OFFLINE_USER_ID, ALICE);

    expect(listFinishedWorkoutIds(p.db, ALICE)).toHaveLength(3);
    expect(p.db.select({ w: sets.weightKg }).from(sets).all().map((r) => r.w)).toContain(123);
  });
});
