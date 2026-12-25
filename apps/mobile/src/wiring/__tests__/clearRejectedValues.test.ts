import { renderHook } from '@testing-library/react-native';
import { eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises, sets, workoutExercises, workouts } from '@/db/schema';
import { seedExerciseLibrary } from '@/modules/exercises';
import { adoptLocalUser, pushOutbox, readOutbox, type RemoteStore } from '@/modules/sync';
import { clearRejectedValues, type RepositoryDeps, saveWorkout, SET_FIELD_MAX, type SetValues } from '@/modules/workout';
import { createFakeCloud } from '@/test/fakeCloud';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';

import { useClearRejectedValues } from '../clearRejectedValues';
import { getWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-0000000000aa';
const OTHER_USER = '00000000-0000-4000-8000-0000000000bb';
const OFFLINE_USER = '00000000-0000-4000-8000-000000000001';
const WEIGHTED_PULL_UP = 'f0000000-0000-4000-8000-000000000901';
const START = new Date('2026-12-01T17:00:00.000Z');
const END = new Date('2026-12-01T18:00:00.000Z');
const NOW = new Date('2026-12-22T08:00:00.000Z');
const LONG_TITLE = `${'🏋'.repeat(199)}abc`; // 202 characters

const EMPTY: SetValues = { weightKg: null, reps: null, durationS: null, distanceM: null };

describe('values the server refuses, from Hevy imports before #160 (#166)', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    let n = 0;
    deps = { db, now: () => NOW, newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
    seedExerciseLibrary(db, TEST_EXERCISES);
    db.insert(exercises).values({ id: WEIGHTED_PULL_UP, name: 'Pull Up (Weighted)', type: 'bodyweight_weighted' }).run();
  });

  /** A finished workout as the old import saved it: written and queued without checking the values. */
  function oldImport(values: Partial<SetValues>[], { userId = USER, title = 'Push', exerciseId = TEST_BENCH_ID } = {}): string {
    const id = deps.newId();
    saveWorkout(deps, {
      id,
      userId,
      routineId: null,
      title,
      startedAt: START,
      endedAt: END,
      notes: null,
      visibility: 'private',
      exercises: [
        {
          id: deps.newId(),
          exerciseId,
          position: 0,
          notes: null,
          sets: values.map((v, position) => ({ id: deps.newId(), position, setKind: 'normal', ...EMPTY, ...v, completedAt: END })),
        },
      ],
    });
    return id;
  }

  const setsOf = (workoutId: string) => getWorkout(db, workoutId)!.exercises[0]!.sets;
  const snapshot = () => ({
    workouts: db.select().from(workouts).all(),
    exercises: db.select().from(workoutExercises).all(),
    sets: db.select().from(sets).all(),
    outbox: readOutbox(db),
  });

  /** The fake server plus the check constraints of `workouts.workouts` and `workouts.sets`. */
  function strictServer() {
    const cloud = createFakeCloud();
    const remote = cloud.remoteFor(USER);
    const columns = [
      ['weight_kg', SET_FIELD_MAX.weightKg],
      ['reps', SET_FIELD_MAX.reps],
      ['duration_s', SET_FIELD_MAX.durationS],
      ['distance_m', SET_FIELD_MAX.distanceM],
    ] as const;
    const refused = (row: Record<string, unknown>) =>
      Array.from(String(row.title ?? '')).length > 200 ||
      columns.some(([column, max]) => typeof row[column] === 'number' && (row[column] < 0 || row[column] > max));
    const strict: RemoteStore = {
      ...remote,
      upsert: async (entity, rows) =>
        rows.some(refused) ? { ok: false, status: 400, message: 'violates check constraint' } : remote.upsert(entity, rows),
    };
    return { cloud, remote: strict };
  }

  test('Given sets with negative or too large numbers, when cleared, then only those numbers are emptied and no set is deleted', () => {
    const id = oldImport([
      { weightKg: -20, reps: 5 },
      { weightKg: 10_000, reps: 8 },
      { weightKg: 80, reps: -1 },
      { weightKg: 60, reps: 3, durationS: -5, distanceM: 10_000_000 },
      { weightKg: SET_FIELD_MAX.weightKg, reps: 0 },
    ]);

    expect(clearRejectedValues(deps, USER)).toEqual({ sets: 4, titles: 0 });

    expect(setsOf(id)).toMatchObject([
      { ...EMPTY, reps: 5 },
      { ...EMPTY, reps: 8 },
      { ...EMPTY, weightKg: 80 },
      { ...EMPTY, weightKg: 60, reps: 3 },
      { ...EMPTY, weightKg: SET_FIELD_MAX.weightKg, reps: 0 },
    ]);
  });

  test('Given a ticked set, when a required value is emptied, then it is unticked; when only an optional one is, then it stays ticked', () => {
    const bench = oldImport([{ weightKg: -20, reps: 5 }]);
    const pullUp = oldImport([{ weightKg: -20, reps: 5 }], { exerciseId: WEIGHTED_PULL_UP });

    clearRejectedValues(deps, USER);

    expect(setsOf(bench)[0]!.completedAt).toBeNull();
    expect(setsOf(pullUp)[0]).toMatchObject({ weightKg: null, reps: 5, completedAt: END });
  });

  test('Given a ticked set that already lacked a required value, when another value is emptied, then it stays ticked', () => {
    const id = oldImport([{ reps: 5, distanceM: -1 }]);

    clearRejectedValues(deps, USER);

    expect(setsOf(id)[0]).toMatchObject({ reps: 5, distanceM: null, completedAt: END });
  });

  test('Given a title over 200 characters, when cleared, then it is cut to 200 whole characters', () => {
    const id = oldImport([{ weightKg: 80, reps: 5 }], { title: LONG_TITLE });
    const allowed = oldImport([{ weightKg: 80, reps: 5 }], { title: '🏋'.repeat(200) });

    expect(clearRejectedValues(deps, USER)).toEqual({ sets: 0, titles: 1 });

    expect(getWorkout(db, id)!.title).toBe(`${'🏋'.repeat(199)}a`);
    expect(getWorkout(db, allowed)!.title).toBe('🏋'.repeat(200));
  });

  test('Given rows the server refused and that wait in backoff, when cleared, then the next push sends everything', async () => {
    const { cloud, remote } = strictServer();
    oldImport([{ weightKg: -20, reps: 5 }, { weightKg: 80, reps: 5 }]);
    const long = oldImport([{ weightKg: 70, reps: 5 }], { title: LONG_TITLE });
    await pushOutbox(db, remote, () => NOW, USER);
    // Before: the bad set, and the workout with the long title with its exercise and set, are stuck.
    expect(readOutbox(db)).toHaveLength(4);
    expect(readOutbox(db).every((r) => r.nextRetryAt !== null)).toBe(true);

    clearRejectedValues(deps, USER);
    const result = await pushOutbox(db, remote, () => NOW, USER);

    expect(result).toEqual({ pushed: 4 });
    expect(readOutbox(db)).toEqual([]);
    expect(cloud.countOf('workouts.sets')).toBe(3);
    expect(cloud.table('workouts.workouts').get(long)!.title).toBe(`${'🏋'.repeat(199)}a`);
  });

  test('Given valid rows, an active workout and another user, when cleared, then they are untouched, and a second run changes nothing', () => {
    oldImport([{ weightKg: 80, reps: 5 }]);
    oldImport([{ weightKg: -20, reps: 5 }], { userId: OTHER_USER, title: LONG_TITLE });
    const active = oldImport([{ weightKg: -20, reps: 5 }], { title: LONG_TITLE });
    db.update(workouts).set({ endedAt: null }).where(eq(workouts.id, active)).run();
    const before = snapshot();

    expect(clearRejectedValues(deps, USER)).toEqual({ sets: 0, titles: 0 });
    expect(snapshot()).toEqual(before);

    oldImport([{ weightKg: -20, reps: 5 }], { title: LONG_TITLE });
    expect(clearRejectedValues(deps, USER)).toEqual({ sets: 1, titles: 1 });
    const cleared = snapshot();
    expect(clearRejectedValues(deps, USER)).toEqual({ sets: 0, titles: 0 });
    expect(snapshot()).toEqual(cleared);
  });

  test('Given data imported offline, when the account signs in, then it is cleared before it moves and is accepted by the server', async () => {
    const { cloud, remote } = strictServer();
    oldImport([{ weightKg: -20, reps: 5 }], { userId: OFFLINE_USER, title: LONG_TITLE });

    const hook = await renderHook(() => useClearRejectedValues(deps, USER, OFFLINE_USER));
    await hook.unmount();
    adoptLocalUser(db, OFFLINE_USER, USER);
    await pushOutbox(db, remote, () => NOW, USER);

    expect(readOutbox(db)).toEqual([]);
    expect(cloud.countOf('workouts.workouts', USER)).toBe(1);
    expect(cloud.countOf('workouts.sets')).toBe(1);
  });
});
