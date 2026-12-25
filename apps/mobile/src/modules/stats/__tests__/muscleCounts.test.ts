import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import {
  muscleBalance,
  countMuscleSets,
  loadMuscleCountsForRange,
  normalizeMuscleCounts,
  rankMuscleCounts,
  summarizeMuscleTraining,
} from '@/modules/stats';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  getWorkoutView,
  type RepositoryDeps,
  updateSet,
  updateSetKind,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER_USER = '00000000-0000-4000-8000-000000000002';
const BENCH = 'fee12acb-75aa-5991-ad21-fc490ba2b131';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const ROW = 'f0000000-0000-4000-8000-000000000002';
const T0 = new Date('2026-12-10T17:00:00.000Z');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('4.1 Muscle set counting (#53)', () => {
  test('Given 3 sets of bench press (primary chest, secondary triceps), when counting, then chest gets 3 and triceps gets 1.5', () => {
    const counts = countMuscleSets([
      { primaryMuscles: ['chest'], secondaryMuscles: ['triceps'], setKind: 'normal', completedAt: T0 },
      { primaryMuscles: ['chest'], secondaryMuscles: ['triceps'], setKind: 'normal', completedAt: T0 },
      { primaryMuscles: ['chest'], secondaryMuscles: ['triceps'], setKind: 'normal', completedAt: T0 },
    ]);

    expect(counts).toEqual({ chest: 3, triceps: 1.5 });
  });

  test('Given warmup, incomplete, drop and failure sets, when counting, then warmups and incomplete sets are excluded while drop and failure count', () => {
    const counts = countMuscleSets([
      { primaryMuscles: ['chest'], secondaryMuscles: ['triceps'], setKind: 'warmup', completedAt: T0 },
      { primaryMuscles: ['chest'], secondaryMuscles: ['triceps'], setKind: 'normal', completedAt: null },
      { primaryMuscles: ['chest'], secondaryMuscles: ['triceps'], setKind: 'drop', completedAt: T0 },
      { primaryMuscles: ['chest'], secondaryMuscles: ['triceps'], setKind: 'failure', completedAt: T0 },
    ]);

    expect(counts).toEqual({ chest: 2, triceps: 1 });
  });

  test('Given muscle counts, when normalizing, ranking and summarizing balance, then 0..1 intensities and ratios are computed deterministically', () => {
    const counts = { chest: 10, lats: 10, triceps: 5, quadriceps: 10 };
    expect(normalizeMuscleCounts(counts)).toEqual({
      chest: 1,
      lats: 1,
      triceps: 0.5,
      quadriceps: 1,
    });

    expect(rankMuscleCounts(counts)).toEqual([
      { muscle: 'chest', sets: 10 },
      { muscle: 'lats', sets: 10 },
      { muscle: 'quadriceps', sets: 10 },
      { muscle: 'triceps', sets: 5 },
    ]);

    const balance = muscleBalance(counts);
    expect(balance.regions).toEqual({
      chest: 10,
      back: 10,
      legs: 10,
      shoulders: 0,
      arms: 5,
      core: 0,
    });
    expect(balance.upperPct).toBe(71);
    expect(balance.lowerPct).toBe(29);
    expect(balance.pushPct).toBe(60);
    expect(balance.pullPct).toBe(40);
  });

  test('Given finished and unfinished workouts in local SQLite across dates, when loading counts for a range, then only finished working sets for the user in range are counted', async () => {
    const db: AppDb = await createTestDb();
    let clock = new Date('2026-12-01T17:00:00.000Z');
    const deps: RepositoryDeps = { db, now: () => clock, newId: sequentialIds() };

    db.insert(exercises)
      .values([
        { id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps', primaryMuscles: ['chest'], secondaryMuscles: ['triceps'] },
        { id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps', primaryMuscles: ['quadriceps'], secondaryMuscles: ['glutes'] },
        { id: ROW, name: 'Barbell Row', type: 'weight_reps', primaryMuscles: ['upper_back'], secondaryMuscles: ['biceps'] },
      ])
      .run();

    // Workout 1 (outside 7d range: Dec 1)
    const oldId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, oldId, [SQUAT]);
    updateSet(deps, addSet(deps, getWorkoutView(db, oldId)!.exercises[0]!.id), { weightKg: 100, reps: 5 }, true);
    clock = new Date('2026-12-01T18:00:00.000Z');
    finishWorkout(deps, USER, oldId);

    // Workout 2 (inside 7d range: Dec 10) — 1 warmup + 3 working bench sets
    clock = new Date('2026-12-10T17:00:00.000Z');
    const recentId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, recentId, [BENCH]);
    const benchExId = getWorkoutView(db, recentId)!.exercises[0]!.id;
    const warmupSetId = addSet(deps, benchExId);
    updateSetKind(deps, warmupSetId, 'warmup');
    updateSet(deps, warmupSetId, { weightKg: 60, reps: 8 }, true);
    for (let i = 0; i < 3; i++) {
      updateSet(deps, addSet(deps, benchExId), { weightKg: 100, reps: 5 }, true);
    }
    clock = new Date('2026-12-10T18:00:00.000Z');
    finishWorkout(deps, USER, recentId);

    // Workout 3 (unfinished active workout on Dec 11) — must not count
    clock = new Date('2026-12-11T17:00:00.000Z');
    const activeId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, activeId, [ROW]);
    updateSet(deps, addSet(deps, getWorkoutView(db, activeId)!.exercises[0]!.id), { weightKg: 80, reps: 8 }, true);

    // Workout 4 (other user on Dec 10) — must not count
    clock = new Date('2026-12-10T19:00:00.000Z');
    const otherId = startEmptyWorkout(deps, OTHER_USER);
    addExercisesToWorkout(deps, OTHER_USER, otherId, [ROW]);
    updateSet(deps, addSet(deps, getWorkoutView(db, otherId)!.exercises[0]!.id), { weightKg: 80, reps: 8 }, true);
    clock = new Date('2026-12-10T20:00:00.000Z');
    finishWorkout(deps, OTHER_USER, otherId);

    const stats7d = loadMuscleCountsForRange(db, USER, {
      from: new Date('2026-12-05T00:00:00.000Z'),
      to: new Date('2026-12-12T23:59:59.000Z'),
    });

    expect(stats7d.workingSets).toBe(3);
    expect(stats7d.counts).toEqual({ chest: 3, triceps: 1.5 });
    expect(stats7d.normalized).toEqual({ chest: 1, triceps: 0.5 });
    expect(stats7d.exercisesByMuscle.chest).toEqual([
      { exerciseId: BENCH, name: 'Bench Press (Barbell)', role: 'primary', workingSets: 3, effectiveSets: 3 },
    ]);
    expect(stats7d.exercisesByMuscle.triceps).toEqual([
      { exerciseId: BENCH, name: 'Bench Press (Barbell)', role: 'secondary', workingSets: 3, effectiveSets: 1.5 },
    ]);
  });
});

describe('Heatmap «Mest trent» / «Lite trent» (#112)', () => {
  const MAP = ['chest', 'triceps', 'biceps', 'quadriceps', 'calves'] as const;

  test('Given muscles on the map with 0 sets, when summarised, then they rank lowest in «Lite trent»', () => {
    const { least } = summarizeMuscleTraining({ chest: 6, triceps: 3, biceps: 1 }, MAP, 2);

    expect(least).toEqual([
      { muscle: 'calves', sets: 0 },
      { muscle: 'quadriceps', sets: 0 },
    ]);
  });

  test('Given trained muscles, when summarised, then «Mest trent» lists only trained ones and no muscle sits in both lists', () => {
    const { most, least } = summarizeMuscleTraining({ chest: 4, triceps: 0.5 }, MAP, 3);

    expect(most).toEqual([
      { muscle: 'chest', sets: 4 },
      { muscle: 'triceps', sets: 0.5 },
    ]);
    expect(least.map((m) => m.muscle)).toEqual(['biceps', 'calves', 'quadriceps']);
    expect(least.some((m) => most.some((t) => t.muscle === m.muscle))).toBe(false);
  });

  test('Given every map muscle trained, when summarised, then «Lite trent» takes the fewest sets outside «Mest trent»', () => {
    const counts = { chest: 5, triceps: 4, biceps: 3, quadriceps: 2, calves: 1 };
    const { most, least } = summarizeMuscleTraining(counts, MAP, 2);

    expect(most.map((m) => m.muscle)).toEqual(['chest', 'triceps']);
    expect(least).toEqual([
      { muscle: 'calves', sets: 1 },
      { muscle: 'quadriceps', sets: 2 },
    ]);
  });
});
