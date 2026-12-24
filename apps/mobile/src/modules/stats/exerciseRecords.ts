/**
 * Records and progress per exercise, counted in SQL from local SQLite (works
 * offline, never reads every set into JS). Only ticked sets in finished workouts
 * count. Warmups count for records (#145), never for volume or the graph. Weight
 * records need weight and reps.
 */
import { and, asc, countDistinct, desc, eq, gt, isNotNull, max, min, sql } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { type ExerciseType, exercises, sets, workoutExercises, workouts } from '@/db/schema';
import { assistedSql, isAssisted, loadSql, recordSetSql, setBodyWeightSql, setWeightSql, workingSetSql } from '@/lib/setRules';

import { type ExerciseHistorySummary, MAX_1RM_REPS } from './exerciseStats';

/**
 * Epley in SQL, the same rule as `estimateOneRepMax`: null above `MAX_1RM_REPS` reps (MAX ignores
 * nulls). Rounding happens in `roundE1rm` after MAX; rounding is monotonic, so rounding the max
 * equals the max of the rounded values (#125). The weight is the set's total load, body weight
 * included (#59); needs `workouts` and `exercises` joined.
 */
export const e1rmSql = sql<number | null>`case when ${sets.reps} = 1 then ${loadSql} when ${sets.reps} <= ${sql.raw(String(MAX_1RM_REPS))} then ${loadSql} * (1 + ${sets.reps} / 30.0) else null end`;

/** A lift: weight and reps on an exercise that is not assisted. Needs `exercises` joined. */
export const liftedSql = sql`not (${assistedSql}) and ${sets.weightKg} > 0 and ${sets.reps} > 0`;

/** Like `liftedSql`, but body weight is a load too (#59): the sets with an e1RM. Needs `workouts` and `exercises` joined. */
export const loadedSql = sql`not (${assistedSql}) and ${sets.reps} > 0 and ${loadSql} > 0`;

/** Ticked sets with a load (`loadSql`); `weightKg` is the logged weight, null without any. Records include warmups (#145); the graph does not. */
function liftedSets(db: AppDb, userId: string, warmups: 'withWarmups' | 'withoutWarmups', exerciseId?: string) {
  return db
    .select({
      exerciseId: workoutExercises.exerciseId,
      workoutId: workouts.id,
      startedAt: workouts.startedAt,
      weightKg: sql<number | null>`case when ${sets.weightKg} > 0 then ${setWeightSql} end`.as('ws_weight_kg'),
      reps: sets.reps,
      e1rm: e1rmSql.as('e1rm'),
    })
    .from(sets)
    .innerJoin(workoutExercises, eq(sets.workoutExerciseId, workoutExercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .innerJoin(exercises, eq(workoutExercises.exerciseId, exercises.id))
    .where(
      and(
        eq(workouts.userId, userId),
        isNotNull(workouts.endedAt),
        warmups === 'withWarmups' ? recordSetSql : workingSetSql,
        loadedSql,
        exerciseId === undefined ? undefined : eq(workoutExercises.exerciseId, exerciseId),
      ),
    )
    .as('ws');
}

export interface ExerciseRecord {
  exerciseId: string;
  name: string;
  /** Heaviest logged weight, and the most reps done with it; null when every set was body weight only (#59). */
  heaviestKg: number | null;
  heaviestReps: number | null;
  /** Best estimated 1RM over all sets (Epley, `estimateOneRepMax`); null when every set is above 12 reps. */
  bestE1rmKg: number | null;
  /** Body weight counted in `bestE1rmKg` (#59); null when none is. */
  e1rmBodyWeightKg: number | null;
  /** Number of finished workouts with the exercise. */
  workouts: number;
  lastPerformedAt: Date;
}

/** The records of one exercise, or null when it has no sets with a load. */
export function getExerciseRecord(db: AppDb, userId: string, exerciseId: string): ExerciseRecord | null {
  const record = readRecords(db, userId, exerciseId)[0];
  return record ? { ...record, e1rmBodyWeightKg: readE1rmBodyWeight(db, userId, exerciseId) } : null;
}

/** The body weight in the exercise's best estimated 1RM (#59), so the UI can show what the number consists of. */
function readE1rmBodyWeight(db: AppDb, userId: string, exerciseId: string): number | null {
  const row = db
    .select({ bodyWeightKg: setBodyWeightSql })
    .from(sets)
    .innerJoin(workoutExercises, eq(sets.workoutExerciseId, workoutExercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .innerJoin(exercises, eq(workoutExercises.exerciseId, exercises.id))
    .where(
      and(
        eq(workoutExercises.exerciseId, exerciseId),
        eq(workouts.userId, userId),
        isNotNull(workouts.endedAt),
        recordSetSql,
        loadedSql,
        sql`${e1rmSql} is not null`,
      ),
    )
    .orderBy(desc(e1rmSql), asc(workouts.startedAt))
    .limit(1)
    .get();
  return row?.bodyWeightKg ?? null;
}

function readRecords(db: AppDb, userId: string, exerciseId: string): Omit<ExerciseRecord, 'e1rmBodyWeightKg'>[] {
  const ws = liftedSets(db, userId, 'withWarmups', exerciseId);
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
      heaviestKg: best.heaviestKg,
      heaviestReps: max(ws.reps),
      bestE1rmKg: best.bestE1rmKg,
      workouts: best.workouts,
      lastPerformedAt: best.lastPerformedAt,
    })
    .from(best)
    .innerJoin(exercises, eq(exercises.id, best.exerciseId))
    // Left join: `heaviestKg` is null without extra weight, and null never equals null.
    .leftJoin(ws, and(eq(ws.exerciseId, best.exerciseId), eq(ws.weightKg, best.heaviestKg)))
    .groupBy(best.exerciseId)
    .orderBy(desc(best.lastPerformedAt), asc(exercises.name))
    .all();
  return rows.map((r) => ({
    exerciseId: r.exerciseId,
    name: r.name,
    heaviestKg: numberOrNull(r.heaviestKg),
    heaviestReps: numberOrNull(r.heaviestReps),
    bestE1rmKg: roundE1rm(r.bestE1rmKg),
    workouts: Number(r.workouts),
    lastPerformedAt: new Date(Number(r.lastPerformedAt)),
  }));
}

/** One row of the Øvelser list (#126): every exercise with a ticked set, whatever its type. */
export interface ExerciseListEntry {
  exerciseId: string;
  name: string;
  type: ExerciseType;
  /** All primary muscles, for the muscle filter. */
  primaryMuscles: string[];
  /** Heaviest weight lifted with reps, and the most reps done with it; null without such a set and for assisted exercises. */
  heaviestKg: number | null;
  heaviestReps: number | null;
  /** Best estimated 1RM (same rule as `ExerciseRecord`); null when no set allows one. */
  bestE1rmKg: number | null;
  /** Most reps in one set; null when no set has reps. */
  mostReps: number | null;
  /** Longest set duration in seconds; null when no set has a duration. */
  longestDurationS: number | null;
  /** Heaviest weight on any set, with or without reps (carries, sleds); null for assisted exercises. */
  heaviestLoadKg: number | null;
  /** Longest set distance in metres; null when no set has a distance. */
  longestDistanceM: number | null;
  /** Assisted exercises only: least help used on a set with reps (0 = no help), and the most reps with it. */
  leastAssistKg: number | null;
  leastAssistReps: number | null;
  /** Number of finished workouts with the exercise. */
  workouts: number;
  lastPerformedAt: Date;
}

/**
 * Ticked sets of every exercise type in finished workouts, with the per-type values the list needs.
 * Warmups count (#145), except for assisted exercises, which have no records.
 */
function listedSets(db: AppDb, userId: string, alias: string) {
  return db
    .select({
      exerciseId: workoutExercises.exerciseId,
      workoutId: workouts.id,
      startedAt: workouts.startedAt,
      reps: sets.reps,
      durationS: sets.durationS,
      distanceM: sets.distanceM,
      loadKg: sql<number | null>`case when not (${assistedSql}) and ${sets.weightKg} > 0 then ${setWeightSql} end`.as(
        `${alias}_load_kg`,
      ),
      // Assisted exercises record the helping weight: more is weaker, so it is never a lift or an e1RM.
      liftKg: sql<number | null>`case when ${liftedSql} then ${setWeightSql} end`.as(`${alias}_lift_kg`),
      e1rm: sql<number | null>`case when ${loadedSql} then ${e1rmSql} end`.as(`${alias}_e1rm`),
      assistKg: sql<number | null>`case when ${assistedSql} and ${sets.reps} > 0 then max(coalesce(${setWeightSql}, 0), 0) end`.as(
        `${alias}_assist_kg`,
      ),
    })
    .from(sets)
    .innerJoin(workoutExercises, eq(sets.workoutExerciseId, workoutExercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .innerJoin(exercises, eq(workoutExercises.exerciseId, exercises.id))
    .where(
      and(
        eq(workouts.userId, userId),
        isNotNull(workouts.endedAt),
        recordSetSql,
      ),
    )
    .as(alias);
}

/** Every exercise with a ticked set in a finished workout, most recently trained first (#126). */
export function listExerciseRecords(db: AppDb, userId: string): ExerciseListEntry[] {
  const ls = listedSets(db, userId, 'ls');
  const best = db
    .select({
      exerciseId: ls.exerciseId,
      heaviestKg: max(ls.liftKg).as('heaviest_kg'),
      bestE1rmKg: max(ls.e1rm).as('best_e1rm_kg'),
      mostReps: sql<number | null>`max(case when ${ls.reps} > 0 then ${ls.reps} end)`.as('most_reps'),
      heaviestLoadKg: max(ls.loadKg).as('heaviest_load_kg'),
      longestDistanceM: sql<number | null>`max(case when ${ls.distanceM} > 0 then ${ls.distanceM} end)`.as(
        'longest_distance_m',
      ),
      longestDurationS: sql<number | null>`max(case when ${ls.durationS} > 0 then ${ls.durationS} end)`.as(
        'longest_duration_s',
      ),
      leastAssistKg: min(ls.assistKg).as('least_assist_kg'),
      workouts: countDistinct(ls.workoutId).as('workout_count'),
      lastPerformedAt: max(ls.startedAt).as('last_performed_at'),
    })
    .from(ls)
    .groupBy(ls.exerciseId)
    .as('best');
  // The sets at the heaviest lift and at the least help, for the reps done with them.
  const heavy = listedSets(db, userId, 'heavy');
  const help = listedSets(db, userId, 'help');
  const rows = db
    .select({
      exerciseId: best.exerciseId,
      name: exercises.name,
      type: exercises.type,
      primaryMuscles: exercises.primaryMuscles,
      heaviestKg: best.heaviestKg,
      heaviestReps: max(heavy.reps),
      bestE1rmKg: best.bestE1rmKg,
      mostReps: best.mostReps,
      longestDurationS: best.longestDurationS,
      heaviestLoadKg: best.heaviestLoadKg,
      longestDistanceM: best.longestDistanceM,
      leastAssistKg: best.leastAssistKg,
      leastAssistReps: max(help.reps),
      workouts: best.workouts,
      lastPerformedAt: best.lastPerformedAt,
    })
    .from(best)
    .innerJoin(exercises, eq(exercises.id, best.exerciseId))
    .leftJoin(heavy, and(eq(heavy.exerciseId, best.exerciseId), eq(heavy.liftKg, best.heaviestKg)))
    .leftJoin(help, and(eq(help.exerciseId, best.exerciseId), eq(help.assistKg, best.leastAssistKg)))
    .groupBy(best.exerciseId)
    .orderBy(desc(best.lastPerformedAt), asc(exercises.name))
    .all();
  return rows.map((r) => ({
    exerciseId: r.exerciseId,
    name: r.name,
    type: r.type,
    primaryMuscles: r.primaryMuscles,
    heaviestKg: numberOrNull(r.heaviestKg),
    heaviestReps: numberOrNull(r.heaviestReps),
    bestE1rmKg: roundE1rm(r.bestE1rmKg),
    mostReps: numberOrNull(r.mostReps),
    longestDurationS: numberOrNull(r.longestDurationS),
    heaviestLoadKg: numberOrNull(r.heaviestLoadKg),
    longestDistanceM: numberOrNull(r.longestDistanceM),
    leastAssistKg: numberOrNull(r.leastAssistKg),
    leastAssistReps: numberOrNull(r.leastAssistReps),
    workouts: Number(r.workouts),
    lastPerformedAt: new Date(Number(r.lastPerformedAt)),
  }));
}

const numberOrNull = (value: number | string | null | undefined) =>
  value === null || value === undefined ? null : Number(value);

export interface ExerciseProgressPoint {
  workoutId: string;
  startedAt: Date;
  /** Heaviest logged weight in the workout; null when every set was body weight only. */
  heaviestKg: number | null;
  /** Best estimated 1RM in the workout; null when every set is above 12 reps. */
  bestE1rmKg: number | null;
}

/** One point per finished workout with a working set of the exercise, oldest first, for the graph. */
export function getExerciseProgress(db: AppDb, userId: string, exerciseId: string): ExerciseProgressPoint[] {
  const ws = liftedSets(db, userId, 'withoutWarmups', exerciseId);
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
      heaviestKg: numberOrNull(r.heaviestKg),
      bestE1rmKg: roundE1rm(r.bestE1rmKg),
    }));
}

/** Same rounding as `estimateOneRepMax` (0.1 kg). */
export const roundE1rm = (kg: number | string | null) => (kg === null ? null : Math.round(Number(kg) * 10) / 10);

/** The four record tiles on the exercise page (#47), the same values as `summarizeExerciseHistory`. */
export type ExerciseRecordsSummary = Pick<
  ExerciseHistorySummary,
  'bestSet' | 'bestE1rmKg' | 'bestSetVolumeKg' | 'bestSessionVolumeKg'
> &
  Pick<ExerciseRecord, 'e1rmBodyWeightKg'>;

/**
 * Set volume in whole tenths of a kg, `Math.round(kg * reps * 10)` as in `summarizeExerciseHistory`
 * (missing reps count as 0). Summing tenths as integers gives the same session volume as its
 * running sum rounded to 0.1 kg after each set. `cast(x + 0.5)` equals `Math.round` for x >= 0;
 * reps are never negative when logged. Warmups never add volume.
 */
const volumeTenthsSql = sql<number>`case when ${sets.setKind} <> 'warmup' and ${loadSql} > 0 then cast(${loadSql} * coalesce(${sets.reps}, 0) * 10 + 0.5 as integer) else 0 end`;

/**
 * All-time records of one exercise from the user's finished workouts, counted in SQL for only this
 * exercise (#124). Same rules as `summarizeExerciseHistory`: ticked sets count, warmups only for
 * best set and e1RM (#145), e1RM needs weight and 1–12 reps, and on a tie for best set the earliest workout keeps it. Null when
 * the exercise has no ticked set yet, and for assisted exercises, whose weight is help.
 */
export function loadExerciseRecordsSummary(
  db: AppDb,
  userId: string,
  exerciseId: string,
): ExerciseRecordsSummary | null {
  const type = db.select({ type: exercises.type }).from(exercises).where(eq(exercises.id, exerciseId)).get()?.type;
  if (type === undefined || isAssisted(type)) return null;

  const ticked = and(
    eq(workoutExercises.exerciseId, exerciseId),
    eq(workouts.userId, userId),
    isNotNull(workouts.endedAt),
    isNotNull(sets.completedAt),
  );
  const sessions = db
    .select({
      volumeTenths: sql<number>`sum(${volumeTenthsSql})`.as('session_volume_tenths'),
      bestSetTenths: sql<number>`max(${volumeTenthsSql})`.as('best_set_volume_tenths'),
      bestE1rm: sql<number | null>`max(case when ${loadedSql} then ${e1rmSql} end)`.as(
        'best_e1rm',
      ),
    })
    .from(sets)
    .innerJoin(workoutExercises, eq(sets.workoutExerciseId, workoutExercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .innerJoin(exercises, eq(workoutExercises.exerciseId, exercises.id))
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
    .select({ weightKg: setWeightSql, reps: repsOrZero, startedAt: workouts.startedAt })
    .from(sets)
    .innerJoin(workoutExercises, eq(sets.workoutExerciseId, workoutExercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .where(and(ticked, gt(sets.weightKg, 0)))
    .orderBy(desc(setWeightSql), desc(repsOrZero), asc(workouts.startedAt))
    .limit(1)
    .get();

  return {
    bestSet: best ? { weightKg: Number(best.weightKg), reps: Number(best.reps), date: best.startedAt } : null,
    bestE1rmKg: roundE1rm(totals.bestE1rm),
    e1rmBodyWeightKg: readE1rmBodyWeight(db, userId, exerciseId),
    bestSetVolumeKg: Math.max(0, Number(totals.bestSetTenths ?? 0)) / 10,
    bestSessionVolumeKg: Math.max(0, Number(totals.bestSessionTenths ?? 0)) / 10,
  };
}
