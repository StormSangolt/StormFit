import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { firstFinishedWorkoutAt, listWorkoutDates, loadWorkoutsInRange } from '@/modules/stats';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  getWorkoutView,
  type RepositoryDeps,
  updateSet,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER_USER = '00000000-0000-4000-8000-000000000002';
const BENCH = 'fee12acb-75aa-5991-ad21-fc490ba2b131';

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

async function seed() {
  const db: AppDb = await createTestDb();
  let clock = new Date('2026-12-01T17:00:00.000Z');
  const deps: RepositoryDeps = { db, now: () => clock, newId: sequentialIds() };
  db.insert(exercises)
    .values([{ id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps', primaryMuscles: ['chest'], secondaryMuscles: [] }])
    .run();

  const workout = (userId: string, startedAt: string, finish: boolean) => {
    clock = new Date(startedAt);
    const id = startEmptyWorkout(deps, userId);
    addExercisesToWorkout(deps, userId, id, [BENCH]);
    updateSet(deps, addSet(deps, getWorkoutView(db, id)!.exercises[0]!.id), { weightKg: 100, reps: 5 }, true);
    if (finish) {
      clock = new Date(new Date(startedAt).getTime() + 60 * 60 * 1000);
      finishWorkout(deps, userId, id);
    }
    return id;
  };

  return {
    db,
    old: workout(USER, '2026-12-01T17:00:00.000Z', true),
    recent: workout(USER, '2026-12-10T17:00:00.000Z', true),
    active: workout(USER, '2026-12-11T17:00:00.000Z', false),
    other: workout(OTHER_USER, '2026-12-10T19:00:00.000Z', true),
  };
}

describe('Statistikk reads only the chosen period (#45)', () => {
  test('Given finished, unfinished and other users workouts, when loading a range, then only the users finished workouts in the range are returned', async () => {
    const { db, recent } = await seed();

    const loaded = loadWorkoutsInRange(db, USER, {
      from: new Date('2026-12-05T00:00:00.000Z'),
      to: new Date('2026-12-12T23:59:59.000Z'),
    });

    expect(loaded.map((w) => w.id)).toEqual([recent]);
    expect(loaded[0]!.exercises[0]!.sets).toHaveLength(1);
  });

  test('Given a workout that starts exactly on the range bounds, when loading, then it is included', async () => {
    const { db, recent } = await seed();
    const at = new Date('2026-12-10T17:00:00.000Z');

    expect(loadWorkoutsInRange(db, USER, { from: at, to: at }).map((w) => w.id)).toEqual([recent]);
  });

  test('Given workouts over several days, when asking for the first one, then the oldest finished workout of the user is returned', async () => {
    const { db } = await seed();

    expect(firstFinishedWorkoutAt(db, USER)).toEqual(new Date('2026-12-01T17:00:00.000Z'));
    expect(firstFinishedWorkoutAt(db, OTHER_USER)).toEqual(new Date('2026-12-10T19:00:00.000Z'));
  });

  test('Given finished, unfinished and other users workouts, when listing training days, then only the users finished workouts count (#109)', async () => {
    const { db } = await seed();

    expect(listWorkoutDates(db, USER).map((d) => d.toISOString()).sort()).toEqual([
      '2026-12-01T17:00:00.000Z',
      '2026-12-10T17:00:00.000Z',
    ]);
  });

  test('Given a user without finished workouts, when asking for the first one, then it is null', async () => {
    const db: AppDb = await createTestDb();

    expect(firstFinishedWorkoutAt(db, USER)).toBeNull();
  });
});
