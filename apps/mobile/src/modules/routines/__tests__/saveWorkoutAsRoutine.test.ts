import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import {
  getRoutine,
  routineDraftFromWorkout,
  saveRoutine,
  startRoutine,
  type RepositoryDeps,
} from '@/modules/routines';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  getWorkoutView,
  updateSet,
  type WorkoutView,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000002';
const T0 = new Date('2026-12-10T17:00:00.000Z');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('1.x save a workout as a routine (#95)', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises)
      .values([
        { id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' },
        { id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' },
      ])
      .run();
  });

  /** Logs and finishes a workout with squat (3 sets) then bench (2 sets). */
  const savedWorkout = (title?: string): WorkoutView => {
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [SQUAT, BENCH]);
    const first = getWorkoutView(db, id)!;
    addSet(deps, first.exercises[0]!.id);
    addSet(deps, first.exercises[0]!.id);
    addSet(deps, first.exercises[1]!.id);
    const full = getWorkoutView(db, id)!;
    full.exercises[0]!.sets.forEach((s, i) => updateSet(deps, s.id, { weightKg: 100, reps: 5 - i }, true));
    full.exercises[1]!.sets.forEach((s) => updateSet(deps, s.id, { weightKg: 80, reps: 8 }, true));
    const finished = finishWorkout(deps, USER, id, title ? { title } : undefined);
    if (!finished.ok) throw new Error(finished.code);
    return getWorkoutView(db, id)!;
  };

  it('Given a finished workout, when I save it as a routine, then the routine has the same exercises in order with the same number of sets and can be started as a normal routine', () => {
    const workout = savedWorkout('Push');

    const draft = routineDraftFromWorkout(workout);
    expect(draft).toEqual({
      name: 'Push',
      exercises: [
        { exerciseId: SQUAT, targetSets: 3 },
        { exerciseId: BENCH, targetSets: 2 },
      ],
    });

    const saved = saveRoutine(deps, USER, draft);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;

    const routine = getRoutine(db, USER, saved.value)!;
    expect(routine.name).toBe('Push');
    expect(routine.exercises.map((e) => [e.exerciseId, e.targetSets])).toEqual([
      [SQUAT, 3],
      [BENCH, 2],
    ]);

    const started = startRoutine(deps, USER, saved.value);
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const next = getWorkoutView(db, started.value)!;
    expect(next.routineId).toBe(saved.value);
    expect(next.exercises.map((e) => [e.exerciseId, e.sets.length])).toEqual([
      [SQUAT, 3],
      [BENCH, 2],
    ]);
    expect(next.exercises.flatMap((e) => e.sets).every((s) => s.completedAt === null)).toBe(true);
  });

  it('Given a workout without a title, when I make a draft, then the fallback name is suggested and only exercises with completed sets are kept', () => {
    const draft = routineDraftFromWorkout(
      {
        title: '   ',
        exercises: [
          {
            exerciseId: SQUAT,
            sets: [{ completedAt: T0 }, { completedAt: T0 }, { completedAt: null }],
          },
          {
            exerciseId: BENCH,
            sets: [{ completedAt: null }],
          },
        ],
      },
      'Økt mandag 7. desember',
    );

    expect(draft).toEqual({
      name: 'Økt mandag 7. desember',
      exercises: [{ exerciseId: SQUAT, targetSets: 2 }],
    });
  });
});
