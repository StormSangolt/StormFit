import { act, renderHook } from '@testing-library/react-native';

import { useOutboxSync, type SyncRemote } from '@/modules/sync';
import { sets } from '@/db/schema';
import { seedExerciseLibrary } from '@/modules/exercises';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';

const USER = '00000000-0000-4000-8000-000000000001';

test('Given data the pulled rows point to (#365), when a round pulls, then the pull waits for it', async () => {
  const db = await createTestDb();
  const steps: string[] = [];
  let done: () => void = () => {};
  const beforePull = () => {
    steps.push('before');
    return new Promise<boolean>((resolve) => (done = () => resolve(true)));
  };
  const remote: SyncRemote = {
    upsert: async () => ({ ok: true }),
    remove: async () => ({ ok: true }),
    fetchOwnData: async () => {
      steps.push('pull');
      return {
        ok: true,
        data: { exercises: [], routines: [], routineExercises: [], workouts: [], workoutExercises: [], sets: [], bodyMeasurements: [], tombstones: [] },
      };
    },
  };
  const hook = await renderHook(() => useOutboxSync(db, remote, USER, undefined, beforePull));
  await act(async () => {});
  expect(steps).toEqual(['before']);
  await act(async () => done());
  expect(steps).toEqual(['before', 'pull']);
  await hook.unmount();
});

test('Given a pulled workout with an exercise this phone lacks (#365), when a round pulls, then the library is fetched and the workout is complete at once', async () => {
  const db = await createTestDb();
  const T = '2026-12-20T10:00:00.000Z';
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const stamps = { created_at: T, updated_at: T, server_updated_at: T };
  const data = {
    exercises: [],
    routines: [],
    routineExercises: [],
    workouts: [{ id: id(10), user_id: USER, routine_id: null, name: 'Push', started_at: T, ended_at: T, ...stamps }],
    workoutExercises: [{ id: id(11), workout_id: id(10), exercise_id: TEST_BENCH_ID, position: 0, note: null, superset_id: null, ...stamps }],
    sets: [{ id: id(12), workout_exercise_id: id(11), position: 0, set_type: 'normal', weight_kg: 80, reps: 8, completed_at: T, ...stamps }],
    bodyMeasurements: [],
    tombstones: [],
  };
  const forced: boolean[] = [];
  const beforePull = async (force: boolean) => {
    forced.push(force);
    if (!force) return false;
    seedExerciseLibrary(db, TEST_EXERCISES);
    return true;
  };
  let pulls = 0;
  const remote: SyncRemote = {
    upsert: async () => ({ ok: true }),
    remove: async () => ({ ok: true }),
    fetchOwnData: async () => (pulls++, { ok: true, data }),
  };
  const hook = await renderHook(() => useOutboxSync(db, remote, USER, undefined, beforePull));
  await act(async () => {});
  expect(forced).toEqual([false, true]);
  expect(pulls).toBe(2);
  expect(db.select().from(sets).all()).toHaveLength(1);
  await hook.unmount();
});
