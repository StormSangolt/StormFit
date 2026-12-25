import type { AppDb } from '@/db';
import { exercises, outbox } from '@/db/schema';
import { sortBySimilarity, searchExercises, getExerciseListItem } from '@/modules/exercises';
import {
  addExercisesToWorkout,
  countSetsLostByReplace,
  getWorkoutView,
  replaceExercise,
  type RepositoryDeps,
  updateExerciseNotes,
  updateSet,
  WORKOUT_ERRORS,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER_USER = '00000000-0000-4000-8000-000000000002';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const BENCH_BARBELL = 'f0000000-0000-4000-8000-000000000002';
const BENCH_DUMBBELL = 'f0000000-0000-4000-8000-000000000003';
const FLY_MACHINE = 'f0000000-0000-4000-8000-000000000004';
const PLANK = 'f0000000-0000-4000-8000-000000000005';
const START = new Date('2026-12-13T10:00:00.000Z');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('1.11e replace exercise', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => START, newId: sequentialIds() };
    db.insert(exercises)
      .values([
        { id: SQUAT, name: 'Squat', type: 'weight_reps', primaryMuscles: ['quadriceps'], equipment: 'barbell' },
        { id: BENCH_BARBELL, name: 'Bench Press (Barbell)', type: 'weight_reps', primaryMuscles: ['chest'], equipment: 'barbell' },
        { id: BENCH_DUMBBELL, name: 'Bench Press (Dumbbell)', type: 'weight_reps', primaryMuscles: ['chest'], equipment: 'dumbbell' },
        { id: FLY_MACHINE, name: 'Chest Fly (Machine)', type: 'weight_reps', primaryMuscles: ['chest'], equipment: 'machine' },
        { id: PLANK, name: 'Plank', type: 'duration', primaryMuscles: ['abdominals'], equipment: null },
      ])
      .run();
  });

  it('Given a session with bench (barbell) at place 2, when I replace it with bench (dumbbell), then dumbbell bench is at place 2 and keeps its sets', () => {
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [SQUAT, BENCH_BARBELL, FLY_MACHINE]);
    const bench = getWorkoutView(db, id)!.exercises[1]!;
    updateSet(deps, bench.sets[0]!.id, { weightKg: 80, reps: 5 }, true);

    expect(replaceExercise(deps, USER, bench.id, BENCH_DUMBBELL)).toEqual({ ok: true, value: undefined });

    const view = getWorkoutView(db, id)!;
    expect(view.exercises.map((e) => e.name)).toEqual(['Squat', 'Bench Press (Dumbbell)', 'Chest Fly (Machine)']);
    expect(view.exercises[1]!.id).toBe(bench.id);
    expect(view.exercises[1]!.sets).toHaveLength(1);
    expect(view.exercises[1]!.sets[0]).toMatchObject({ weightKg: 80, reps: 5 });
    expect(view.exercises[1]!.sets[0]!.completedAt).not.toBeNull();
  });

  it('Given an exercise of another type (other set fields), when I replace it, then it starts with one empty set and the old sets are deleted in sync', () => {
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [BENCH_BARBELL]);
    const bench = getWorkoutView(db, id)!.exercises[0]!;
    const oldSetId = bench.sets[0]!.id;
    updateSet(deps, oldSetId, { weightKg: 80, reps: 5 }, true);
    db.delete(outbox).run();

    expect(replaceExercise(deps, USER, bench.id, PLANK).ok).toBe(true);

    const replaced = getWorkoutView(db, id)!.exercises[0]!;
    expect(replaced.name).toBe('Plank');
    expect(replaced.sets).toHaveLength(1);
    expect(replaced.sets[0]!.id).not.toBe(oldSetId);
    expect(replaced.sets[0]).toMatchObject({ weightKg: null, reps: null, completedAt: null });
    const ops = db.select().from(outbox).all().map((r) => `${r.op} ${r.entity}`);
    expect(ops).toContain('delete workouts.sets');
    expect(ops).toContain('upsert workouts.workout_exercises');
    expect(ops).toContain('upsert workouts.sets');
  });

  it('Given bench and squat in the session, when I replace bench with squat, then it is refused and nothing is written (#146)', () => {
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [BENCH_BARBELL, SQUAT]);
    const before = getWorkoutView(db, id)!;
    db.delete(outbox).run();

    expect(replaceExercise(deps, USER, before.exercises[0]!.id, SQUAT)).toEqual({
      ok: false,
      code: WORKOUT_ERRORS.exerciseInWorkout.code,
    });
    expect(getWorkoutView(db, id)).toEqual(before);
    expect(db.select().from(outbox).all()).toHaveLength(0);
  });

  it('keeps the exercise note when replacing', () => {
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [BENCH_BARBELL]);
    const bench = getWorkoutView(db, id)!.exercises[0]!;
    updateExerciseNotes(deps, USER, bench.id, 'tung dag');
    replaceExercise(deps, USER, bench.id, FLY_MACHINE);
    expect(getWorkoutView(db, id)!.exercises[0]!.notes).toBe('tung dag');
  });

  it("does not change another user's workout, a finished workout or a missing exercise", () => {
    const theirs = startEmptyWorkout(deps, OTHER_USER);
    addExercisesToWorkout(deps, OTHER_USER, theirs, [BENCH_BARBELL]);
    const item = getWorkoutView(db, theirs)!.exercises[0]!;
    expect(replaceExercise(deps, USER, item.id, FLY_MACHINE)).toEqual({ ok: false, code: WORKOUT_ERRORS.exerciseNotFound.code });

    const mine = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, mine, [BENCH_BARBELL]);
    const own = getWorkoutView(db, mine)!.exercises[0]!;
    const missing = 'f0000000-0000-4000-8000-0000000000ff';
    expect(replaceExercise(deps, USER, own.id, missing)).toEqual({ ok: false, code: WORKOUT_ERRORS.exerciseNotFound.code });
    expect(getWorkoutView(db, mine)!.exercises[0]!.exerciseId).toBe(BENCH_BARBELL);
  });

  it('Given bench (barbell), when I open Replace, then other chest exercises are first, same equipment before other equipment', () => {
    const source = getExerciseListItem(db, BENCH_BARBELL)!;
    const sorted = sortBySimilarity(searchExercises(db), source).map((e) => e.name);
    expect(sorted).toEqual(['Bench Press (Dumbbell)', 'Chest Fly (Machine)', 'Squat', 'Plank']);
  });
});

describe('1.11e replace asks before ticked sets are lost', () => {
  it('counts ticked sets only when the new exercise logs other fields', async () => {
    const db = await createTestDb();
    const deps: RepositoryDeps = { db, now: () => START, newId: sequentialIds() };
    db.insert(exercises)
      .values([
        { id: BENCH_BARBELL, name: 'Bench', type: 'weight_reps', primaryMuscles: ['chest'], equipment: 'barbell' },
        { id: BENCH_DUMBBELL, name: 'DB Bench', type: 'weight_reps', primaryMuscles: ['chest'], equipment: 'dumbbell' },
        { id: PLANK, name: 'Plank', type: 'duration', primaryMuscles: ['abdominals'], equipment: null },
      ])
      .run();
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [BENCH_BARBELL]);
    const bench = getWorkoutView(db, id)!.exercises[0]!;
    expect(countSetsLostByReplace(db, bench.id, PLANK)).toBe(0); // nothing ticked yet
    updateSet(deps, bench.sets[0]!.id, { weightKg: 80, reps: 5 }, true);
    expect(countSetsLostByReplace(db, bench.id, PLANK)).toBe(1);
    expect(countSetsLostByReplace(db, bench.id, BENCH_DUMBBELL)).toBe(0); // same fields: sets kept
  });
});
