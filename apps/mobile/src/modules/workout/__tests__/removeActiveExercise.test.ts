import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { pullOwnData, pushOutbox, readOutbox } from '@/modules/sync';
import {
  addExercisesToWorkout,
  createRestTimer,
  getWorkoutView,
  removeExercise,
  removeExerciseAndStopRest,
  type RepositoryDeps,
  updateSet,
  WORKOUT_ERRORS,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { createFakeCloud } from '@/test/fakeCloud';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000099';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000002';
const ROW = 'f0000000-0000-4000-8000-000000000003';
const T0 = new Date('2026-12-20T10:00:00.000Z');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('removing an exercise from the active workout (#161)', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let server: ReturnType<typeof createFakeCloud>;

  const push = () => pushOutbox(db, server.remote, () => T0, USER);
  const pull = () => pullOwnData(db, server.remote, USER, { full: true, now: () => T0.getTime(), newId: deps.newId });
  const serverIds = (entity: string) => [...server.table(entity).keys()];
  const order = (workoutId: string) => getWorkoutView(db, workoutId)!.exercises.map((e) => [e.exerciseId, e.position]);

  function start() {
    const workoutId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, workoutId, [SQUAT, BENCH, ROW]);
    const items = getWorkoutView(db, workoutId)!.exercises;
    updateSet(deps, items[1]!.sets[0]!.id, { weightKg: 80, reps: 5 }, true);
    return { workoutId, items };
  }

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises)
      .values([
        { id: SQUAT, name: 'Squat', type: 'weight_reps' },
        { id: BENCH, name: 'Bench Press', type: 'weight_reps' },
        { id: ROW, name: 'Row', type: 'weight_reps' },
      ])
      .run();
    server = createFakeCloud({ serverUpdatedAt: true, serverTime: T0, advancePerRowMs: 1_000 });
  });

  it('Given three exercises, when I remove the middle one, then it and its sets are gone and the others keep their order', () => {
    const { workoutId, items } = start();

    const result = removeExercise(deps, USER, items[1]!.id);

    expect(result).toEqual({ ok: true, value: [items[1]!.sets[0]!.id] });
    expect(order(workoutId)).toEqual([
      [SQUAT, 0],
      [ROW, 1],
    ]);
  });

  it('Given a synced workout, when I remove an exercise offline, then a pull does not bring it back and the next push deletes it on the server', async () => {
    const { workoutId, items } = start();
    await push();
    const bench = items[1]!;

    removeExercise(deps, USER, bench.id);
    await pull();
    expect(getWorkoutView(db, workoutId)!.exercises.map((e) => e.exerciseId)).toEqual([SQUAT, ROW]);

    await push();
    expect(readOutbox(db)).toEqual([]);
    expect(serverIds('workouts.workout_exercises')).not.toContain(bench.id);
    expect(serverIds('workouts.sets')).not.toContain(bench.sets[0]!.id);
    await pull();
    expect(getWorkoutView(db, workoutId)!.exercises.map((e) => e.exerciseId)).toEqual([SQUAT, ROW]);
  });

  it('Given an exercise that was never synced, when I remove it and sync, then it is not on the server', async () => {
    const { items } = start();

    removeExercise(deps, USER, items[1]!.id);
    await push();

    expect(readOutbox(db)).toEqual([]);
    expect(serverIds('workouts.workout_exercises')).toEqual([items[0]!.id, items[2]!.id]);
  });

  it('Given a rest running for a set in the exercise, when I remove it, then the rest stops; a rest from another exercise keeps running', () => {
    const { items } = start();
    const timer = createRestTimer({ now: () => T0, alarm: { schedule: async () => null, cancel: async () => {} } });

    timer.start(90, items[1]!.sets[0]!.id);
    removeExerciseAndStopRest(() => removeExercise(deps, USER, items[0]!.id), timer);
    expect(timer.get()).not.toBeNull();

    removeExerciseAndStopRest(() => removeExercise(deps, USER, items[1]!.id), timer);
    expect(timer.get()).toBeNull();
  });

  it("Given another user's workout, when removing an exercise, then nothing changes", () => {
    const { workoutId, items } = start();

    expect(removeExercise(deps, OTHER, items[0]!.id)).toMatchObject({ ok: false, code: WORKOUT_ERRORS.exerciseNotFound.code });
    expect(getWorkoutView(db, workoutId)!.exercises).toHaveLength(3);
  });
});
