import type { AppDb } from '@/db';
import { exercises, outbox } from '@/db/schema';
import {
  addExercisesToWorkout,
  formatElapsed,
  getActiveWorkoutId,
  getWorkoutView,
  type RepositoryDeps,
  saveWorkout,
  WORKOUT_ERRORS,
} from '@/modules/workout';
import { readOutbox } from '@/modules/sync';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER_USER = '00000000-0000-4000-8000-000000000002';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000002';
const START = new Date('2026-12-10T17:00:00.000Z');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('1.6 start an empty workout', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => START, newId: sequentialIds() };
    db.insert(exercises)
      .values([
        { id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' },
        { id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' },
      ])
      .run();
  });

  it('Given no active workout, when I start an empty workout, add squat and reopen the app, then the workout is still active with squat', () => {
    expect(getActiveWorkoutId(db, USER)).toBeNull();

    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [SQUAT]);

    // "Reopen the app": nothing is kept in memory, only the database.
    const activeId = getActiveWorkoutId(db, USER);
    expect(activeId).toBe(id);
    const view = getWorkoutView(db, activeId!);
    expect(view).toMatchObject({ startedAt: START, endedAt: null });
    expect(view!.exercises.map((e) => [e.name, e.sets.length])).toEqual([['Squat (Barbell)', 1]]);
  });

  it('does not start a second workout while one is active', () => {
    const first = startEmptyWorkout(deps, USER);
    expect(startEmptyWorkout(deps, USER)).toBe(first);
  });

  it("does not show another user's workout as mine", () => {
    startEmptyWorkout(deps, OTHER_USER);
    expect(getActiveWorkoutId(db, USER)).toBeNull();
  });

  it('a finished workout is no longer active', () => {
    const id = startEmptyWorkout(deps, USER);
    saveWorkout(deps, { ...getWorkoutView(db, id)!, exercises: [], endedAt: new Date('2026-12-10T18:00:00.000Z') });
    expect(getActiveWorkoutId(db, USER)).toBeNull();
  });

  it('Given squat in the workout, when I add bench twice and squat again, then only bench is added, once, and queued for sync (#146)', () => {
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [SQUAT]);
    addExercisesToWorkout(deps, USER, id, [BENCH, SQUAT, BENCH]);

    const view = getWorkoutView(db, id)!;
    expect(view.exercises.map((e) => [e.position, e.name])).toEqual([
      [0, 'Squat (Barbell)'],
      [1, 'Bench Press (Barbell)'],
    ]);
    const entities = db.select({ entity: outbox.entity }).from(outbox).all().map((r) => r.entity);
    expect(entities.filter((e) => e === 'workouts.workout_exercises')).toHaveLength(2);
    expect(entities.filter((e) => e === 'workouts.sets')).toHaveLength(2);
  });
});

describe('formatElapsed', () => {
  it.each([
    [0, '0:00'],
    [65, '1:05'],
    [3599, '59:59'],
    [3600, '1:00:00'],
    [3723, '1:02:03'],
    [-5, '0:00'],
  ])('%i seconds is %s', (seconds, text) => {
    expect(formatElapsed(START, new Date(START.getTime() + seconds * 1000))).toBe(text);
  });
});

describe('adding exercises checks the workout (review finding)', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => START, newId: sequentialIds() };
    db.insert(exercises).values({ id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' }).run();
  });

  it("Given another user's active workout, when I add exercises to it, then nothing is written", () => {
    const theirs = startEmptyWorkout(deps, OTHER_USER);
    const outboxBefore = readOutbox(db).length;

    expect(addExercisesToWorkout(deps, USER, theirs, [SQUAT])).toEqual({ ok: false, code: WORKOUT_ERRORS.notActive.code });
    expect(getWorkoutView(db, theirs)!.exercises).toEqual([]);
    expect(readOutbox(db)).toHaveLength(outboxBefore);
  });

  it('Given a finished workout, when a stale screen adds exercises to it, then nothing is written', () => {
    const id = startEmptyWorkout(deps, USER);
    saveWorkout(deps, { ...getWorkoutView(db, id)!, exercises: [], endedAt: new Date('2026-12-10T18:00:00.000Z') });

    expect(addExercisesToWorkout(deps, USER, id, [SQUAT])).toEqual({ ok: false, code: WORKOUT_ERRORS.notActive.code });
    expect(getWorkoutView(db, id)!.exercises).toEqual([]);
  });

  it('Given an unknown workout id, when I add exercises, then nothing is written', () => {
    expect(addExercisesToWorkout(deps, USER, 'no-such-workout', [SQUAT])).toEqual({ ok: false, code: WORKOUT_ERRORS.notActive.code });
  });
});

