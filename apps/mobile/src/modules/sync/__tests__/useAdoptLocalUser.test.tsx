import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Pressable, Text, View } from 'react-native';

import type { AppDb } from '@/db';
import { seedExerciseLibrary } from '@/modules/exercises';
import { adoptLocalUser, SYNC_ERRORS, useAdoptLocalUser, useOutboxSync, type RemoteStore } from '@/modules/sync';
import { finishWorkout, getWorkoutView, startWorkoutFromPlan, updateSet, type RepositoryDeps } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';

const OFFLINE_USER = '00000000-0000-4000-8000-000000000001';
const ACCOUNT = '00000000-0000-4000-8000-0000000000aa';
const BENCH = TEST_BENCH_ID;
const T0 = new Date('2026-12-10T17:00:00.000Z');
const library = TEST_EXERCISES;

function sequentialIds(): () => string {
  let n = 100;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

function Harness({
  db,
  remote,
  adopt,
}: {
  db: AppDb;
  remote: RemoteStore;
  adopt: typeof adoptLocalUser;
}) {
  const adoption = useAdoptLocalUser(db, OFFLINE_USER, ACCOUNT, true, adopt);
  useOutboxSync(db, adoption.ready ? remote : null, ACCOUNT);

  if (adoption.errorCode) {
    return (
      <View>
        <Text testID="adopt-error">{adoption.errorCode}</Text>
        <Pressable testID="adopt-retry" onPress={adoption.retry}>
          <Text>Retry</Text>
        </Pressable>
      </View>
    );
  }
  return <Text testID="adopt-ready">ready</Text>;
}

describe('sync waits for offline data adoption', () => {
  let db: AppDb;

  beforeEach(async () => {
    db = await createTestDb();
    const deps: RepositoryDeps = { db, now: () => T0, newId: sequentialIds() };
    seedExerciseLibrary(db, library);

    const started = startWorkoutFromPlan(deps, OFFLINE_USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 1 }] });
    if (!started.ok) throw new Error(started.code);
    const set = getWorkoutView(db, started.value)?.exercises[0]?.sets[0];
    if (!set) throw new Error('no set');
    updateSet(deps, set.id, { weightKg: 80, reps: 8 }, true);
    finishWorkout(deps, OFFLINE_USER, started.value);
  });

  test('Given adoption fails, when startup runs, then sync does not push and retry adopts and pushes with the account owner', async () => {
    const pushedOwners: unknown[] = [];
    const remote: RemoteStore = {
      async upsert(entity, batch) {
        if (entity === 'workouts.workouts') {
          for (const row of batch) pushedOwners.push(row.user_id);
        }
        return { ok: true };
      },
      async remove() {
        return { ok: true };
      },
    };

    let shouldFail = true;
    const flakyAdopt: typeof adoptLocalUser = (targetDb, from, to) => {
      if (shouldFail) throw new Error('database is locked');
      return adoptLocalUser(targetDb, from, to);
    };

    await render(<Harness db={db} remote={remote} adopt={flakyAdopt} />);

    expect(screen.getByTestId('adopt-error').props.children).toBe(SYNC_ERRORS.adoptFailed.code);
    expect(pushedOwners).toEqual([]);

    shouldFail = false;
    await fireEvent.press(screen.getByTestId('adopt-retry'));

    expect(screen.getByTestId('adopt-ready')).toBeTruthy();
    await waitFor(() => expect(pushedOwners).toEqual([ACCOUNT]));
  });
});
