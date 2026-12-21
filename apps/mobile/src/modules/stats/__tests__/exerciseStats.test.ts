import type { AppDb } from '@/db';
import { exercises, type SetKind } from '@/db/schema';
import {
  estimateOneRepMax,
  getExerciseProgress,
  listExerciseRecords,
  loadExerciseRecordsSummary,
  MAX_1RM_REPS,
} from '@/modules/stats';
import { type RepositoryDeps, saveWorkout } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER_USER = '00000000-0000-4000-8000-000000000002';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000002';
const ASSISTED = 'f0000000-0000-4000-8000-000000000004';
const PLANK = 'f0000000-0000-4000-8000-000000000003';
const NOW = new Date(2026, 11, 10, 18, 0);

type S = {
  kg: number | null;
  reps: number | null;
  kind?: SetKind;
  done?: boolean;
};

describe('Statistikk: records and progress per exercise (#57, #120)', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let n = 0;
  const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => NOW, newId: id };
    db.insert(exercises)
      .values([
        { id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps', primaryMuscles: ['quadriceps', 'glutes'] },
        { id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' },
        { id: ASSISTED, name: 'Assisted Pull Up', type: 'bodyweight_assisted' },
        { id: PLANK, name: 'Plank', type: 'duration' },
      ])
      .run();
  });

  function log(start: Date, byExercise: Record<string, S[]>, { userId = USER, finished = true } = {}) {
    const end = new Date(start.getTime() + 3_600_000);
    saveWorkout(deps, {
      id: id(),
      userId,
      routineId: null,
      title: null,
      startedAt: start,
      endedAt: finished ? end : null,
      notes: null,
      visibility: 'private',
      exercises: Object.entries(byExercise).map(([exerciseId, setList], position) => ({
        id: id(),
        exerciseId,
        position,
        notes: null,
        target: null,
        sets: setList.map((s, i) => ({
          id: id(),
          position: i,
          setKind: s.kind ?? 'normal',
          weightKg: s.kg,
          reps: s.reps,
          durationS: null,
          distanceM: null,
          completedAt: s.done === false ? null : end,
        })),
      })),
    });
  }

  test('Epley: weight × (1 + reps / 30), a single rep is the lift itself', () => {
    expect(estimateOneRepMax(100, 5)).toBe(116.7);
    expect(estimateOneRepMax(140, 1)).toBe(140);
    expect(estimateOneRepMax(100, 0)).toBeNull();
    expect(estimateOneRepMax(0, 5)).toBeNull();
  });

  test('Given squat 100 × 5 and 110 × 3, when I open Statistikk, then squat shows heaviest 110 × 3 and best estimated 1RM', () => {
    log(new Date(2026, 11, 1, 17, 0), { [SQUAT]: [{ kg: 100, reps: 5 }] });
    log(new Date(2026, 11, 3, 17, 0), {
      [SQUAT]: [
        { kg: 110, reps: 3 },
        { kg: 110, reps: 2 },
      ],
    });

    expect(listExerciseRecords(db, USER)).toEqual([
      {
        exerciseId: SQUAT,
        name: 'Squat (Barbell)',
        primaryMuscle: 'quadriceps',
        heaviestKg: 110,
        heaviestReps: 3,
        bestE1rmKg: 121, // 110 × (1 + 3/30)
        workouts: 2,
        lastPerformedAt: new Date(2026, 11, 3, 17, 0),
      },
    ]);
  });

  test('Given warmups, unticked sets, active workouts and other users, then they never count as records', () => {
    log(new Date(2026, 11, 1, 17, 0), {
      [SQUAT]: [
        { kg: 100, reps: 5 },
        { kg: 150, reps: 1, kind: 'warmup' },
        { kg: 160, reps: 1, done: false },
      ],
    });
    log(new Date(2026, 11, 2, 17, 0), { [SQUAT]: [{ kg: 170, reps: 1 }] }, { finished: false });
    log(new Date(2026, 11, 2, 17, 0), { [SQUAT]: [{ kg: 200, reps: 1 }] }, { userId: OTHER_USER });

    expect(listExerciseRecords(db, USER)).toMatchObject([{ heaviestKg: 100, heaviestReps: 5, workouts: 1 }]);
  });

  test('Given an assisted exercise, when I open Statistikk, then it has no records, since more help is weaker', () => {
    log(new Date(2026, 11, 1, 17, 0), { [ASSISTED]: [{ kg: 40, reps: 8 }], [SQUAT]: [{ kg: 100, reps: 5 }] });
    expect(listExerciseRecords(db, USER).map((r) => r.exerciseId)).toEqual([SQUAT]);
    expect(getExerciseProgress(db, USER, ASSISTED)).toEqual([]);
  });

  test('Given float weights, the SQL estimate equals the JS one', () => {
    log(new Date(2026, 11, 1, 17, 0), { [SQUAT]: [{ kg: 102.5, reps: 4 }] });
    expect(listExerciseRecords(db, USER)[0]!.bestE1rmKg).toBe(estimateOneRepMax(102.5, 4));
  });

  test('Given several exercises, then the most recently trained comes first, and exercises without weight are left out', () => {
    log(new Date(2026, 11, 1, 17, 0), {
      [SQUAT]: [{ kg: 100, reps: 5 }],
      [PLANK]: [{ kg: null, reps: null }],
    });
    log(new Date(2026, 11, 5, 17, 0), { [BENCH]: [{ kg: 80, reps: 5 }] });

    expect(listExerciseRecords(db, USER).map((r) => r.name)).toEqual(['Bench Press (Barbell)', 'Squat (Barbell)']);
  });

  test('Given three squat workouts, when I open squat, then the graph has one point per workout, oldest first', () => {
    log(new Date(2026, 11, 1, 17, 0), {
      [SQUAT]: [
        { kg: 100, reps: 5 },
        { kg: 90, reps: 8 },
      ],
    });
    log(new Date(2026, 11, 8, 17, 0), { [SQUAT]: [{ kg: 110, reps: 3 }] });
    log(new Date(2026, 11, 4, 17, 0), {
      [SQUAT]: [{ kg: 105, reps: 1 }],
      [BENCH]: [{ kg: 80, reps: 5 }],
    });

    expect(getExerciseProgress(db, USER, SQUAT).map(({ workoutId: _, ...p }) => p)).toEqual([
      {
        startedAt: new Date(2026, 11, 1, 17, 0),
        heaviestKg: 100,
        bestE1rmKg: 116.7,
      },
      {
        startedAt: new Date(2026, 11, 4, 17, 0),
        heaviestKg: 105,
        bestE1rmKg: 105,
      },
      {
        startedAt: new Date(2026, 11, 8, 17, 0),
        heaviestKg: 110,
        bestE1rmKg: 121,
      },
    ]);
  });
  test('Given squat 80 × 15 only, then neither the list, the graph nor the exercise page shows an e1RM (#125)', () => {
    log(new Date(2026, 11, 1, 17, 0), { [SQUAT]: [{ kg: 80, reps: MAX_1RM_REPS + 3 }] });

    expect(listExerciseRecords(db, USER)[0]!.bestE1rmKg).toBeNull();
    expect(getExerciseProgress(db, USER, SQUAT)[0]!.bestE1rmKg).toBeNull();
    expect(loadExerciseRecordsSummary(db, USER, SQUAT)!.bestE1rmKg).toBeNull();
  });

  test('Given the same sets, then the list and the exercise page show the same e1RM, with the 12-rep cap and rounding (#125)', () => {
    log(new Date(2026, 11, 1, 17, 0), {
      [SQUAT]: [
        { kg: 80, reps: 15 }, // above the cap: 120 without it
        { kg: 97.5, reps: 7 }, // 120.25 → 120.3
        { kg: 101.25, reps: MAX_1RM_REPS }, // at the cap: 141.75 → 141.8
      ],
    });
    log(new Date(2026, 11, 3, 17, 0), {
      [SQUAT]: [
        { kg: 110, reps: 20 },
        { kg: 100, reps: 1 },
      ],
    });

    const page = loadExerciseRecordsSummary(db, USER, SQUAT)!;
    const list = listExerciseRecords(db, USER)[0]!;
    expect(list.bestE1rmKg).toBe(page.bestE1rmKg);
    expect(list.bestE1rmKg).toBe(estimateOneRepMax(101.25, 12));
    expect(getExerciseProgress(db, USER, SQUAT).map((p) => p.bestE1rmKg)).toEqual(
      [...page.sessions].sort((a, b) => a.date.getTime() - b.date.getTime()).map((s) => s.bestE1rmKg),
    );
  });
});
