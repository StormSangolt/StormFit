/**
 * Records and progress per exercise, counted in SQL from local SQLite (works
 * offline, never reads every set into JS). Only ticked working sets with
 * weight and reps in finished workouts count; warmups never do (#120).
 */
import { and, asc, countDistinct, desc, eq, gt, isNotNull, max, ne, sql } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises, sets, workoutExercises, workouts } from '@/db/schema';

import { type ExerciseHistorySummary, MAX_1RM_REPS } from './exerciseStats';

/**
 * Epley in SQL, the same rule as `estimateOneRepMax`: null above `MAX_1RM_REPS` reps (MAX ignores
 * nulls). Rounding happens in `roundE1rm` after MAX; rounding is monotonic, so rounding the max
 * equals the max of the rounded values (#125).
 */
const e1rmSql = sql<number | null>`case when ${sets.reps} = 1 then ${sets.weightKg} when ${sets.reps} <= ${sql.raw(String(MAX_1RM_REPS))} then ${sets.weightKg} * (1 + ${sets.reps} / 30.0) else null end`;

function workingSets(db: AppDb, userId: string, exerciseId?: string) {
  return db
    .select({
      exerciseId: workoutExercises.exerciseId,
      workoutId: workouts.id,
      startedAt: workouts.startedAt,
      weightKg: sets.weightKg,
      reps: sets.reps,
      e1rm: e1rmSql.as('e1rm'),
    })
    .from(sets)
    .innerJoin(workoutExercises, eq(sets.workoutExerciseId, workoutExercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .innerJoin(exercises, eq(workoutExercises.exerciseId, exercises.id))
    .where(
      and(
        // Assisted exercises record the helping weight: more is weaker, so no records or graph for them.
        ne(exercises.type, 'bodyweight_assisted'),
        eq(workouts.userId, userId),
        isNotNull(workouts.endedAt),
        isNotNull(sets.completedAt),
        ne(sets.setKind, 'warmup'),
        gt(sets.weightKg, 0),
        gt(sets.reps, 0),
        exerciseId === undefined ? undefined : eq(workoutExercises.exerciseId, exerciseId),
      ),
    )
    .as('ws');
}

export interface ExerciseRecord {
  exerciseId: string;
  name: string;
  /** First primary muscle of the exercise, for the muscle filter in the Øvelser list; null when none is set. */
  primaryMuscle: string | null;
  /** Heaviest weight lifted, and the most reps done with it. */
  heaviestKg: number;
  heaviestReps: number;
  /** Best estimated 1RM over all sets (Epley, `estimateOneRepMax`); null when every set is above 12 reps. */
  bestE1rmKg: number | null;
  /** Number of finished workouts with the exercise. */
  workouts: number;
  lastPerformedAt: Date;
}

/** Every exercise the user has lifted weight in, most recently trained first. */
export function listExerciseRecords(db: AppDb, userId: string): ExerciseRecord[] {
  return readRecords(db, userId);
}

/** The records of one exercise, or null when it has no weighted lifts. */
export function getExerciseRecord(db: AppDb, userId: string, exerciseId: string): ExerciseRecord | null {
  return readRecords(db, userId, exerciseId)[0] ?? null;
}

function readRecords(db: AppDb, userId: string, exerciseId?: string): ExerciseRecord[] {
  const ws = workingSets(db, userId, exerciseId);
  const best = db
    .select({
      exerciseId: ws.exerciseId,
      heaviestKg: max(ws.weightKg).as('heaviest_kg'),
      bestE1rmKg: max(ws.e1rm).as('best_e1rm_kg'),
      workouts: countDistinct(ws.workoutId).as('workout_count'),
      lastPerformedAt: max(ws.startedAt).as('last_performed_at'),
    })
    .from(ws)
    .groupBy(ws.exerciseId)
    .as('best');
  const rows = db
    .select({
      exerciseId: best.exerciseId,
      name: exercises.name,
      primaryMuscles: exercises.primaryMuscles,
      heaviestKg: best.heaviestKg,
      heaviestReps: max(ws.reps),
      bestE1rmKg: best.bestE1rmKg,
      workouts: best.workouts,
      lastPerformedAt: best.lastPerformedAt,
    })
    .from(best)
    .innerJoin(exercises, eq(exercises.id, best.exerciseId))
    .innerJoin(ws, and(eq(ws.exerciseId, best.exerciseId), eq(ws.weightKg, best.heaviestKg)))
    .groupBy(best.exerciseId)
    .orderBy(desc(best.lastPerformedAt), asc(exercises.name))
    .all();
  return rows.map((r) => ({
    exerciseId: r.exerciseId,
    name: r.name,
    primaryMuscle: r.primaryMuscles[0] ?? null,
    heaviestKg: Number(r.heaviestKg),
    heaviestReps: Number(r.heaviestReps),
    bestE1rmKg: roundE1rm(r.bestE1rmKg),
    workouts: Number(r.workouts),
    lastPerformedAt: new Date(Number(r.lastPerformedAt)),
  }));
}

export interface ExerciseProgressPoint {
  workoutId: string;
  startedAt: Date;
  /** Heaviest weight in the workout. */
  heaviestKg: number;
  /** Best estimated 1RM in the workout; null when every set is above 12 reps. */
  bestE1rmKg: number | null;
}

/** One point per finished workout with the exercise, oldest first, for the graph. */
export function getExerciseProgress(db: AppDb, userId: string, exerciseId: string): ExerciseProgressPoint[] {
  const ws = workingSets(db, userId, exerciseId);
  return db
    .select({
      workoutId: ws.workoutId,
      startedAt: max(ws.startedAt),
      heaviestKg: max(ws.weightKg),
      bestE1rmKg: max(ws.e1rm),
    })
    .from(ws)
    .groupBy(ws.workoutId)
    .orderBy(asc(max(ws.startedAt)))
    .all()
    .map((r) => ({
      workoutId: r.workoutId,
      startedAt: new Date(Number(r.startedAt)),
      heaviestKg: Number(r.heaviestKg),
      bestE1rmKg: roundE1rm(r.bestE1rmKg),
    }));
}

/** Same rounding as `estimateOneRepMax` (0.1 kg). */
const roundE1rm = (kg: number | string | null) => (kg === null ? null : Math.round(Number(kg) * 10) / 10);

/** The four record tiles on the exercise page (#47), the same values as `summarizeExerciseHistory`. */
export type ExerciseRecordsSummary = Pick<
  ExerciseHistorySummary,
  'bestSet' | 'bestE1rmKg' | 'bestSetVolumeKg' | 'bestSessionVolumeKg'
>;

/**
 * Set volume in whole tenths of a kg, `Math.round(kg * reps * 10)` as in `summarizeExerciseHistory`
 * (missing reps count as 0). Summing tenths as integers gives the same session volume as its
 * running sum rounded to 0.1 kg after each set. `cast(x + 0.5)` equals `Math.round` for x >= 0;
 * reps are never negative when logged.
 */
const volumeTenthsSql = sql<number>`case when ${sets.weightKg} > 0 then cast(${sets.weightKg} * coalesce(${sets.reps}, 0) * 10 + 0.5 as integer) else 0 end`;

/**
 * All-time records of one exercise from the user's finished workouts, counted in SQL for only this
 * exercise (#124). Same rules as `summarizeExerciseHistory`: ticked non-warmup sets count, e1RM
 * needs weight and 1–12 reps, and on a tie for best set the earliest workout keeps it. Null when
 * the exercise has no ticked working set yet, and for assisted exercises, whose weight is help.
 */
export function loadExerciseRecordsSummary(
  db: AppDb,
  userId: string,
  exerciseId: string,
): ExerciseRecordsSummary | null {
  const type = db.select({ type: exercises.type }).from(exercises).where(eq(exercises.id, exerciseId)).get()?.type;
  if (type === undefined || type === 'bodyweight_assisted') return null;

  const ticked = and(
    eq(workoutExercises.exerciseId, exerciseId),
    eq(workouts.userId, userId),
    isNotNull(workouts.endedAt),
    isNotNull(sets.completedAt),
    ne(sets.setKind, 'warmup'),
  );
  const sessions = db
    .select({
      volumeTenths: sql<number>`sum(${volumeTenthsSql})`.as('session_volume_tenths'),
      bestSetTenths: sql<number>`max(${volumeTenthsSql})`.as('best_set_volume_tenths'),
      bestE1rm: sql<number | null>`max(case when ${sets.weightKg} > 0 and ${sets.reps} > 0 then ${e1rmSql} end)`.as(
        'best_e1rm',
      ),
    })
    .from(sets)
    .innerJoin(workoutExercises, eq(sets.workoutExerciseId, workoutExercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .where(ticked)
    .groupBy(workouts.id)
    .as('sessions');
  const totals = db
    .select({
      sessions: sql<number>`count(*)`,
      bestSessionTenths: max(sessions.volumeTenths),
      bestSetTenths: max(sessions.bestSetTenths),
      bestE1rm: max(sessions.bestE1rm),
    })
    .from(sessions)
    .get();
  if (!totals || Number(totals.sessions) === 0) return null;

  // Heaviest weight, then the most reps with it; on a full tie the earliest workout keeps the record.
  const repsOrZero = sql<number>`coalesce(${sets.reps}, 0)`;
  const best = db
    .select({ weightKg: sets.weightKg, reps: repsOrZero, startedAt: workouts.startedAt })
    .from(sets)
    .innerJoin(workoutExercises, eq(sets.workoutExerciseId, workoutExercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .where(and(ticked, gt(sets.weightKg, 0)))
    .orderBy(desc(sets.weightKg), desc(repsOrZero), asc(workouts.startedAt))
    .limit(1)
    .get();

  return {
    bestSet: best ? { weightKg: Number(best.weightKg), reps: Number(best.reps), date: best.startedAt } : null,
    bestE1rmKg: roundE1rm(totals.bestE1rm),
    bestSetVolumeKg: Math.max(0, Number(totals.bestSetTenths ?? 0)) / 10,
    bestSessionVolumeKg: Math.max(0, Number(totals.bestSessionTenths ?? 0)) / 10,
  };
}
