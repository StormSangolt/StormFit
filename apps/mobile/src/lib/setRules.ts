/** The one place for which sets count and how volume is summed, for both JS and SQL. */
import { and, isNotNull, ne, sql } from 'drizzle-orm';

import { exercises, type ExerciseType, type SetKind, sets } from '@/db/schema';

interface CountedSet {
  setKind: SetKind;
  completedAt: Date | null;
}

/** A working set is ticked and not a warmup. Records have their own rule (see `@/modules/stats`). */
export function isWorkingSet(set: CountedSet): boolean {
  return set.completedAt !== null && set.setKind !== 'warmup';
}

/** Assisted exercises record the helping weight: more is weaker, so their sets count but add no volume (#293). */
export function addsVolume(type: ExerciseType): boolean {
  return type !== 'bodyweight_assisted';
}

/** `isWorkingSet` as a condition on the `sets` table. */
export const workingSetSql = and(isNotNull(sets.completedAt), ne(sets.setKind, 'warmup'));

/** kg × reps summed over the joined sets, 0 without any. Needs `exercises` joined and `workingSetSql` as a condition. */
export const volumeSumSql = sql<number>`coalesce(sum(case when ${exercises.type} = 'bodyweight_assisted' then 0 else ${sets.weightKg} * ${sets.reps} end), 0)`;

/** The number shown on each set: 1, 2, 3 … for all but warmups, which get 0 and do not advance the count. */
export function setNumbers(list: readonly { setKind: SetKind }[]): number[] {
  let count = 0;
  return list.map((s) => (s.setKind === 'warmup' ? 0 : ++count));
}
