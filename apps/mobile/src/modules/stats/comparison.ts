/** Compares a finished workout with earlier sessions of the same exercises (previous session, all-time best, volume). */
import { and, desc, eq, inArray, isNotNull, lt, ne } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { sets, workoutExercises, workouts } from '@/db/schema';
import type { ExerciseComparison, ExerciseProgressDirection, WorkoutComparison, WorkoutView } from '@/modules/workout';

import { estimateOneRepMax } from './exerciseStats';

export interface PreviousExerciseSession {
  exerciseId: string;
  workoutId: string;
  startedAt: Date;
  volumeKg: number;
  topWeightKg: number | null;
  bestE1rmKg: number | null;
  workingSets: number;
}

export interface ExerciseAllTimeBest {
  bestWeightKg: number | null;
  bestE1rmKg: number | null;
  bestSessionVolumeKg: number;
}

/** Matches `summarizeWorkout` canonical 2-decimal precision; applied only to final outputs, never mid-sum. */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Pure: kg × reps for a set that contributes to volume, or null when weight/reps are not valid. */
export function volumeContributionKg(weightKg: number | null, reps: number | null): number | null {
  if (weightKg === null || !Number.isFinite(weightKg) || weightKg <= 0) return null;
  if (reps === null || !Number.isInteger(reps) || reps <= 0) return null;
  return weightKg * reps;
}

/**
 * Pure: compares a finished (or ready-to-finish) workout against each exercise's immediately
 * preceding session and all-time bests. Warmup and unticked sets are excluded.
 */
export function compareWorkoutWithHistory(
  workout: WorkoutView,
  priorByExercise: ReadonlyMap<string, PreviousExerciseSession>,
  allTimeBestByExercise: ReadonlyMap<string, ExerciseAllTimeBest>,
): WorkoutComparison {
  const byExercise = new Map<
    string,
    {
      name: string;
      volumeKg: number;
      topWeightKg: number | null;
      bestE1rmKg: number | null;
      workingSets: number;
    }
  >();

  for (const ex of workout.exercises) {
    // Assisted exercises record the helping weight: more is weaker, so they are not compared.
    if (ex.type === 'bodyweight_assisted') continue;
    for (const s of ex.sets) {
      if (s.completedAt === null || s.setKind === 'warmup') continue;
      let entry = byExercise.get(ex.exerciseId);
      if (!entry) {
        entry = { name: ex.name, volumeKg: 0, topWeightKg: null, bestE1rmKg: null, workingSets: 0 };
        byExercise.set(ex.exerciseId, entry);
      }
      entry.workingSets += 1;

      if (s.weightKg !== null && Number.isFinite(s.weightKg) && s.weightKg > 0) {
        if (entry.topWeightKg === null || s.weightKg > entry.topWeightKg) {
          entry.topWeightKg = s.weightKg;
        }
        const setVolumeKg = volumeContributionKg(s.weightKg, s.reps);
        if (setVolumeKg !== null && s.reps !== null) {
          entry.volumeKg += setVolumeKg;
          const e1rm = estimateOneRepMax(s.weightKg, s.reps);
          if (e1rm !== null && (entry.bestE1rmKg === null || e1rm > entry.bestE1rmKg)) {
            entry.bestE1rmKg = e1rm;
          }
        }
      }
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

    const prior = priorByExercise.get(exerciseId) ?? null;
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
      current.topWeightKg !== null &&
      current.topWeightKg > best.bestWeightKg;

    const isE1rmPr =
      best !== null &&
      best.bestE1rmKg !== null &&
      current.bestE1rmKg !== null &&
      current.bestE1rmKg > best.bestE1rmKg;

    const isSessionVolumePr =
      best !== null && best.bestSessionVolumeKg > 0 && round2(current.volumeKg) > round2(best.bestSessionVolumeKg);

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
      weightKg: sets.weightKg,
      reps: sets.reps,
    })
    .from(sets)
    .innerJoin(workoutExercises, eq(sets.workoutExerciseId, workoutExercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .where(
      and(
        eq(workouts.userId, userId),
        isNotNull(workouts.endedAt),
        ne(workouts.id, workout.id),
        lt(workouts.startedAt, workout.startedAt),
        inArray(workoutExercises.exerciseId, exerciseIds),
        isNotNull(sets.completedAt),
        ne(sets.setKind, 'warmup'),
      ),
    )
    .orderBy(desc(workouts.startedAt), desc(workouts.id))
    .all();

  // Group rows by exerciseId + workoutId so each prior session has its complete totals.
  const sessionsByExercise = new Map<string, Map<string, PreviousExerciseSession>>();
  const allTimeBest = new Map<string, ExerciseAllTimeBest>();

  for (const row of rows) {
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

    if (row.weightKg !== null && Number.isFinite(row.weightKg) && row.weightKg > 0) {
      if (session.topWeightKg === null || row.weightKg > session.topWeightKg) {
        session.topWeightKg = row.weightKg;
      }
      if (row.reps !== null && Number.isInteger(row.reps) && row.reps > 0) {
        session.volumeKg += row.weightKg * row.reps;
        const e1rm = estimateOneRepMax(row.weightKg, row.reps);
        if (e1rm !== null && (session.bestE1rmKg === null || e1rm > session.bestE1rmKg)) {
          session.bestE1rmKg = e1rm;
        }
      }
    }
  }

  const priorByExercise = new Map<string, PreviousExerciseSession>();

  for (const [exerciseId, byWorkout] of sessionsByExercise) {
    let latest: PreviousExerciseSession | null = null;
    let bestWeightKg: number | null = null;
    let bestE1rmKg: number | null = null;
    let bestSessionVolumeKg = 0;

    for (const session of byWorkout.values()) {
      if (
        !latest ||
        session.startedAt.getTime() > latest.startedAt.getTime() ||
        (session.startedAt.getTime() === latest.startedAt.getTime() && session.workoutId > latest.workoutId)
      ) {
        latest = session;
      }
      if (session.topWeightKg !== null && (bestWeightKg === null || session.topWeightKg > bestWeightKg)) {
        bestWeightKg = session.topWeightKg;
      }
      if (session.bestE1rmKg !== null && (bestE1rmKg === null || session.bestE1rmKg > bestE1rmKg)) {
        bestE1rmKg = session.bestE1rmKg;
      }
      if (session.volumeKg > bestSessionVolumeKg) {
        bestSessionVolumeKg = session.volumeKg;
      }
    }

    if (latest) priorByExercise.set(exerciseId, latest);
    allTimeBest.set(exerciseId, { bestWeightKg, bestE1rmKg, bestSessionVolumeKg });
  }

  return compareWorkoutWithHistory(workout, priorByExercise, allTimeBest);
}
