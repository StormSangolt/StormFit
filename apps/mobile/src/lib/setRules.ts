/** The one place for which sets count and how volume is summed, for both JS and SQL. */
import { and, isNotNull, ne, not, or, sql } from 'drizzle-orm';

import { exercises, type ExerciseType, type SetKind, sets } from '@/db/schema';

import { roundWeightKg } from './weight';

interface CountedSet {
  setKind: SetKind;
  completedAt: Date | null;
}

/** A working set is ticked and not a warmup. Records also count warmups: see `isRecordSet`. */
export function isWorkingSet(set: CountedSet): boolean {
  return set.completedAt !== null && set.setKind !== 'warmup';
}

/** Assisted exercises record the helping weight: more is weaker, so it is never a lift, a record or volume (#293). */
export function isAssisted(type: ExerciseType): boolean {
  return type === 'bodyweight_assisted';
}

/**
 * The weight a set moves, for volume and estimated 1RM (#59): body weight + extra weight on bodyweight
 * exercises, body weight − help on assisted ones (never below 0), otherwise the logged weight.
 * Without a known body weight the extra weight counts alone and assisted sets have no load (#293).
 * «Heaviest weight» and «most reps at a weight» use the logged weight, never this.
 */
export function loadKg(type: ExerciseType | undefined, loggedKg: number | null, bodyWeightKg: number | null | undefined): number | null {
  const weightKg = loggedKg === null ? null : roundWeightKg(loggedKg);
  if (type === 'bodyweight_assisted') return bodyWeightKg == null ? null : Math.max(0, bodyWeightKg - (weightKg ?? 0));
  if (type === 'bodyweight_weighted' && bodyWeightKg != null) return bodyWeightKg + Math.max(0, weightKg ?? 0);
  return weightKg;
}

/** Sets behind the records and best values: ticked, warmups included (#145) except for assisted exercises. */
export function isRecordSet(set: CountedSet, type: ExerciseType): boolean {
  return isWorkingSet(set) || (set.completedAt !== null && !isAssisted(type));
}

/** `isAssisted` as a condition on the `exercises` table. */
export const assistedSql = sql`${exercises.type} = 'bodyweight_assisted'`;

/** `isWorkingSet` as a condition on the `sets` table. */
export const workingSetSql = and(isNotNull(sets.completedAt), ne(sets.setKind, 'warmup'));

/** `isRecordSet` as a condition; needs `exercises` joined. */
export const recordSetSql = and(isNotNull(sets.completedAt), or(ne(sets.setKind, 'warmup'), not(assistedSql)));

/** Weights the user logged; two phones can log the same day, so ties fall back to the latest edit, then id. */
const loggedWeights = `select bm.weight_kg from body_measurements bm
  where bm.user_id = "workouts"."user_id" and bm.weight_kg is not null`;

/** Start of the local day after the workout started, in epoch ms. */
const nextLocalDay = `cast(strftime('%s', "workouts"."started_at" / 1000, 'unixepoch', 'localtime', 'start of day', '+1 day', 'utc') as integer) * 1000`;

/**
 * Body weight (kg) for a workout (#59): the last one logged on or before its local day, else the first
 * one after it, null without any. Needs `workouts` in the query. Raw names, because Drizzle drops the
 * table name in single-table queries and the subquery would then compare its own columns.
 */
export const bodyWeightSql = sql<number | null>`${sql.raw(`coalesce(
  (${loggedWeights} and bm.measured_at < ${nextLocalDay} order by bm.measured_at desc, bm.updated_at desc, bm.id desc limit 1),
  (${loggedWeights} and bm.measured_at >= ${nextLocalDay} order by bm.measured_at asc, bm.updated_at desc, bm.id desc limit 1)
)`)}`;

/** `bodyWeightSql`, looked up only for exercises where it counts. Needs `workouts` and `exercises` joined. */
export const setBodyWeightSql = sql<
  number | null
>`case when ${exercises.type} in ('bodyweight_weighted', 'bodyweight_assisted') then ${bodyWeightSql} end`;

/** `roundWeightKg` for the set's weight. Older sets on the phone can have 3 decimals, so compare and show records with this (#256). */
export const setWeightSql = sql<number | null>`(round(round(${sets.weightKg} * 100, 4)) / 100.0)`;

/** `loadKg` for the joined set. Needs `workouts` and `exercises` joined. */
export const loadSql = sql<number | null>`case ${exercises.type}
  when 'bodyweight_assisted' then max(${bodyWeightSql} - coalesce(${setWeightSql}, 0), 0)
  when 'bodyweight_weighted' then coalesce(${bodyWeightSql} + max(coalesce(${setWeightSql}, 0), 0), ${setWeightSql})
  else ${setWeightSql} end`;

/** Load × reps summed over the joined sets, 0 without any. Needs `workouts` and `exercises` joined and `workingSetSql` as a condition. */
export const volumeSumSql = sql<number>`coalesce(sum(${loadSql} * ${sets.reps}), 0)`;

/** The number shown on each set: 1, 2, 3 … for all but warmups, which get 0 and do not advance the count. */
export function setNumbers(list: readonly { setKind: SetKind }[]): number[] {
  let count = 0;
  return list.map((s) => (s.setKind === 'warmup' ? 0 : ++count));
}
