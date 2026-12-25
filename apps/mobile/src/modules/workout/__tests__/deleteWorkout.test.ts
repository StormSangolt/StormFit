import type { AppDb } from '@/db';
import { exercises, sets, workoutExercises } from '@/db/schema';
import {
  addExercisesToWorkout,
  deleteWorkout,
  finishWorkout,
  getWorkoutView,
  listFinishedWorkoutIds,
  type RepositoryDeps,
  updateSet,
  WORKOUT_ERRORS,
} from '@/modules/workout';
import { readOutbox } from '@/modules/sync';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER_USER = '00000000-0000-4000-8000-000000000002';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const T0 = new Date('2026-12-10T17:00:00.000Z');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('1.11c delete a saved workout', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises).values({ id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' }).run();
  });

  const logSavedWorkout = (userId: string) => {
    const id = startEmptyWorkout(deps, userId);
    addExercisesToWorkout(deps, userId, id, [SQUAT]);
    const setId = getWorkoutView(db, id)!.exercises[0]!.sets[0]!.id;
    updateSet(deps, setId, { weightKg: 100, reps: 5 }, true);
    finishWorkout(deps, userId, id);
    return id;
  };

  it('Given a saved workout, when I choose «Slett økt» and confirm, then it is gone from the list after a restart, and the outbox has one delete for it', () => {
    const id = logSavedWorkout(USER);
    expect(listFinishedWorkoutIds(db, USER)).toEqual([id]);

    expect(deleteWorkout(deps, USER, id)).toMatchObject({ ok: true });

    // A restart reads the same SQLite file: nothing of the workout is left in it.
    expect(listFinishedWorkoutIds(db, USER)).toEqual([]);
    expect(getWorkoutView(db, id)).toBeNull();
    expect(db.select().from(workoutExercises).all()).toEqual([]);
    expect(db.select().from(sets).all()).toEqual([]);
    expect(readOutbox(db).map((r) => [r.entity, r.entityId, r.op])).toEqual([
      ['workouts.workouts', id, 'delete'],
    ]);
  });

  it("does not delete another user's workout", () => {
    const id = logSavedWorkout(OTHER_USER);
    expect(deleteWorkout(deps, USER, id)).toEqual({ ok: false, code: WORKOUT_ERRORS.notSaved.code });
    expect(getWorkoutView(db, id)).not.toBeNull();
  });

  it('does not delete the active workout (discard it instead)', () => {
    const id = startEmptyWorkout(deps, USER);
    expect(deleteWorkout(deps, USER, id)).toEqual({ ok: false, code: WORKOUT_ERRORS.notSaved.code });
    expect(getWorkoutView(db, id)).not.toBeNull();
  });
});
