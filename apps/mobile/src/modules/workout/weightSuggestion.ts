/**
 * Weight suggestion after «Erstatt» (#80): an exercise never logged before shows the replaced exercise's
 * last weights, when it is the same movement. Local only (app_meta), nothing is synced.
 */
import { eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { appMeta, workoutExercises } from '@/db/schema';
import { getExerciseListItem, isSameMovement } from '@/modules/exercises';

import { getPreviousSets } from './reads';
import type { Tx } from './types';

export interface WeightSuggestion {
  /** Name of the exercise the weights come from. */
  fromName: string;
  /** Its weight per set last time, by set position. */
  weightsKg: (number | null)[];
}

const key = (workoutExerciseId: string) => `weight_suggestion:${workoutExerciseId}`;

/**
 * Remembers where the weights can come from, in the replace transaction. A replaced exercise that was
 * never logged itself passes on its own source (barbell → dumbbell → machine still finds the barbell).
 */
export function rememberWeightSource(tx: Tx, userId: string, workoutExerciseId: string, replacedExerciseId: string): void {
  const logged = getPreviousSets(tx, userId, [replacedExerciseId]).has(replacedExerciseId);
  if (!logged && tx.select().from(appMeta).where(eq(appMeta.key, key(workoutExerciseId))).get()) return;
  tx.insert(appMeta)
    .values({ key: key(workoutExerciseId), value: replacedExerciseId })
    .onConflictDoUpdate({ target: appMeta.key, set: { value: replacedExerciseId } })
    .run();
}

/** Suggestions per workout exercise id. An exercise with its own history never gets one. */
export function getWeightSuggestions(db: AppDb, userId: string, workoutId: string): Map<string, WeightSuggestion> {
  const result = new Map<string, WeightSuggestion>();
  const items = db
    .select({ id: workoutExercises.id, exerciseId: workoutExercises.exerciseId })
    .from(workoutExercises)
    .where(eq(workoutExercises.workoutId, workoutId))
    .all();
  for (const item of items) {
    const sourceId = db.select().from(appMeta).where(eq(appMeta.key, key(item.id))).get()?.value;
    if (!sourceId) continue;
    const source = getExerciseListItem(db, sourceId);
    const target = getExerciseListItem(db, item.exerciseId);
    if (!source || !target || !isSameMovement(source, target)) continue;
    const previous = getPreviousSets(db, userId, [source.id, target.id]);
    const sourceSets = previous.get(source.id);
    if (previous.has(target.id) || !sourceSets) continue;
    result.set(item.id, { fromName: source.name, weightsKg: sourceSets.map((s) => s.weightKg) });
  }
  return result;
}
