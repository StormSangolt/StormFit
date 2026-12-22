import { and, eq, isNotNull } from "drizzle-orm";

import type { AppDb } from "@/db";
import {
  exercises,
  type SetKind,
  workoutExercises,
  workouts,
} from "@/db/schema";
import {
  estimateOneRepMax,
  type ExerciseRecordsSummary,
  getExerciseProgress,
  getExerciseRecord,
  listExerciseRecords,
  loadExerciseRecordsSummary,
  MAX_1RM_REPS,
  summarizeExerciseHistory,
} from "@/modules/stats";
import {
  getWorkoutViews,
  type RepositoryDeps,
  saveWorkout,
} from "@/modules/workout";
import { createTestDb } from "@/test/createTestDb";

const USER = "00000000-0000-4000-8000-000000000001";
const OTHER_USER = "00000000-0000-4000-8000-000000000002";
const SQUAT = "f0000000-0000-4000-8000-000000000001";
const BENCH = "f0000000-0000-4000-8000-000000000002";
const ASSISTED = "f0000000-0000-4000-8000-000000000004";
const PLANK = "f0000000-0000-4000-8000-000000000003";
const PULL_UP = "f0000000-0000-4000-8000-000000000005";
const WEIGHTED_DIP = "f0000000-0000-4000-8000-000000000006";
const CARRY = "f0000000-0000-4000-8000-000000000007";
const RUN = "f0000000-0000-4000-8000-000000000008";
const NOW = new Date(2026, 11, 10, 18, 0);

type S = {
  kg: number | null;
  reps: number | null;
  kind?: SetKind;
  done?: boolean;
  sec?: number;
  m?: number;
};

describe("Statistikk: records and progress per exercise (#57, #120)", () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let n = 0;
  const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => NOW, newId: id };
    db.insert(exercises)
      .values([
        {
          id: SQUAT,
          name: "Squat (Barbell)",
          type: "weight_reps",
          primaryMuscles: ["quadriceps", "glutes"],
        },
        { id: BENCH, name: "Bench Press (Barbell)", type: "weight_reps" },
        { id: ASSISTED, name: "Assisted Pull Up", type: "bodyweight_assisted" },
        { id: PLANK, name: "Plank", type: "duration", primaryMuscles: ["abdominals"] },
        { id: PULL_UP, name: "Pull Up", type: "reps_only", primaryMuscles: ["lats", "biceps"] },
        { id: WEIGHTED_DIP, name: "Chest Dip (Weighted)", type: "bodyweight_weighted" },
        { id: CARRY, name: "Farmers Walk", type: "short_distance_weight" },
        { id: RUN, name: "Running", type: "distance_duration" },
      ])
      .run();
  });

  /** The exercise page before #124: every finished workout with the exercise, summed in TS. */
  function oldSummary(exerciseId: string) {
    const ids = db
      .selectDistinct({ id: workouts.id })
      .from(workouts)
      .innerJoin(workoutExercises, eq(workoutExercises.workoutId, workouts.id))
      .where(
        and(
          eq(workouts.userId, USER),
          isNotNull(workouts.endedAt),
          eq(workoutExercises.exerciseId, exerciseId),
        ),
      )
      .all()
      .map((row) => row.id);
    return ids.length > 0
      ? summarizeExerciseHistory(getWorkoutViews(db, ids), exerciseId)
      : null;
  }

  function log(
    start: Date,
    byExercise: Record<string, S[]> | [string, S[]][],
    { userId = USER, finished = true } = {},
  ) {
    const end = new Date(start.getTime() + 3_600_000);
    saveWorkout(deps, {
      id: id(),
      userId,
      routineId: null,
      title: null,
      startedAt: start,
      endedAt: finished ? end : null,
      notes: null,
      visibility: "private",
      exercises: (Array.isArray(byExercise)
        ? byExercise
        : Object.entries(byExercise)
      ).map(([exerciseId, setList], position) => ({
        id: id(),
        exerciseId,
        position,
        notes: null,
        target: null,
        sets: setList.map((s, i) => ({
          id: id(),
          position: i,
          setKind: s.kind ?? "normal",
          weightKg: s.kg,
          reps: s.reps,
          durationS: s.sec ?? null,
          distanceM: s.m ?? null,
          completedAt: s.done === false ? null : end,
        })),
      })),
    });
  }

  test("Epley: weight × (1 + reps / 30), a single rep is the lift itself", () => {
    expect(estimateOneRepMax(100, 5)).toBe(116.7);
    expect(estimateOneRepMax(140, 1)).toBe(140);
    expect(estimateOneRepMax(100, 0)).toBeNull();
    expect(estimateOneRepMax(0, 5)).toBeNull();
  });

  test("Given squat 100 × 5 and 110 × 3, when I open Statistikk, then squat shows heaviest 110 × 3 and best estimated 1RM", () => {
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
        name: "Squat (Barbell)",
        type: "weight_reps",
        primaryMuscles: ["quadriceps", "glutes"],
        heaviestKg: 110,
        heaviestReps: 3,
        bestE1rmKg: 121, // 110 × (1 + 3/30)
        mostReps: 5,
        longestDurationS: null,
        heaviestLoadKg: 110,
        longestDistanceM: null,
        leastAssistKg: null,
        leastAssistReps: null,
        workouts: 2,
        lastPerformedAt: new Date(2026, 11, 3, 17, 0),
      },
    ]);
  });

  test("Given a warmup record, unticked sets, active workouts and other users, then only the warmup counts as a record, and the graph leaves it out (#145)", () => {
    log(new Date(2026, 11, 1, 17, 0), {
      [SQUAT]: [
        { kg: 100, reps: 5 },
        { kg: 150, reps: 1, kind: "warmup" },
        { kg: 160, reps: 1, done: false },
      ],
    });
    log(
      new Date(2026, 11, 2, 17, 0),
      { [SQUAT]: [{ kg: 170, reps: 1 }] },
      { finished: false },
    );
    log(
      new Date(2026, 11, 2, 17, 0),
      { [SQUAT]: [{ kg: 200, reps: 1 }] },
      { userId: OTHER_USER },
    );

    expect(listExerciseRecords(db, USER)).toMatchObject([
      { heaviestKg: 150, heaviestReps: 1, bestE1rmKg: 150, workouts: 1 },
    ]);
    expect(getExerciseRecord(db, USER, SQUAT)).toMatchObject({ heaviestKg: 150, heaviestReps: 1, bestE1rmKg: 150 });
    expect(getExerciseProgress(db, USER, SQUAT)).toMatchObject([{ heaviestKg: 100, bestE1rmKg: 116.7 }]);
  });

  test("Given an assisted exercise, when I open Statistikk, then it is listed with the least help and its reps, never a lift or 1RM, since more help is weaker (#126)", () => {
    log(new Date(2026, 11, 1, 17, 0), {
      [ASSISTED]: [
        { kg: 40, reps: 8 },
        { kg: 30, reps: 5 },
        { kg: 30, reps: 6 },
        { kg: 20, reps: 3, kind: "warmup" },
      ],
      [SQUAT]: [{ kg: 100, reps: 5 }],
    });
    expect(listExerciseRecords(db, USER).find((r) => r.exerciseId === ASSISTED)).toMatchObject({
      heaviestKg: null,
      heaviestReps: null,
      bestE1rmKg: null,
      leastAssistKg: 30,
      leastAssistReps: 6,
      workouts: 1,
    });
    expect(getExerciseProgress(db, USER, ASSISTED)).toEqual([]);
  });

  test("Given an assisted exercise done once without help, then the least help is 0 with the reps of that set (#126)", () => {
    log(new Date(2026, 11, 1, 17, 0), {
      [ASSISTED]: [
        { kg: 20, reps: 10 },
        { kg: null, reps: 4 },
      ],
    });
    expect(listExerciseRecords(db, USER)[0]).toMatchObject({ leastAssistKg: 0, leastAssistReps: 4 });
  });

  test("Given float weights, the SQL estimate equals the JS one", () => {
    log(new Date(2026, 11, 1, 17, 0), { [SQUAT]: [{ kg: 102.5, reps: 4 }] });
    expect(listExerciseRecords(db, USER)[0]!.bestE1rmKg).toBe(
      estimateOneRepMax(102.5, 4),
    );
  });

  test("Given several exercises, then the most recently trained comes first, and exercises without weight are listed too (#126)", () => {
    log(new Date(2026, 11, 1, 17, 0), {
      [SQUAT]: [{ kg: 100, reps: 5 }],
      [PLANK]: [{ kg: null, reps: null, sec: 60 }],
    });
    log(new Date(2026, 11, 5, 17, 0), { [BENCH]: [{ kg: 80, reps: 5 }] });

    expect(listExerciseRecords(db, USER).map((r) => r.name)).toEqual([
      "Bench Press (Barbell)",
      "Plank",
      "Squat (Barbell)",
    ]);
  });

  test("Given only planks and pull-ups without weight, when I open Statistikk, then both are listed with longest time and most reps and no 1RM (#126)", () => {
    log(new Date(2026, 11, 1, 17, 0), {
      [PLANK]: [
        { kg: null, reps: null, sec: 45 },
        { kg: null, reps: null, sec: 90 },
        { kg: null, reps: null, sec: 120, kind: "warmup" },
        { kg: null, reps: null, sec: 150, done: false },
      ],
      [PULL_UP]: [
        { kg: null, reps: 8 },
        { kg: null, reps: 10 },
      ],
    });
    log(new Date(2026, 11, 3, 17, 0), { [PULL_UP]: [{ kg: null, reps: 9 }] });

    expect(listExerciseRecords(db, USER)).toEqual([
      {
        exerciseId: PULL_UP,
        name: "Pull Up",
        type: "reps_only",
        primaryMuscles: ["lats", "biceps"],
        heaviestKg: null,
        heaviestReps: null,
        bestE1rmKg: null,
        mostReps: 10,
        longestDurationS: null,
        heaviestLoadKg: null,
        longestDistanceM: null,
        leastAssistKg: null,
        leastAssistReps: null,
        workouts: 2,
        lastPerformedAt: new Date(2026, 11, 3, 17, 0),
      },
      {
        exerciseId: PLANK,
        name: "Plank",
        type: "duration",
        primaryMuscles: ["abdominals"],
        heaviestKg: null,
        heaviestReps: null,
        bestE1rmKg: null,
        mostReps: null,
        longestDurationS: 120,
        heaviestLoadKg: null,
        longestDistanceM: null,
        leastAssistKg: null,
        leastAssistReps: null,
        workouts: 1,
        lastPerformedAt: new Date(2026, 11, 1, 17, 0),
      },
    ]);
  });

  test("Given weighted dips with and without added weight, then the heaviest added weight and its 1RM count, and the most reps covers every set (#126)", () => {
    log(new Date(2026, 11, 1, 17, 0), {
      [WEIGHTED_DIP]: [
        { kg: null, reps: 15 },
        { kg: 20, reps: 6 },
      ],
    });
    expect(listExerciseRecords(db, USER)[0]).toMatchObject({
      heaviestKg: 20,
      heaviestReps: 6,
      bestE1rmKg: estimateOneRepMax(20, 6),
      mostReps: 15,
    });
  });

  test("Given a farmer carry and a run, when I open Statistikk, then the carry has its heaviest weight and the run its longest distance, with no lift or 1RM (#126)", () => {
    log(new Date(2026, 11, 1, 17, 0), {
      [CARRY]: [
        { kg: 40, reps: null, m: 30 },
        { kg: 50, reps: null, m: 20 },
      ],
      [RUN]: [
        { kg: null, reps: null, m: 5200, sec: 1800 },
        { kg: null, reps: null, m: 3000, sec: 2000 },
      ],
    });
    const rows = listExerciseRecords(db, USER);
    expect(rows.find((r) => r.exerciseId === CARRY)).toMatchObject({
      heaviestKg: null,
      bestE1rmKg: null,
      heaviestLoadKg: 50,
      longestDistanceM: 30,
    });
    expect(rows.find((r) => r.exerciseId === RUN)).toMatchObject({
      heaviestLoadKg: null,
      longestDistanceM: 5200,
      longestDurationS: 2000,
    });
  });

  test("Given an assisted exercise, when I open Statistikk, then its help never counts as the heaviest weight (#126)", () => {
    log(new Date(2026, 11, 1, 17, 0), { [ASSISTED]: [{ kg: 40, reps: 8 }] });
    expect(listExerciseRecords(db, USER)[0]!.heaviestLoadKg).toBeNull();
  });

  test("Given only assisted warmups, unticked sets or unfinished workouts, then nothing is listed", () => {
    log(new Date(2026, 11, 1, 17, 0), {
      [ASSISTED]: [{ kg: 20, reps: 8, kind: "warmup" }],
      [PULL_UP]: [{ kg: null, reps: 8, done: false }],
    });
    log(new Date(2026, 11, 2, 17, 0), { [PULL_UP]: [{ kg: null, reps: 8 }] }, { finished: false });
    expect(listExerciseRecords(db, USER)).toEqual([]);
  });

  test("Given three squat workouts, when I open squat, then the graph has one point per workout, oldest first", () => {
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

    expect(
      getExerciseProgress(db, USER, SQUAT).map(({ workoutId: _, ...p }) => p),
    ).toEqual([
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
  test("Given squat 80 × 15 only, then neither the list, the graph nor the exercise page shows an e1RM (#125)", () => {
    log(new Date(2026, 11, 1, 17, 0), {
      [SQUAT]: [{ kg: 80, reps: MAX_1RM_REPS + 3 }],
    });

    expect(listExerciseRecords(db, USER)[0]!.bestE1rmKg).toBeNull();
    expect(getExerciseProgress(db, USER, SQUAT)[0]!.bestE1rmKg).toBeNull();
    expect(loadExerciseRecordsSummary(db, USER, SQUAT)!.bestE1rmKg).toBeNull();
  });

  test("Given the same sets, then the list and the exercise page show the same e1RM, with the 12-rep cap and rounding (#125)", () => {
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
    expect(
      getExerciseProgress(db, USER, SQUAT).map((p) => p.bestE1rmKg),
    ).toEqual(
      [...oldSummary(SQUAT)!.sessions].reverse().map((s) => s.bestE1rmKg),
    );
  });

  test("Given a mixed history, then the exercise page records counted in SQL equal the old TS summary (#124)", () => {
    log(new Date(2026, 11, 1, 17, 0), {
      [SQUAT]: [
        { kg: 100, reps: 5 },
        { kg: 100, reps: 5 }, // tie within a workout
        { kg: 80, reps: 15 }, // above the e1RM cap
        { kg: 150, reps: 1, kind: "warmup" },
        { kg: 160, reps: 1, done: false },
        { kg: 97.5, reps: 7 }, // 120.25 → 120.3
        { kg: 101.25, reps: MAX_1RM_REPS }, // at the cap: 141.75 → 141.8
        { kg: null, reps: 10 },
        { kg: 62.5, reps: 3, kind: "drop" },
      ],
      [BENCH]: [{ kg: 140, reps: 1 }],
    });
    log(new Date(2026, 11, 3, 17, 0), {
      [SQUAT]: [
        { kg: 110, reps: 3 },
        { kg: 110, reps: 3 },
        { kg: 107.5, reps: MAX_1RM_REPS + 1 }, // one above the cap, best set volume 1397.5
        { kg: 12.35, reps: 3, kind: "failure" }, // 37.050000000000004 → 37.1
      ],
    });
    log(new Date(2026, 11, 5, 17, 0), {
      [SQUAT]: [
        { kg: 110, reps: 3 }, // same best set later: the earlier date stays
        { kg: 110, reps: null },
        { kg: 33.3, reps: 3 },
      ],
      [PLANK]: [{ kg: null, reps: null }],
    });
    log(
      new Date(2026, 11, 6, 17, 0),
      { [SQUAT]: [{ kg: 200, reps: 1 }] },
      { finished: false },
    );
    log(
      new Date(2026, 11, 6, 17, 0),
      { [SQUAT]: [{ kg: 250, reps: 1 }] },
      { userId: OTHER_USER },
    );
    log(new Date(2026, 11, 7, 17, 0), {
      [SQUAT]: [{ kg: 300, reps: 1, kind: "warmup" }],
    });
    // Squat added twice in one workout: both count towards one session volume, 900 + 1000 + 3000 = 4900.
    log(new Date(2026, 11, 9, 17, 0), [
      [
        SQUAT,
        [
          { kg: 0, reps: 10 },
          { kg: 90, reps: 10 },
          { kg: 100, reps: 10 },
        ],
      ],
      [BENCH, [{ kg: 60, reps: 10 }]],
      [
        SQUAT,
        [
          { kg: 100, reps: 10 },
          { kg: 100, reps: 10 },
          { kg: 100, reps: 10 },
        ],
      ],
    ]);

    const records = ({
      bestSet,
      bestE1rmKg,
      bestSetVolumeKg,
      bestSessionVolumeKg,
    }: Omit<ExerciseRecordsSummary, 'e1rmBodyWeightKg'>) => ({
      bestSet,
      bestE1rmKg,
      e1rmBodyWeightKg: null,
      bestSetVolumeKg,
      bestSessionVolumeKg,
    });
    for (const exerciseId of [SQUAT, BENCH, PLANK]) {
      expect(loadExerciseRecordsSummary(db, USER, exerciseId)).toEqual(
        records(oldSummary(exerciseId)!),
      );
    }
    expect(loadExerciseRecordsSummary(db, USER, SQUAT)).toEqual({
      // The 300 kg warmup is the record (#145); it adds nothing to the volumes.
      bestSet: { weightKg: 300, reps: 1, date: new Date(2026, 11, 7, 17, 0) },
      bestE1rmKg: 300,
      e1rmBodyWeightKg: null,
      bestSetVolumeKg: 1397.5,
      bestSessionVolumeKg: 4900,
    });
    expect(loadExerciseRecordsSummary(db, USER, PLANK)).toEqual({
      bestSet: null,
      bestE1rmKg: null,
      e1rmBodyWeightKg: null,
      bestSetVolumeKg: 0,
      bestSessionVolumeKg: 0,
    });
    expect(loadExerciseRecordsSummary(db, OTHER_USER, BENCH)).toBeNull();
    expect(loadExerciseRecordsSummary(db, USER, ASSISTED)).toBeNull();
  });
});
