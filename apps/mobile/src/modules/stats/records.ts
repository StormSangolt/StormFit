/** Pure personal-record detection while logging sets and for a finished workout, against a running baseline. */
import { and, asc, eq, inArray, isNotNull, lt, ne } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises, type ExerciseType, sets, workoutExercises, workouts } from '@/db/schema';
import { isAssisted, isWorkingSet, loadKg, setBodyWeightSql } from '@/lib/setRules';
import { roundWeightKg, withRoundedWeight } from '@/lib/weight';
import type { WorkoutSet, WorkoutView } from '@/modules/workout';

import { estimateOneRepMax, MAX_1RM_REPS } from './exerciseStats';

export type PersonalRecordKind =
  | 'top_weight'
  | 'most_reps_at_weight'
  | 'most_reps_without_weight'
  | 'best_e1rm'
  | 'best_session_volume';

/** Several records from one set or exercise: the live notice and the latest records name the first of these. */
export const RECORD_KIND_ORDER: readonly PersonalRecordKind[] = [
  'top_weight',
  'most_reps_at_weight',
  'most_reps_without_weight',
  'best_e1rm',
  'best_session_volume',
];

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
  /**
   * True when a prior set gives an estimated 1RM. With a known body weight, sets without extra weight do too (#59),
   * so `best_e1rm` can be judged before the first session with extra weight.
   */
  hasE1rmHistory: boolean;
  bestWeightKg: number | null;
  /** The best estimated 1RM that was better by more than body weight (see `improvedE1rmKg`). */
  bestE1rmKg: number | null;
  bestSessionVolumeKg: number;
  /** Highest completed reps per weight, rounded like the server does (`roundWeightKg`). */
  bestRepsByWeight: ReadonlyMap<number, number>;
  /** Highest completed reps without extra weight (bodyweight exercises only), or null when none yet. */
  bestRepsWithoutWeight: number | null;
  /**
   * Highest completed reps per extra weight (0 without any) among sets that give an estimated 1RM, for exercises where
   * body weight counts in it. Lets earlier sets be judged at today's body weight (#223).
   */
  e1rmRepsByExtraWeight: ReadonlyMap<number, number>;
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
function countsRepsWithoutWeight(exerciseType: ExerciseType | undefined): boolean {
  return exerciseType === 'bodyweight_weighted' || exerciseType === 'reps_only';
}

/** Reps logged without extra weight (none or 0 kg) on a bodyweight exercise, otherwise null. */
function unweightedReps(weightKg: number | null, reps: number | null, exerciseType: ExerciseType | undefined): number | null {
  if (!countsRepsWithoutWeight(exerciseType)) return null;
  // Only no weight or exactly 0 kg is «without weight»; negative or broken values count as nothing.
  if (weightKg !== null && weightKg !== 0) return null;
  return positiveReps(reps);
}

/** Like `unweightedReps`, but only for completed sets of any kind, warmups included (#145). */
function repsWithoutWeight(set: PrSet, exerciseType: ExerciseType | undefined): number | null {
  if (set.completedAt === null) return null;
  return unweightedReps(set.weightKg, set.reps, exerciseType);
}

/** Estimated 1RM of a completed set on its total load, body weight included (#59); null for assisted exercises. */
function setE1rmKg(set: PrSet, exerciseType: ExerciseType | undefined, bodyWeightKg: number | null | undefined): number | null {
  if (set.completedAt === null || (exerciseType && isAssisted(exerciseType))) return null;
  const reps = positiveReps(set.reps);
  const load = loadKg(exerciseType, set.weightKg, bodyWeightKg);
  return reps !== null && hasWeight(load) ? estimateOneRepMax(load, reps) : null;
}

/** The best estimated 1RM the earlier sets would give at `bodyWeightKg`, or null without any. */
function bestEarlierE1rmAt(baseline: ExercisePrBaseline, exerciseType: ExerciseType | undefined, bodyWeightKg: number | null | undefined): number | null {
  let best: number | null = null;
  for (const [extraKg, reps] of baseline.e1rmRepsByExtraWeight) {
    const load = loadKg(exerciseType, extraKg, bodyWeightKg);
    const e1rmKg = load === null ? null : estimateOneRepMax(load, reps);
    if (e1rmKg !== null && (best === null || e1rmKg > best)) best = e1rmKg;
  }
  return best;
}

/**
 * The set's estimated 1RM when it is better than every earlier one, otherwise null. Where body weight counts (#59),
 * it must also beat what the earlier sets would give at the same body weight, so a gain in body weight
 * alone is never a record and never raises the bar for later ones (#223).
 */
function improvedE1rmKg(
  set: PrSet,
  baseline: ExercisePrBaseline,
  exerciseType: ExerciseType | undefined,
  bodyWeightKg: number | null | undefined,
): number | null {
  const e1rmKg = setE1rmKg(set, exerciseType, bodyWeightKg);
  if (e1rmKg === null || (baseline.bestE1rmKg !== null && e1rmKg <= baseline.bestE1rmKg)) return null;
  const earlierKg = bestEarlierE1rmAt(baseline, exerciseType, bodyWeightKg);
  return earlierKg !== null && e1rmKg <= earlierKg ? null : e1rmKg;
}

/** `map` with `reps` at `weightKg` when that is more than before, otherwise the same map. */
function withMoreReps(map: ReadonlyMap<number, number>, weightKg: number, reps: number): ReadonlyMap<number, number> {
  const key = roundWeightKg(weightKg);
  return reps > (map.get(key) ?? 0) ? new Map(map).set(key, reps) : map;
}

export function emptyPrBaseline(exerciseId: string): ExercisePrBaseline {
  return {
    exerciseId,
    hasHistory: false,
    hasUnweightedHistory: false,
    hasE1rmHistory: false,
    bestWeightKg: null,
    bestE1rmKg: null,
    bestSessionVolumeKg: 0,
    bestRepsByWeight: new Map(),
    bestRepsWithoutWeight: null,
    e1rmRepsByExtraWeight: new Map(),
  };
}

/**
 * Pure: returns an updated baseline incorporating one completed set, warmups included (without mutating `baseline`).
 * Always records e1RM (when <= 12 reps) and reps at the set's weight so subsequent sets in the same
 * session compare against earlier sets in that session too. For a bodyweight exercise
 * (`exerciseType`), a set without extra weight advances the best reps without weight, and e1RM
 * counts `bodyWeightKg` when it is known (#59).
 */
export function advancePrBaseline(
  baseline: ExercisePrBaseline,
  logged: PrSet,
  exerciseType?: ExerciseType,
  bodyWeightKg?: number | null,
): ExercisePrBaseline {
  if (logged.completedAt === null) return baseline;
  const set = withRoundedWeight(logged);
  const bodyweightReps = repsWithoutWeight(set, exerciseType);
  if (bodyweightReps === null && !hasWeight(set.weightKg)) return baseline;

  const reps = positiveReps(set.reps);
  const next: ExercisePrBaseline = {
    ...baseline,
    bestE1rmKg: improvedE1rmKg(set, baseline, exerciseType, bodyWeightKg) ?? baseline.bestE1rmKg,
  };
  if (exerciseType === 'bodyweight_weighted' && reps !== null && reps <= MAX_1RM_REPS) {
    next.e1rmRepsByExtraWeight = withMoreReps(baseline.e1rmRepsByExtraWeight, set.weightKg ?? 0, reps);
  }
  if (bodyweightReps !== null) {
    next.bestRepsWithoutWeight = Math.max(baseline.bestRepsWithoutWeight ?? 0, bodyweightReps);
  } else if (hasWeight(set.weightKg)) {
    next.bestWeightKg = Math.max(baseline.bestWeightKg ?? 0, set.weightKg);
    if (reps !== null) next.bestRepsByWeight = withMoreReps(baseline.bestRepsByWeight, set.weightKg, reps);
  }
  return next;
}

/**
 * Pure: checks whether a single completed set beats the user's prior PR baseline
 * (for live PR badges/alerts while logging sets, #120). Warmups count too (#145); unticked sets never do.
 * Pass the returned `nextBaseline` into subsequent checks in the same workout to avoid duplicate PR alerts.
 * For a bodyweight exercise (`exerciseType`), a set without extra weight is a PR when it has more
 * reps than the best earlier set without weight (`most_reps_without_weight`). `bodyWeightKg` counts in
 * e1RM only (#59), and a gain in body weight alone is never a record.
 */
export function detectSetPersonalRecords(
  logged: PrSet,
  baseline: ExercisePrBaseline | undefined,
  exerciseType?: ExerciseType,
  bodyWeightKg?: number | null,
): SetPrCheck {
  const set = withRoundedWeight(logged);
  const empty: SetPrCheck = { kinds: [], weightKg: set.weightKg, reps: set.reps, e1rmKg: null, nextBaseline: baseline };
  if (!baseline || set.completedAt === null) return empty;

  const unweighted = repsWithoutWeight(set, exerciseType);
  const weightKg = hasWeight(set.weightKg) ? set.weightKg : null;
  const reps = positiveReps(set.reps);
  const e1rmKg = setE1rmKg(set, exerciseType, bodyWeightKg);
  // Each kind of record needs history of its own kind, so a first session gives none.
  const judgesUnweighted = unweighted !== null && baseline.hasUnweightedHistory;
  const judgesWeighted = weightKg !== null && baseline.hasHistory;
  const judgesE1rm = e1rmKg !== null && (baseline.hasHistory || baseline.hasE1rmHistory);
  if (!judgesUnweighted && !judgesWeighted && !judgesE1rm) {
    return { ...empty, nextBaseline: advancePrBaseline(baseline, set, exerciseType, bodyWeightKg) };
  }

  const kinds: PersonalRecordKind[] = [];
  if (judgesUnweighted && baseline.bestRepsWithoutWeight !== null && unweighted > baseline.bestRepsWithoutWeight) {
    kinds.push('most_reps_without_weight');
  }
  if (judgesWeighted) {
    if (baseline.bestWeightKg !== null && weightKg > baseline.bestWeightKg) kinds.push('top_weight');
    const priorReps = baseline.bestRepsByWeight.get(roundWeightKg(weightKg));
    if (reps !== null && priorReps !== undefined && reps > priorReps) kinds.push('most_reps_at_weight');
  }
  if (judgesE1rm && baseline.bestE1rmKg !== null && improvedE1rmKg(set, baseline, exerciseType, bodyWeightKg) !== null) {
    kinds.push('best_e1rm');
  }

  return {
    kinds,
    weightKg: set.weightKg,
    reps,
    e1rmKg,
    nextBaseline: advancePrBaseline(baseline, set, exerciseType, bodyWeightKg),
  };
}

/** The new and the previous value of one set-level record. */
function recordValues(
  kind: PersonalRecordKind,
  set: PrSet,
  check: SetPrCheck,
  before: ExercisePrBaseline,
): [number | null, number | null] {
  switch (kind) {
    case 'top_weight':
      return [set.weightKg, before.bestWeightKg];
    case 'most_reps_at_weight':
      return [check.reps, before.bestRepsByWeight.get(roundWeightKg(set.weightKg ?? 0)) ?? null];
    case 'most_reps_without_weight':
      return [check.reps, before.bestRepsWithoutWeight];
    case 'best_e1rm':
      return [check.e1rmKg, before.bestE1rmKg];
    case 'best_session_volume':
      return [null, null];
  }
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
    let state = running.get(exercise.exerciseId);
    if (!state) {
      state = baselines.get(exercise.exerciseId) ?? emptyPrBaseline(exercise.exerciseId);
      running.set(exercise.exerciseId, state);
    }

    for (const set of exercise.sets) {
      if (set.completedAt === null) continue;

      const reps = positiveReps(set.reps);
      const load = loadKg(exercise.type, set.weightKg, workout.bodyWeightKg);
      if (reps !== null && hasWeight(load) && !isAssisted(exercise.type) && isWorkingSet(set)) {
        const currentVol = volumeByExercise.get(exercise.exerciseId) ?? { name: exercise.name, volumeKg: 0 };
        currentVol.volumeKg = round1(currentVol.volumeKg + load * reps);
        volumeByExercise.set(exercise.exerciseId, currentVol);
      }

      const check = detectSetPersonalRecords(set, state, exercise.type, workout.bodyWeightKg);
      for (const kind of check.kinds) {
        const [value, previousValue] = recordValues(kind, set, check, state);
        if (value === null || previousValue === null) continue;
        records.push({
          exerciseId: exercise.exerciseId,
          exerciseName: exercise.name,
          setId: set.id,
          kind,
          value,
          previousValue,
          weightKg: hasWeight(set.weightKg) ? set.weightKg : null,
          reps,
        });
      }

      if (check.nextBaseline) {
        state = check.nextBaseline;
        running.set(exercise.exerciseId, state);
      }
    }
  }

  for (const [exerciseId, { name, volumeKg }] of volumeByExercise) {
    const state = running.get(exerciseId);
    // Volume before this workout is the history here; with a body weight, sets without extra weight give it too (#59).
    if (!state || state.bestSessionVolumeKg <= 0) continue;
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
 * for everything except session volume (#145). Sets are read in the order they were done, since a
 * 1RM only raises the bar when it beat the sets before it (#223).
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
      completedAt: sets.completedAt,
      weightKg: sets.weightKg,
      reps: sets.reps,
      bodyWeightKg: setBodyWeightSql,
    })
    .from(sets)
    .innerJoin(workoutExercises, eq(sets.workoutExerciseId, workoutExercises.id))
    .innerJoin(exercises, eq(workoutExercises.exerciseId, exercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .where(and(...conditions))
    .orderBy(asc(workouts.startedAt), asc(workouts.id), asc(workoutExercises.position), asc(sets.position))
    .all();

  const sessionVolumes = new Map<string, Map<string, number>>();
  const running = new Map<string, ExercisePrBaseline>();

  for (const row of rows) {
    // Rows are already completed sets, so only weight and reps decide.
    if (unweightedReps(row.weightKg, row.reps, row.exerciseType) === null && !hasWeight(row.weightKg)) continue;
    const before = running.get(row.exerciseId) ?? emptyPrBaseline(row.exerciseId);
    running.set(row.exerciseId, advancePrBaseline(before, row, row.exerciseType, row.bodyWeightKg));

    // Volume counts the total load, body weight included (#59); assisted exercises have no volume record.
    const reps = positiveReps(row.reps);
    const load = loadKg(row.exerciseType, row.weightKg, row.bodyWeightKg);
    if (reps === null || !hasWeight(load) || isAssisted(row.exerciseType)) continue;
    if (row.setKind === 'warmup') continue;
    let byWorkout = sessionVolumes.get(row.exerciseId);
    if (!byWorkout) {
      byWorkout = new Map();
      sessionVolumes.set(row.exerciseId, byWorkout);
    }
    byWorkout.set(row.workoutId, round1((byWorkout.get(row.workoutId) ?? 0) + load * reps));
  }

  for (const exerciseId of uniqueIds) {
    const state = running.get(exerciseId) ?? emptyPrBaseline(exerciseId);
    result.set(exerciseId, {
      ...state,
      hasHistory: state.bestWeightKg !== null,
      hasUnweightedHistory: state.bestRepsWithoutWeight !== null,
      hasE1rmHistory: state.bestE1rmKg !== null,
      bestSessionVolumeKg: Math.max(0, ...(sessionVolumes.get(exerciseId)?.values() ?? [])),
    });
  }

  return result;
}
