/**
 * The latest personal records across the user's newest finished workouts, by the rules in
 * records.ts (#123). Bounded read: only the newest workouts, with one baseline read before them.
 */
import { and, desc, eq, isNotNull } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { workouts } from '@/db/schema';
import { isWorkingSet, loadKg } from '@/lib/setRules';
import { getWorkoutViews, type WorkoutView } from '@/modules/workout';

import { canHavePersonalRecord } from './prMarks';
import {
  advancePrBaseline,
  detectWorkoutPersonalRecords,
  emptyPrBaseline,
  type ExercisePrBaseline,
  loadExercisePrBaselines,
  type PersonalRecordKind,
  type WorkoutPersonalRecord,
} from './records';

/** Records shown in the strip. */
export const LATEST_RECORDS_LIMIT = 5;
/** Newest finished workouts searched for records: keeps the read small for long histories. */
export const LATEST_RECORDS_WORKOUTS = 10;

/** One record in the strip: the main record one exercise set in one workout. */
export interface LatestRecord {
  workoutId: string;
  exerciseId: string;
  exerciseName: string;
  /** When the workout started. */
  date: Date;
  kind: PersonalRecordKind;
  /** The record value: kg for weight, e1RM and volume; reps for the most-reps kinds. */
  value: number;
  weightKg: number | null;
  reps: number | null;
}

/** One record per exercise and workout: the first kind in this order wins. */
const KIND_ORDER: readonly PersonalRecordKind[] = [
  'top_weight',
  'best_e1rm',
  'most_reps_at_weight',
  'most_reps_without_weight',
  'best_session_volume',
];

/**
 * Pure: records in `workouts` (finished, oldest first) against `baselines` (the records before the
 * oldest one), newest first, at most `limit`. Baselines move forward workout by workout in memory
 * with records.ts' own `advancePrBaseline`, so no workout is read twice. Assisted exercises never
 * give a record.
 */
export function latestRecordsFromWorkouts(
  workoutsOldestFirst: readonly WorkoutView[],
  baselines: ReadonlyMap<string, ExercisePrBaseline>,
  limit = LATEST_RECORDS_LIMIT,
): LatestRecord[] {
  const state = new Map(baselines);
  // Newest workout first; inside a workout, its exercise order.
  let found: LatestRecord[] = [];
  for (const workout of workoutsOldestFirst) {
    found = [...recordsPerExercise(workout, detectWorkoutPersonalRecords(workout, state)), ...found];
    advanceBaselines(state, workout);
  }
  return found.slice(0, limit);
}

/** The main record of each exercise in one workout, in the workout's exercise order. */
function recordsPerExercise(workout: WorkoutView, records: readonly WorkoutPersonalRecord[]): LatestRecord[] {
  const out: LatestRecord[] = [];
  const seen = new Set<string>();
  for (const exercise of workout.exercises) {
    if (seen.has(exercise.exerciseId) || !canHavePersonalRecord(exercise.type)) continue;
    seen.add(exercise.exerciseId);
    const own = records.filter((r) => r.exerciseId === exercise.exerciseId);
    for (const kind of KIND_ORDER) {
      // Later records of a kind beat the earlier ones in the same workout.
      const best = own.filter((r) => r.kind === kind).at(-1);
      if (!best) continue;
      out.push({
        workoutId: workout.id,
        exerciseId: best.exerciseId,
        exerciseName: best.exerciseName,
        date: workout.startedAt,
        kind,
        value: best.value,
        weightKg: best.weightKg,
        reps: best.reps,
      });
      break;
    }
  }
  return out;
}

/** Moves each exercise's baseline past `workout`, as `loadExercisePrBaselines` would read it after that workout. */
function advanceBaselines(state: Map<string, ExercisePrBaseline>, workout: WorkoutView): void {
  const done = new Set<string>();
  for (const exercise of workout.exercises) {
    const id = exercise.exerciseId;
    if (done.has(id) || !canHavePersonalRecord(exercise.type)) continue;
    done.add(id);
    let next = state.get(id) ?? emptyPrBaseline(id);
    // Session volume as loadExercisePrBaselines sums it: ticked working sets (no warmups) with a load and whole reps, 0.1 kg steps.
    let volumeKg = 0;
    for (const block of workout.exercises.filter((e) => e.exerciseId === id)) {
      for (const set of block.sets) {
        next = advancePrBaseline(next, set, block.type, workout.bodyWeightKg);
        const { reps } = set;
        const load = loadKg(block.type, set.weightKg, workout.bodyWeightKg);
        if (!isWorkingSet(set)) continue;
        if (load === null || !Number.isFinite(load) || load <= 0) continue;
        if (reps === null || !Number.isInteger(reps) || reps <= 0) continue;
        volumeKg = Math.round((volumeKg + load * reps) * 10) / 10;
      }
    }
    state.set(id, {
      ...next,
      // The same first-session rules as loadExercisePrBaselines: history of each kind once a set of it exists.
      hasHistory: next.bestWeightKg !== null,
      hasUnweightedHistory: next.bestRepsWithoutWeight !== null,
      hasE1rmHistory: next.bestE1rmKg !== null,
      bestSessionVolumeKg: Math.max(next.bestSessionVolumeKg, volumeKg),
    });
  }
}

/** The latest personal records from the user's newest finished workouts, newest first. Works offline. */
export function loadLatestRecords(db: AppDb, userId: string, limit = LATEST_RECORDS_LIMIT): LatestRecord[] {
  const rows = db
    .select({ id: workouts.id })
    .from(workouts)
    .where(and(eq(workouts.userId, userId), isNotNull(workouts.endedAt)))
    .orderBy(desc(workouts.startedAt), desc(workouts.id))
    .limit(LATEST_RECORDS_WORKOUTS)
    .all();
  const views = getWorkoutViews(
    db,
    rows.map((r) => r.id),
  ).sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  const oldest = views[0];
  if (!oldest) return [];
  const exerciseIds = [...new Set(views.flatMap((w) => w.exercises.map((e) => e.exerciseId)))];
  const baselines = loadExercisePrBaselines(db, userId, exerciseIds, { before: oldest.startedAt });
  return latestRecordsFromWorkouts(views, baselines, limit);
}
