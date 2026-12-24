/** Compares a finished workout with earlier sessions of the same exercises (previous session, all-time best, volume). */
import { and, desc, eq, inArray, isNotNull, lt, ne } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises, sets, workoutExercises, workouts } from '@/db/schema';
import { isAssisted, isWorkingSet, loadKg, setBodyWeightSql } from '@/lib/setRules';
import { roundWeightKg } from '@/lib/weight';
import type { ExerciseComparison, ExerciseProgressDirection, WorkoutComparison, WorkoutView } from '@/modules/workout';

import { estimateOneRepMax } from './exerciseStats';
import { detectWorkoutPersonalRecords, loadExercisePrBaselines } from './records';

export interface PreviousExerciseSession {
  exerciseId: string;
  workoutId: string;
  startedAt: Date;
  volumeKg: number;
  topWeightKg: number | null;
  bestE1rmKg: number | null;
  workingSets: number;
}

/** Heaviest weight and e1RM count warmups (#145); session volume does not. */
export interface ExerciseAllTimeBest {
  bestWeightKg: number | null;
  bestE1rmKg: number | null;
  bestSessionVolumeKg: number;
}

/** Matches `summarizeWorkout` canonical 2-decimal precision; applied only to final outputs, never mid-sum. */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** The larger value; null counts as no value. */
function maxOf(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  return b === null ? a : Math.max(a, b);
}

/** Pure: kg × reps for a set that contributes to volume, or null when weight/reps are not valid. Pass the set's `loadKg`. */
export function volumeContributionKg(weightKg: number | null, reps: number | null): number | null {
  if (weightKg === null || !Number.isFinite(weightKg) || weightKg <= 0) return null;
  if (reps === null || !Number.isInteger(reps) || reps <= 0) return null;
  return weightKg * reps;
}

/** Pure: the logged weight and estimated 1RM a set can hold a record with; none for assisted exercises. */
function liftOf(
  assisted: boolean,
  weightKg: number | null,
  load: number | null,
  reps: number | null,
): { weightKg: number | null; e1rmKg: number | null } {
  if (assisted) return { weightKg: null, e1rmKg: null };
  return {
    weightKg: weightKg !== null && Number.isFinite(weightKg) && weightKg > 0 ? roundWeightKg(weightKg) : null,
    e1rmKg: load !== null && reps !== null ? estimateOneRepMax(load, reps) : null,
  };
}

/**
 * Pure: compares a finished (or ready-to-finish) workout against each exercise's immediately
 * preceding session and all-time bests. Unticked sets are excluded. Warmups can set a weight or
 * e1RM record (#145), but never count in volume or in the comparison with the preceding session.
 * Volume and e1RM count body weight (#59). Assisted exercises only compare volume, and only with a
 * known body weight; they never hold a record.
 */
export function compareWorkoutWithHistory(
  workout: WorkoutView,
  priorByExercise: ReadonlyMap<string, PreviousExerciseSession>,
  allTimeBestByExercise: ReadonlyMap<string, ExerciseAllTimeBest>,
  /** Exercises with an e1RM record by the set rules (`records.ts`); without it, a higher e1RM is enough. */
  e1rmRecordIds?: ReadonlySet<string>,
): WorkoutComparison {
  const byExercise = new Map<
    string,
    {
      name: string;
      assisted: boolean;
      volumeKg: number;
      topWeightKg: number | null;
      bestE1rmKg: number | null;
      workingSets: number;
      /** Heaviest weight and best e1RM with warmups, for records only. */
      recordWeightKg: number | null;
      recordE1rmKg: number | null;
    }
  >();

  for (const ex of workout.exercises) {
    const assisted = isAssisted(ex.type);
    if (assisted && workout.bodyWeightKg == null) continue;
    for (const s of ex.sets) {
      if (s.completedAt === null) continue;
      let entry = byExercise.get(ex.exerciseId);
      if (!entry) {
        entry = {
          name: ex.name,
          assisted,
          volumeKg: 0,
          topWeightKg: null,
          bestE1rmKg: null,
          workingSets: 0,
          recordWeightKg: null,
          recordE1rmKg: null,
        };
        byExercise.set(ex.exerciseId, entry);
      }
      const load = loadKg(ex.type, s.weightKg, workout.bodyWeightKg);
      const lift = liftOf(assisted, s.weightKg, load, s.reps);
      entry.recordWeightKg = maxOf(entry.recordWeightKg, lift.weightKg);
      entry.recordE1rmKg = maxOf(entry.recordE1rmKg, lift.e1rmKg);
      if (!isWorkingSet(s)) continue;
      entry.workingSets += 1;
      entry.topWeightKg = maxOf(entry.topWeightKg, lift.weightKg);
      entry.bestE1rmKg = maxOf(entry.bestE1rmKg, lift.e1rmKg);
      entry.volumeKg += volumeContributionKg(load, s.reps) ?? 0;
    }
  }

  let currentVolumeKg = 0;
  let comparableCurrentVolumeKg = 0;
  let previousComparableVolumeKg = 0;
  let hasComparableExercise = false;
  let prCount = 0;

  const exerciseComparisons: ExerciseComparison[] = [];

  for (const [exerciseId, current] of byExercise) {
    currentVolumeKg += current.volumeKg;

    // Only warmups in this workout: nothing to compare with last time, but they can still hold a record.
    const onlyWarmups = current.workingSets === 0;
    const prior = onlyWarmups ? null : (priorByExercise.get(exerciseId) ?? null);
    const best = allTimeBestByExercise.get(exerciseId) ?? null;

    const previousVolumeKg = prior ? prior.volumeKg : null;
    const volumeDeltaKg = previousVolumeKg !== null ? round2(current.volumeKg - previousVolumeKg) : null;

    if (previousVolumeKg !== null) {
      hasComparableExercise = true;
      comparableCurrentVolumeKg += current.volumeKg;
      previousComparableVolumeKg += previousVolumeKg;
    }

    const isTopWeightPr =
      best !== null &&
      best.bestWeightKg !== null &&
      current.recordWeightKg !== null &&
      current.recordWeightKg > best.bestWeightKg;

    const isE1rmPr = e1rmRecordIds
      ? e1rmRecordIds.has(exerciseId)
      : best !== null &&
        best.bestE1rmKg !== null &&
        current.recordE1rmKg !== null &&
        current.recordE1rmKg > best.bestE1rmKg;

    const isSessionVolumePr =
      !current.assisted &&
      best !== null && best.bestSessionVolumeKg > 0 && round2(current.volumeKg) > round2(best.bestSessionVolumeKg);

    if (onlyWarmups && !isTopWeightPr && !isE1rmPr) continue;

    if (isTopWeightPr) prCount += 1;
    if (isE1rmPr) prCount += 1;
    if (isSessionVolumePr) prCount += 1;

    let direction: ExerciseProgressDirection = 'new';
    if (prior) {
      const weightImproved =
        current.topWeightKg !== null && prior.topWeightKg !== null && current.topWeightKg > prior.topWeightKg;
      const e1rmImproved =
        current.bestE1rmKg !== null && prior.bestE1rmKg !== null && current.bestE1rmKg > prior.bestE1rmKg;
      const volumeImproved = round2(current.volumeKg) > round2(prior.volumeKg);
      const volumeDropped = round2(current.volumeKg) < round2(prior.volumeKg);

      if (volumeImproved || e1rmImproved || weightImproved) {
        direction = 'up';
      } else if (volumeDropped) {
        direction = 'down';
      } else {
        direction = 'same';
      }
    }

    exerciseComparisons.push({
      exerciseId,
      exerciseName: current.name,
      currentVolumeKg: round2(current.volumeKg),
      previousVolumeKg: previousVolumeKg !== null ? round2(previousVolumeKg) : null,
      volumeDeltaKg,
      currentTopWeightKg: current.topWeightKg,
      previousTopWeightKg: prior?.topWeightKg ?? null,
      currentBestE1rmKg: current.bestE1rmKg,
      previousBestE1rmKg: prior?.bestE1rmKg ?? null,
      direction,
      isTopWeightPr,
      isE1rmPr,
      isSessionVolumePr,
    });
  }

  const volumeDeltaKg = hasComparableExercise ? round2(comparableCurrentVolumeKg - previousComparableVolumeKg) : null;
  const volumeDeltaPct =
    hasComparableExercise && previousComparableVolumeKg > 0
      ? Math.round(((comparableCurrentVolumeKg - previousComparableVolumeKg) / previousComparableVolumeKg) * 100)
      : null;

  const progressedExercises = exerciseComparisons.filter(
    (e) => e.direction === 'up' || e.isTopWeightPr || e.isE1rmPr || e.isSessionVolumePr,
  );

  return {
    currentVolumeKg: round2(currentVolumeKg),
    previousComparableVolumeKg: hasComparableExercise ? round2(previousComparableVolumeKg) : null,
    volumeDeltaKg,
    volumeDeltaPct,
    exercises: exerciseComparisons,
    progressedExercises,
    prCount,
  };
}

function emptyWorkoutComparison(): WorkoutComparison {
  return {
    currentVolumeKg: 0,
    previousComparableVolumeKg: null,
    volumeDeltaKg: null,
    volumeDeltaPct: null,
    exercises: [],
    progressedExercises: [],
    prCount: 0,
  };
}

/**
 * Loads prior per-exercise session summaries and all-time bests from local SQLite (100% offline)
 * and compares `workout` against them. Strictly scoped to `userId`, finished workouts, and
 * sessions started strictly before `workout.startedAt`.
 */
export function loadWorkoutComparison(db: AppDb, userId: string, workout: WorkoutView): WorkoutComparison {
  if (!userId || workout.userId !== userId) {
    return emptyWorkoutComparison();
  }
  const exerciseIds = [...new Set(workout.exercises.map((e) => e.exerciseId))];
  if (exerciseIds.length === 0) {
    return compareWorkoutWithHistory(workout, new Map(), new Map());
  }

  const rows = db
    .select({
      workoutId: workouts.id,
      startedAt: workouts.startedAt,
      exerciseId: workoutExercises.exerciseId,
      exerciseType: exercises.type,
      bodyWeightKg: setBodyWeightSql,
      setKind: sets.setKind,
      weightKg: sets.weightKg,
      reps: sets.reps,
    })
    .from(sets)
    .innerJoin(workoutExercises, eq(sets.workoutExerciseId, workoutExercises.id))
    .innerJoin(exercises, eq(workoutExercises.exerciseId, exercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .where(
      and(
        eq(workouts.userId, userId),
        isNotNull(workouts.endedAt),
        ne(workouts.id, workout.id),
        lt(workouts.startedAt, workout.startedAt),
        inArray(workoutExercises.exerciseId, exerciseIds),
        isNotNull(sets.completedAt),
      ),
    )
    .orderBy(desc(workouts.startedAt), desc(workouts.id))
    .all();

  // Group rows by exerciseId + workoutId so each prior session has its complete totals.
  const sessionsByExercise = new Map<string, Map<string, PreviousExerciseSession>>();
  const allTimeBest = new Map<string, ExerciseAllTimeBest>();

  for (const row of rows) {
    const best = allTimeBest.get(row.exerciseId) ?? { bestWeightKg: null, bestE1rmKg: null, bestSessionVolumeKg: 0 };
    const load = loadKg(row.exerciseType, row.weightKg, row.bodyWeightKg);
    const lift = liftOf(isAssisted(row.exerciseType), row.weightKg, load, row.reps);
    best.bestWeightKg = maxOf(best.bestWeightKg, lift.weightKg);
    best.bestE1rmKg = maxOf(best.bestE1rmKg, lift.e1rmKg);
    allTimeBest.set(row.exerciseId, best);
    // Volume and the preceding session count working sets only.
    if (row.setKind === 'warmup') continue;

    let byWorkout = sessionsByExercise.get(row.exerciseId);
    if (!byWorkout) {
      byWorkout = new Map();
      sessionsByExercise.set(row.exerciseId, byWorkout);
    }

    let session = byWorkout.get(row.workoutId);
    if (!session) {
      session = {
        exerciseId: row.exerciseId,
        workoutId: row.workoutId,
        startedAt: row.startedAt,
        volumeKg: 0,
        topWeightKg: null,
        bestE1rmKg: null,
        workingSets: 0,
      };
      byWorkout.set(row.workoutId, session);
    }

    session.workingSets += 1;
    session.topWeightKg = maxOf(session.topWeightKg, lift.weightKg);
    session.bestE1rmKg = maxOf(session.bestE1rmKg, lift.e1rmKg);
    session.volumeKg += volumeContributionKg(load, row.reps) ?? 0;
  }

  const priorByExercise = new Map<string, PreviousExerciseSession>();

  for (const [exerciseId, byWorkout] of sessionsByExercise) {
    let latest: PreviousExerciseSession | null = null;
    const best = allTimeBest.get(exerciseId)!;

    for (const session of byWorkout.values()) {
      if (
        !latest ||
        session.startedAt.getTime() > latest.startedAt.getTime() ||
        (session.startedAt.getTime() === latest.startedAt.getTime() && session.workoutId > latest.workoutId)
      ) {
        latest = session;
      }
      best.bestSessionVolumeKg = Math.max(best.bestSessionVolumeKg, session.volumeKg);
    }

    if (latest) priorByExercise.set(exerciseId, latest);
  }

  const baselines = loadExercisePrBaselines(db, userId, exerciseIds, {
    excludeWorkoutId: workout.id,
    before: workout.startedAt,
  });
  const e1rmRecordIds = new Set(
    detectWorkoutPersonalRecords(workout, baselines)
      .filter((record) => record.kind === 'best_e1rm')
      .map((record) => record.exerciseId),
  );

  return compareWorkoutWithHistory(workout, priorByExercise, allTimeBest, e1rmRecordIds);
}
