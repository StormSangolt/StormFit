/** Pure personal-record detection while logging sets and for a finished workout, against a running baseline. */
import { and, eq, inArray, isNotNull, lt, ne } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises, sets, workoutExercises, workouts } from '@/db/schema';
import type { WorkoutSet, WorkoutView } from '@/modules/workout';

import { estimateOneRepMax } from './exerciseStats';

export type PersonalRecordKind =
  | 'top_weight'
  | 'most_reps_at_weight'
  | 'most_reps_without_weight'
  | 'best_e1rm'
  | 'best_session_volume';

type PrSet = Pick<WorkoutSet, 'setKind' | 'weightKg' | 'reps' | 'completedAt'>;

export interface ExercisePrBaseline {
  exerciseId: string;
  /** False when the user has no prior completed weighted sets for this exercise (gates the weighted records). */
  hasHistory: boolean;
  /**
   * False when the user has no prior completed sets without extra weight on this bodyweight exercise
   * (gates `most_reps_without_weight`). Kept apart from `hasHistory` so the first session of each kind gives no PR.
   */
  hasUnweightedHistory: boolean;
  bestWeightKg: number | null;
  bestE1rmKg: number | null;
  bestSessionVolumeKg: number;
  /** Highest completed reps per canonical weight (rounded to 3 decimals). */
  bestRepsByWeight: ReadonlyMap<number, number>;
  /** Highest completed reps without extra weight (bodyweight exercises only), or null when none yet. */
  bestRepsWithoutWeight: number | null;
}

export interface SetPrCheck {
  kinds: PersonalRecordKind[];
  weightKg: number | null;
  reps: number | null;
  e1rmKg: number | null;
  /** Updated running baseline incorporating this set, so later sets in the same workout do not re-flag the same PR. */
  nextBaseline: ExercisePrBaseline | undefined;
}

export interface WorkoutPersonalRecord {
  exerciseId: string;
  exerciseName: string;
  /** Set id for set-level PRs, or null for `best_session_volume`. */
  setId: string | null;
  kind: PersonalRecordKind;
  value: number;
  previousValue: number;
  weightKg: number | null;
  reps: number | null;
}

function normalizeWeightKey(weightKg: number): number {
  return Math.round(weightKg * 1000) / 1000;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function positiveReps(reps: number | null): number | null {
  return reps !== null && Number.isInteger(reps) && reps > 0 ? reps : null;
}

function hasWeight(weightKg: number | null): weightKg is number {
  return weightKg !== null && Number.isFinite(weightKg) && weightKg > 0;
}

/**
 * Bodyweight exercises logged without extra weight get a record on reps alone (#120): `bodyweight_weighted`
 * (Hevy's `bodyweight_reps`, extra weight optional) and `reps_only` (no weight field at all).
 */
function countsRepsWithoutWeight(exerciseType: string | undefined): boolean {
  return exerciseType === 'bodyweight_weighted' || exerciseType === 'reps_only';
}

/** Reps logged without extra weight (none or 0 kg) on a bodyweight exercise, otherwise null. */
function unweightedReps(weightKg: number | null, reps: number | null, exerciseType: string | undefined): number | null {
  if (!countsRepsWithoutWeight(exerciseType)) return null;
  // Only no weight or exactly 0 kg is «without weight»; negative or broken values count as nothing.
  if (weightKg !== null && weightKg !== 0) return null;
  return positiveReps(reps);
}

/** Like `unweightedReps`, but only for completed sets of any kind, warmups included (#145). */
function repsWithoutWeight(set: PrSet, exerciseType: string | undefined): number | null {
  if (set.completedAt === null) return null;
  return unweightedReps(set.weightKg, set.reps, exerciseType);
}

export function emptyPrBaseline(exerciseId: string): ExercisePrBaseline {
  return {
    exerciseId,
    hasHistory: false,
    hasUnweightedHistory: false,
    bestWeightKg: null,
    bestE1rmKg: null,
    bestSessionVolumeKg: 0,
    bestRepsByWeight: new Map(),
    bestRepsWithoutWeight: null,
  };
}

/**
 * Pure: returns an updated baseline incorporating one completed set, warmups included (without mutating `baseline`).
 * Always records e1RM (when <= 12 reps) and reps at the set's weight so subsequent sets in the same
 * session compare against earlier sets in that session too. For a bodyweight exercise
 * (`exerciseType`), a set without extra weight advances the best reps without weight.
 */
export function advancePrBaseline(
  baseline: ExercisePrBaseline,
  set: PrSet,
  exerciseType?: string,
): ExercisePrBaseline {
  const bodyweightReps = repsWithoutWeight(set, exerciseType);
  if (bodyweightReps !== null) {
    if (baseline.bestRepsWithoutWeight !== null && bodyweightReps <= baseline.bestRepsWithoutWeight) return baseline;
    return { ...baseline, bestRepsWithoutWeight: bodyweightReps };
  }
  if (set.completedAt === null) return baseline;
  if (!hasWeight(set.weightKg)) return baseline;

  const weightKg = set.weightKg;
  const reps = positiveReps(set.reps);
  const e1rmKg = reps !== null ? estimateOneRepMax(weightKg, reps) : null;

  let nextBestWeight = baseline.bestWeightKg;
  if (nextBestWeight === null || weightKg > nextBestWeight) nextBestWeight = weightKg;

  let nextBestE1rm = baseline.bestE1rmKg;
  if (e1rmKg !== null && (nextBestE1rm === null || e1rmKg > nextBestE1rm)) nextBestE1rm = e1rmKg;

  let nextRepsMap = baseline.bestRepsByWeight;
  if (reps !== null) {
    const weightKey = normalizeWeightKey(weightKg);
    const prevReps = baseline.bestRepsByWeight.get(weightKey) ?? 0;
    if (reps > prevReps) {
      const cloned = new Map(baseline.bestRepsByWeight);
      cloned.set(weightKey, reps);
      nextRepsMap = cloned;
    }
  }

  return {
    ...baseline,
    bestWeightKg: nextBestWeight,
    bestE1rmKg: nextBestE1rm,
    bestRepsByWeight: nextRepsMap,
  };
}

/**
 * Pure: checks whether a single completed set beats the user's prior PR baseline
 * (for live PR badges/alerts while logging sets, #120). Warmups count too (#145); unticked sets never do.
 * Pass the returned `nextBaseline` into subsequent checks in the same workout to avoid duplicate PR alerts.
 * For a bodyweight exercise (`exerciseType`), a set without extra weight is a PR when it has more
 * reps than the best earlier set without weight (`most_reps_without_weight`).
 */
export function detectSetPersonalRecords(
  set: PrSet,
  baseline: ExercisePrBaseline | undefined,
  exerciseType?: string,
): SetPrCheck {
  const empty: SetPrCheck = { kinds: [], weightKg: set.weightKg, reps: set.reps, e1rmKg: null, nextBaseline: baseline };
  if (!baseline) return empty;
  const bodyweightReps = repsWithoutWeight(set, exerciseType);
  if (bodyweightReps !== null) {
    if (!baseline.hasUnweightedHistory) return empty;
    const prior = baseline.bestRepsWithoutWeight;
    return {
      kinds: prior !== null && bodyweightReps > prior ? ['most_reps_without_weight'] : [],
      weightKg: set.weightKg,
      reps: bodyweightReps,
      e1rmKg: null,
      nextBaseline: advancePrBaseline(baseline, set, exerciseType),
    };
  }
  if (!baseline.hasHistory) return empty;
  if (set.completedAt === null) return empty;
  if (!hasWeight(set.weightKg)) return empty;

  const weightKg = set.weightKg;
  const reps = positiveReps(set.reps);
  const e1rmKg = reps !== null ? estimateOneRepMax(weightKg, reps) : null;
  const kinds: PersonalRecordKind[] = [];

  if (baseline.bestWeightKg !== null && weightKg > baseline.bestWeightKg) {
    kinds.push('top_weight');
  }

  if (reps !== null) {
    const priorReps = baseline.bestRepsByWeight.get(normalizeWeightKey(weightKg));
    if (priorReps !== undefined && reps > priorReps) {
      kinds.push('most_reps_at_weight');
    }
  }

  if (e1rmKg !== null && baseline.bestE1rmKg !== null && e1rmKg > baseline.bestE1rmKg) {
    kinds.push('best_e1rm');
  }

  return { kinds, weightKg, reps, e1rmKg, nextBaseline: advancePrBaseline(baseline, set, exerciseType) };
}

/**
 * Pure: detects all new personal records achieved in a workout against prior baselines
 * (`top_weight`, `most_reps_at_weight`, `most_reps_without_weight`, `best_e1rm`, and `best_session_volume`).
 * Advances a per-exercise running baseline within the workout so repeated sets only trigger
 * a new PR when they beat earlier sets in the same session too. Warmups count for every record
 * except session volume (#145).
 */
export function detectWorkoutPersonalRecords(
  workout: WorkoutView,
  baselines: ReadonlyMap<string, ExercisePrBaseline>,
): WorkoutPersonalRecord[] {
  const records: WorkoutPersonalRecord[] = [];
  const volumeByExercise = new Map<string, { name: string; volumeKg: number }>();
  const running = new Map<string, ExercisePrBaseline>();

  for (const exercise of workout.exercises) {
    // Assisted exercises record the helping weight: more is weaker, so it does not add volume (#293).
    const countsVolume = exercise.type !== 'bodyweight_assisted';
    let state = running.get(exercise.exerciseId);
    if (!state) {
      state = baselines.get(exercise.exerciseId) ?? emptyPrBaseline(exercise.exerciseId);
      running.set(exercise.exerciseId, state);
    }

    for (const set of exercise.sets) {
      if (set.completedAt === null) continue;

      const bodyweightReps = repsWithoutWeight(set, exercise.type);
      if (bodyweightReps !== null) {
        if (!state.hasUnweightedHistory) continue;
        const check = detectSetPersonalRecords(set, state, exercise.type);
        if (check.kinds.includes('most_reps_without_weight') && state.bestRepsWithoutWeight !== null) {
          records.push({
            exerciseId: exercise.exerciseId,
            exerciseName: exercise.name,
            setId: set.id,
            kind: 'most_reps_without_weight',
            value: bodyweightReps,
            previousValue: state.bestRepsWithoutWeight,
            weightKg: null,
            reps: bodyweightReps,
          });
        }
        if (check.nextBaseline) {
          state = check.nextBaseline;
          running.set(exercise.exerciseId, state);
        }
        continue;
      }
      if (!hasWeight(set.weightKg)) continue;

      const reps = positiveReps(set.reps);
      if (reps !== null && countsVolume && set.setKind !== 'warmup') {
        const currentVol = volumeByExercise.get(exercise.exerciseId) ?? { name: exercise.name, volumeKg: 0 };
        currentVol.volumeKg = round1(currentVol.volumeKg + set.weightKg * reps);
        volumeByExercise.set(exercise.exerciseId, currentVol);
      }

      if (!state.hasHistory) continue;

      const check = detectSetPersonalRecords(set, state, exercise.type);
      const weightKey = normalizeWeightKey(set.weightKg);

      for (const kind of check.kinds) {
        if (kind === 'top_weight' && state.bestWeightKg !== null) {
          records.push({
            exerciseId: exercise.exerciseId,
            exerciseName: exercise.name,
            setId: set.id,
            kind,
            value: set.weightKg,
            previousValue: state.bestWeightKg,
            weightKg: set.weightKg,
            reps,
          });
        } else if (kind === 'most_reps_at_weight' && reps !== null) {
          const prevReps = state.bestRepsByWeight.get(weightKey) ?? 0;
          records.push({
            exerciseId: exercise.exerciseId,
            exerciseName: exercise.name,
            setId: set.id,
            kind,
            value: reps,
            previousValue: prevReps,
            weightKg: set.weightKg,
            reps,
          });
        } else if (kind === 'best_e1rm' && check.e1rmKg !== null && state.bestE1rmKg !== null) {
          records.push({
            exerciseId: exercise.exerciseId,
            exerciseName: exercise.name,
            setId: set.id,
            kind,
            value: check.e1rmKg,
            previousValue: state.bestE1rmKg,
            weightKg: set.weightKg,
            reps,
          });
        }
      }

      if (check.nextBaseline) {
        state = check.nextBaseline;
        running.set(exercise.exerciseId, state);
      }
    }
  }

  for (const [exerciseId, { name, volumeKg }] of volumeByExercise) {
    const state = running.get(exerciseId);
    if (!state || !state.hasHistory || state.bestSessionVolumeKg <= 0) continue;
    if (volumeKg > state.bestSessionVolumeKg) {
      records.push({
        exerciseId,
        exerciseName: name,
        setId: null,
        kind: 'best_session_volume',
        value: volumeKg,
        previousValue: state.bestSessionVolumeKg,
        weightKg: null,
        reps: null,
      });
    }
  }

  return records;
}

/**
 * Loads prior PR baselines for the requested exercises directly from local SQLite (100% offline).
 * Strictly scoped to `userId` and finished workouts; excludes unticked sets. Warmups count
 * for everything except session volume (#145).
 */
export function loadExercisePrBaselines(
  db: AppDb,
  userId: string,
  exerciseIds: readonly string[],
  options?: { excludeWorkoutId?: string; before?: Date },
): Map<string, ExercisePrBaseline> {
  const result = new Map<string, ExercisePrBaseline>();
  if (!userId || exerciseIds.length === 0) return result;

  const uniqueIds = [...new Set(exerciseIds)];
  const conditions = [
    eq(workouts.userId, userId),
    isNotNull(workouts.endedAt),
    inArray(workoutExercises.exerciseId, uniqueIds),
    isNotNull(sets.completedAt),
  ];
  if (options?.excludeWorkoutId) {
    conditions.push(ne(workouts.id, options.excludeWorkoutId));
  }
  if (options?.before) {
    conditions.push(lt(workouts.startedAt, options.before));
  }

  const rows = db
    .select({
      workoutId: workouts.id,
      exerciseId: workoutExercises.exerciseId,
      exerciseType: exercises.type,
      setKind: sets.setKind,
      weightKg: sets.weightKg,
      reps: sets.reps,
    })
    .from(sets)
    .innerJoin(workoutExercises, eq(sets.workoutExerciseId, workoutExercises.id))
    .innerJoin(exercises, eq(workoutExercises.exerciseId, exercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .where(and(...conditions))
    .all();

  const sessionVolumes = new Map<string, Map<string, number>>();
  const mutable = new Map<
    string,
    {
      bestWeightKg: number | null;
      bestE1rmKg: number | null;
      bestSessionVolumeKg: number;
      bestRepsByWeight: Map<number, number>;
      bestRepsWithoutWeight: number | null;
    }
  >();

  for (const row of rows) {
    // Rows are already completed sets, so only weight and reps decide.
    const rowUnweightedReps = unweightedReps(row.weightKg, row.reps, row.exerciseType);
    if (rowUnweightedReps === null && !hasWeight(row.weightKg)) continue;

    let entry = mutable.get(row.exerciseId);
    if (!entry) {
      entry = {
        bestWeightKg: null,
        bestE1rmKg: null,
        bestSessionVolumeKg: 0,
        bestRepsByWeight: new Map(),
        bestRepsWithoutWeight: null,
      };
      mutable.set(row.exerciseId, entry);
    }

    if (rowUnweightedReps !== null) {
      if (entry.bestRepsWithoutWeight === null || rowUnweightedReps > entry.bestRepsWithoutWeight) {
        entry.bestRepsWithoutWeight = rowUnweightedReps;
      }
      continue;
    }
    if (!hasWeight(row.weightKg)) continue;

    if (entry.bestWeightKg === null || row.weightKg > entry.bestWeightKg) {
      entry.bestWeightKg = row.weightKg;
    }

    if (row.reps !== null && Number.isInteger(row.reps) && row.reps > 0) {
      const countsVolume = row.exerciseType !== 'bodyweight_assisted' && row.setKind !== 'warmup';
      const weightKey = normalizeWeightKey(row.weightKg);
      const prevReps = entry.bestRepsByWeight.get(weightKey) ?? 0;
      if (row.reps > prevReps) entry.bestRepsByWeight.set(weightKey, row.reps);

      const e1rm = estimateOneRepMax(row.weightKg, row.reps);
      if (e1rm !== null && (entry.bestE1rmKg === null || e1rm > entry.bestE1rmKg)) {
        entry.bestE1rmKg = e1rm;
      }

      if (countsVolume) {
        let byWorkout = sessionVolumes.get(row.exerciseId);
        if (!byWorkout) {
          byWorkout = new Map();
          sessionVolumes.set(row.exerciseId, byWorkout);
        }
        byWorkout.set(row.workoutId, round1((byWorkout.get(row.workoutId) ?? 0) + row.weightKg * row.reps));
      }
    }
  }

  for (const exerciseId of uniqueIds) {
    const entry = mutable.get(exerciseId);
    if (!entry) {
      result.set(exerciseId, emptyPrBaseline(exerciseId));
      continue;
    }
    const volumes = sessionVolumes.get(exerciseId);
    let bestSessionVolumeKg = 0;
    if (volumes) {
      for (const vol of volumes.values()) {
        if (vol > bestSessionVolumeKg) bestSessionVolumeKg = vol;
      }
    }
    result.set(exerciseId, {
      exerciseId,
      hasHistory: entry.bestWeightKg !== null,
      hasUnweightedHistory: entry.bestRepsWithoutWeight !== null,
      bestWeightKg: entry.bestWeightKg,
      bestE1rmKg: entry.bestE1rmKg,
      bestSessionVolumeKg,
      bestRepsByWeight: entry.bestRepsByWeight,
      bestRepsWithoutWeight: entry.bestRepsWithoutWeight,
    });
  }

  return result;
}
