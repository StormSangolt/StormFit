import { act, renderHook } from '@testing-library/react-native';

import { useOutboxSync, type SyncRemote } from '@/modules/sync';
import { createTestDb } from '@/test/createTestDb';

const USER = '00000000-0000-4000-8000-000000000001';

test('Given data the pulled rows point to (#365), when a round pulls, then the pull waits for it', async () => {
  const db = await createTestDb();
  const steps: string[] = [];
  let done: () => void = () => {};
  const beforePull = () => {
    steps.push('before');
    return new Promise<void>((resolve) => (done = resolve));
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
