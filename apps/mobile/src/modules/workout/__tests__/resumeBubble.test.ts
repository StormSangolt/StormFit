import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import {
  addExercisesToWorkout,
  finishWorkout,
  formatElapsed,
  getActiveWorkoutStart,
  getWorkoutView,
  type RepositoryDeps,
  updateSet,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const T0 = new Date('2026-12-10T17:00:00.000Z');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('1.11b resume bubble', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises).values({ id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' }).run();
  });

  it('Given an active workout, when I leave the workout view, then the bubble shows the time running', () => {
    startEmptyWorkout(deps, USER);
    const since = getActiveWorkoutStart(db, USER);
    expect(since).toEqual(T0);
    expect(formatElapsed(since!, new Date('2026-12-10T17:12:05.000Z'))).toBe('12:05');
  });

  it('Given no active workout, then no bubble is shown', () => {
    expect(getActiveWorkoutStart(db, USER)).toBeNull();

    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [SQUAT]);
    updateSet(deps, getWorkoutView(db, id)!.exercises[0]!.sets[0]!.id, { weightKg: 100, reps: 5 }, true);
    finishWorkout(deps, USER, id);
    expect(getActiveWorkoutStart(db, USER)).toBeNull();
  });
});
