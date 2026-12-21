/**
 * The latest personal records across the user's newest finished workouts, by the rules in
 * records.ts (#123). Bounded read: only the newest workouts, with one baseline read before them.
 */
import { and, desc, eq, isNotNull } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { workouts } from '@/db/schema';
import { getWorkoutViews, type WorkoutView } from '@/modules/workout';

import { canHavePersonalRecord } from './prMarks';
import {
  advancePrBaseline,
  detectWorkoutPersonalRecords,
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
  /** The record value: kg for weight, e1RM and volume, reps for most reps at a weight. */
  value: number;
  weightKg: number | null;
  reps: number | null;
}

/** One record per exercise and workout: the first kind in this order wins. */
const KIND_ORDER: readonly PersonalRecordKind[] = ['top_weight', 'best_e1rm', 'most_reps_at_weight', 'best_session_volume'];

type ReloadBaselines = (exerciseIds: readonly string[], before: Date) => Map<string, ExercisePrBaseline>;

/**
 * Pure apart from `reloadBaselines`: records in `workouts` (finished, oldest first) against
 * `baselines` (the records before the oldest one), newest first, at most `limit`. Baselines move
 * forward workout by workout with records.ts' own rules; exercises without weighted history or
 * session volume yet are read again with `reloadBaselines` (only their few earlier sets).
 * Assisted exercises never give a record.
 */
export function latestRecordsFromWorkouts(
  workoutsOldestFirst: readonly WorkoutView[],
  baselines: ReadonlyMap<string, ExercisePrBaseline>,
  reloadBaselines: ReloadBaselines,
  limit = LATEST_RECORDS_LIMIT,
): LatestRecord[] {
  const state = new Map(baselines);
  // Newest workout first; inside a workout, its exercise order.
  let found: LatestRecord[] = [];
  workoutsOldestFirst.forEach((workout, index) => {
    const records = detectWorkoutPersonalRecords(workout, state);
    found = [...recordsPerExercise(workout, records), ...found];
    const next = workoutsOldestFirst[index + 1];
    if (next) advanceBaselines(state, workout, records, next.startedAt, reloadBaselines);
  });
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

/** Moves each exercise's baseline past `workout`, as `loadExercisePrBaselines(…, { before })` would read it. */
function advanceBaselines(
  state: Map<string, ExercisePrBaseline>,
  workout: WorkoutView,
  records: readonly WorkoutPersonalRecord[],
  before: Date,
  reloadBaselines: ReloadBaselines,
): void {
  const reload: string[] = [];
  const done = new Set<string>();
  for (const exercise of workout.exercises) {
    const id = exercise.exerciseId;
    if (done.has(id) || !canHavePersonalRecord(exercise.type)) continue;
    done.add(id);
    const blocks = workout.exercises.filter((e) => e.exerciseId === id);
    const weighted = blocks.some((b) =>
      b.sets.some((s) => s.completedAt !== null && s.setKind !== 'warmup' && s.weightKg !== null && s.weightKg > 0),
    );
    // Without a ticked weighted working set the baseline stays as it is.
    if (!weighted) continue;
    const current = state.get(id);
    if (!current || !current.hasHistory || current.bestSessionVolumeKg <= 0) {
      reload.push(id);
      continue;
    }
    let next = current;
    for (const block of blocks) for (const set of block.sets) next = advancePrBaseline(next, set);
    const volume = records.find((r) => r.exerciseId === id && r.kind === 'best_session_volume');
    state.set(id, volume ? { ...next, bestSessionVolumeKg: volume.value } : next);
  }
  if (reload.length > 0) {
    for (const [id, baseline] of reloadBaselines(reload, before)) state.set(id, baseline);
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
  return latestRecordsFromWorkouts(
    views,
    baselines,
    (ids, before) => loadExercisePrBaselines(db, userId, ids, { before }),
    limit,
  );
}
