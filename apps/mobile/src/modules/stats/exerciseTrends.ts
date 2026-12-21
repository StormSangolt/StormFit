/**
 * Sparkline data for the Øvelser list (#123): the best values per workout for every exercise,
 * read in one SQL query (never one query per row). Only ticked working sets in finished workouts.
 */
import { and, asc, eq, isNotNull, lte, ne, sql } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises, sets, workoutExercises, workouts } from '@/db/schema';

import { e1rmSql, type ExerciseListEntry, roundE1rm } from './exerciseRecords';
import { exerciseHeadline } from './exerciseRows';

/** Newest workouts per exercise in a sparkline. */
export const SPARKLINE_WORKOUTS = 12;

/** One workout's best values for one exercise; null when no set in it has that value. */
export interface ExerciseTrendPoint {
  startedAt: Date;
  /** Best estimated 1RM (same rule as the list's best e1RM). */
  e1rmKg: number | null;
  /** Heaviest weight with reps; never for assisted exercises (their weight is help). */
  liftKg: number | null;
  reps: number | null;
  durationS: number | null;
}

/** What a sparkline plots: the row's headline metric, with e1RM first when the exercise has one. */
export type SparklineMetric = 'e1rm' | 'weight' | 'reps' | 'duration';

export interface Sparkline {
  metric: SparklineMetric;
  /** Oldest first; kg for e1rm and weight, seconds for duration. At least two values. */
  values: number[];
}

const lifted = sql`${exercises.type} <> 'bodyweight_assisted' and ${sets.weightKg} > 0 and ${sets.reps} > 0`;

/** Per exercise, its newest `limit` finished workouts' best values, oldest first. One query for all exercises. */
export function loadExerciseTrends(
  db: AppDb,
  userId: string,
  limit = SPARKLINE_WORKOUTS,
): Map<string, ExerciseTrendPoint[]> {
  const startedAt = sql<number>`max(${workouts.startedAt})`;
  const perWorkout = db
    .select({
      exerciseId: workoutExercises.exerciseId,
      startedAt: startedAt.as('trend_started_at'),
      e1rmKg: sql<number | null>`max(case when ${lifted} then ${e1rmSql} end)`.as('trend_e1rm'),
      liftKg: sql<number | null>`max(case when ${lifted} then ${sets.weightKg} end)`.as('trend_lift'),
      reps: sql<number | null>`max(case when ${sets.reps} > 0 then ${sets.reps} end)`.as('trend_reps'),
      durationS: sql<number | null>`max(case when ${sets.durationS} > 0 then ${sets.durationS} end)`.as(
        'trend_duration',
      ),
      rank: sql<number>`row_number() over (partition by ${workoutExercises.exerciseId} order by ${startedAt} desc, ${workouts.id} desc)`.as(
        'trend_rank',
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
        isNotNull(sets.completedAt),
        ne(sets.setKind, 'warmup'),
      ),
    )
    .groupBy(workoutExercises.exerciseId, workouts.id)
    .as('per_workout');
  const rows = db
    .select()
    .from(perWorkout)
    .where(lte(perWorkout.rank, limit))
    .orderBy(asc(perWorkout.exerciseId), asc(perWorkout.startedAt))
    .all();
  const out = new Map<string, ExerciseTrendPoint[]>();
  for (const r of rows) {
    const points = out.get(r.exerciseId) ?? [];
    points.push({
      startedAt: new Date(Number(r.startedAt)),
      e1rmKg: roundE1rm(r.e1rmKg),
      liftKg: numberOrNull(r.liftKg),
      reps: numberOrNull(r.reps),
      durationS: numberOrNull(r.durationS),
    });
    out.set(r.exerciseId, points);
  }
  return out;
}

const numberOrNull = (value: number | string | null | undefined) =>
  value === null || value === undefined ? null : Number(value);

/**
 * Pure: the sparkline of one row. Best e1RM per workout when the exercise has one; otherwise its
 * headline metric (heaviest lift, most reps or longest time). Assisted exercises and rows with
 * fewer than two values get none.
 */
export function sparklineFor(
  entry: Pick<
    ExerciseListEntry,
    'type' | 'bestE1rmKg' | 'heaviestKg' | 'heaviestReps' | 'mostReps' | 'longestDurationS' | 'leastAssistKg' | 'leastAssistReps'
  >,
  points: readonly ExerciseTrendPoint[] | undefined,
): Sparkline | null {
  if (!points || entry.type === 'bodyweight_assisted') return null;
  const headline = exerciseHeadline(entry);
  const metric: SparklineMetric | null =
    entry.bestE1rmKg !== null
      ? 'e1rm'
      : headline.kind === 'weight'
        ? 'weight'
        : headline.kind === 'reps'
          ? 'reps'
          : headline.kind === 'duration'
            ? 'duration'
            : null;
  if (metric === null) return null;
  const pick = (p: ExerciseTrendPoint) =>
    metric === 'e1rm' ? p.e1rmKg : metric === 'weight' ? p.liftKg : metric === 'reps' ? p.reps : p.durationS;
  const values = points.map(pick).filter((v): v is number => v !== null);
  return values.length >= 2 ? { metric, values } : null;
}
