import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { deleteRoutine, getRoutine, saveRoutine, startRoutine, type RepositoryDeps } from '@/modules/routines';
import { finishWorkout, getWorkoutView, listFinishedWorkoutIds, updateSet, type WorkoutView } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000002';
const ROW = 'f0000000-0000-4000-8000-000000000003';
const T0 = new Date('2026-12-10T17:00:00.000Z');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

/** What the history shows for a workout: exercises in order, each with its logged sets. */
const shown = (w: WorkoutView) =>
  w.exercises.map((e) => [e.exerciseId, e.sets.map((s) => [s.position, s.weightKg, s.reps, s.completedAt !== null])]);

describe('a finished workout in the history', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises)
      .values([
        { id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' },
        { id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' },
        { id: ROW, name: 'Bent Over Row (Barbell)', type: 'weight_reps' },
      ])
      .run();
  });

  it('Given a finished workout from a routine, when I later change and then delete the routine, then the history still shows its exercises, order and logged sets', () => {
    const saved = saveRoutine(deps, USER, {
      name: 'Push',
      exercises: [
        { exerciseId: BENCH, targetSets: 2 },
        { exerciseId: SQUAT, targetSets: 2 },
      ],
    });
    if (!saved.ok) throw new Error(saved.code);
    const started = startRoutine(deps, USER, saved.value);
    if (!started.ok) throw new Error(started.code);
    const [bench, squat] = getWorkoutView(db, started.value)!.exercises;
    updateSet(deps, bench!.sets[0]!.id, { weightKg: 100, reps: 5 }, true);
    updateSet(deps, bench!.sets[1]!.id, { weightKg: 100, reps: 4 }, true);
    updateSet(deps, squat!.sets[0]!.id, { weightKg: 140, reps: 3 }, true);
    expect(finishWorkout(deps, USER, started.value).ok).toBe(true);
    const before = shown(getWorkoutView(db, started.value)!);
    expect(before).toEqual([
      [BENCH, [[0, 100, 5, true], [1, 100, 4, true]]],
      [SQUAT, [[0, 140, 3, true]]],
    ]);

    // Change the routine: squat first, bench removed, row added, more sets.
    const routine = getRoutine(db, USER, saved.value)!;
    const squatItem = routine.exercises.find((e) => e.exerciseId === SQUAT)!;
    expect(
      saveRoutine(deps, USER, {
        id: saved.value,
        name: 'Push 2',
        exercises: [
          { id: squatItem.id, exerciseId: SQUAT, targetSets: 5 },
          { exerciseId: ROW, targetSets: 3 },
        ],
      }).ok,
    ).toBe(true);

    expect(listFinishedWorkoutIds(db, USER)).toEqual([started.value]);
    expect(shown(getWorkoutView(db, started.value)!)).toEqual(before);

    expect(deleteRoutine(deps, USER, saved.value).ok).toBe(true);

    expect(listFinishedWorkoutIds(db, USER)).toEqual([started.value]);
    const after = getWorkoutView(db, started.value)!;
    expect(shown(after)).toEqual(before);
    expect(after.endedAt).toEqual(T0);
  });
});
