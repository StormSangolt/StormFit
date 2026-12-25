import { eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises, outbox, sets, workoutExercises } from '@/db/schema';
import {
  addExercisesToWorkout,
  addSet,
  discardWorkout,
  finishWorkout,
  getActiveWorkoutId,
  getWorkoutView,
  listFinishedWorkoutIds,
  type RepositoryDeps,
  summarizeWorkout,
  updateSet,
  WORKOUT_ERRORS,
} from '@/modules/workout';
import { readOutbox } from '@/modules/sync';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER_USER = '00000000-0000-4000-8000-000000000002';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000002';
const T0 = new Date('2026-12-10T17:00:00.000Z');
const T_END = new Date('2026-12-10T17:52:30.000Z');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('1.8 finish and save the workout', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let clock: Date;
  let workoutId: string;

  const view = () => getWorkoutView(db, workoutId)!;

  beforeEach(async () => {
    db = await createTestDb();
    clock = T0;
    deps = { db, now: () => clock, newId: sequentialIds() };
    db.insert(exercises)
      .values([
        { id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' },
        { id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' },
      ])
      .run();
    workoutId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, workoutId, [SQUAT, BENCH]);
  });

  /** Squat: 100×5 ✓, 100×5 ✓, one empty unticked set. Bench: one unticked set. */
  function logSquat() {
    const squat = view().exercises[0]!;
    updateSet(deps, squat.sets[0]!.id, { weightKg: 100, reps: 5 }, true);
    updateSet(deps, addSet(deps, squat.id), {}, true);
    addSet(deps, squat.id);
  }

  it('Given airplane mode and an active workout with two ticked sets, when I tap Finish, then it is listed as saved with the right duration and volume, and the outbox has its rows', () => {
    logSquat();
    clock = T_END;

    expect(finishWorkout(deps, USER, workoutId)).toMatchObject({ ok: true });

    expect(getActiveWorkoutId(db, USER)).toBeNull();
    expect(listFinishedWorkoutIds(db, USER)).toEqual([workoutId]);
    expect(summarizeWorkout(view(), clock)).toEqual({
      durationS: 52 * 60 + 30,
      completedSets: 2,
      workingSets: 2,
      incompleteSets: 0,
      volumeKg: 1000,
    });
    const queued = readOutbox(db);
    const finished = queued.filter((r) => r.entity === 'workouts.workouts').at(-1)!;
    expect(JSON.parse(finished.payload)).toMatchObject({ id: workoutId, ended_at: T_END.toISOString() });
    for (const s of view().exercises.flatMap((e) => e.sets)) {
      expect(queued.some((r) => r.entity === 'workouts.sets' && r.entityId === s.id && r.op === 'upsert')).toBe(true);
    }
  });

  it('Given the clock was set back to before the start, when I finish, then the workout ends at its start, also in the outbox (#68)', () => {
    logSquat();
    clock = new Date(T0.getTime() - 60_000);

    expect(finishWorkout(deps, USER, workoutId)).toMatchObject({ ok: true });

    expect(view().endedAt).toEqual(T0);
    const queued = readOutbox(db).filter((r) => r.entity === 'workouts.workouts').at(-1)!;
    expect(JSON.parse(queued.payload)).toMatchObject({ started_at: T0.toISOString(), ended_at: T0.toISOString() });
  });

  it('drops unticked sets and exercises left without sets', () => {
    logSquat();
    const benchId = view().exercises[1]!.id;

    finishWorkout(deps, USER, workoutId);

    expect(view().exercises.map((e) => [e.name, e.sets.length])).toEqual([['Squat (Barbell)', 2]]);
    expect(db.select().from(workoutExercises).where(eq(workoutExercises.id, benchId)).get()).toBeUndefined();
    const deletes = db.select().from(outbox).where(eq(outbox.op, 'delete')).all();
    expect(deletes.map((d) => d.entity).sort()).toEqual(['workouts.sets', 'workouts.sets', 'workouts.workout_exercises']);
  });

  it('does not finish a workout with no ticked sets', () => {
    expect(finishWorkout(deps, USER, workoutId)).toEqual({ ok: false, code: WORKOUT_ERRORS.noCompletedSets.code });
    expect(getActiveWorkoutId(db, USER)).toBe(workoutId);
  });

  it("does not finish another user's or an already finished workout", () => {
    logSquat();
    expect(finishWorkout(deps, OTHER_USER, workoutId)).toEqual({ ok: false, code: WORKOUT_ERRORS.notActive.code });
    finishWorkout(deps, USER, workoutId);
    expect(finishWorkout(deps, USER, workoutId)).toEqual({ ok: false, code: WORKOUT_ERRORS.notActive.code });
  });

  it('summarizes an active workout, counting unticked sets separately', () => {
    logSquat();
    clock = T_END;
    expect(summarizeWorkout(view(), clock)).toMatchObject({ completedSets: 2, incompleteSets: 2, volumeKg: 1000 });
  });
});

describe('1.8 discard the workout', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises).values({ id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' }).run();
  });

  it('Given an active workout, when I discard it, then it and its sets are gone and only a delete is left for sync', () => {
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [SQUAT]);

    expect(discardWorkout(deps, USER, id)).toMatchObject({ ok: true });

    expect(getWorkoutView(db, id)).toBeNull();
    expect(getActiveWorkoutId(db, USER)).toBeNull();
    expect(db.select().from(sets).all()).toEqual([]);
    expect(readOutbox(db).map((r) => [r.entity, r.entityId, r.op])).toEqual([
      ['workouts.workouts', id, 'delete'],
    ]);
  });

  it("does not discard another user's workout", () => {
    const id = startEmptyWorkout(deps, OTHER_USER);
    expect(discardWorkout(deps, USER, id)).toEqual({ ok: false, code: WORKOUT_ERRORS.notActive.code });
    expect(getWorkoutView(db, id)).not.toBeNull();
  });
});
