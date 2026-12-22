import { eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';

import type { ExerciseListItem } from './search';

/** Reads one exercise as a list item, or null if it is gone from the library. */
export function getExerciseListItem(db: AppDb, id: string): ExerciseListItem | null {
  return (
    db
      .select({
        id: exercises.id,
        hevyTemplateId: exercises.hevyTemplateId,
        name: exercises.name,
        type: exercises.type,
        primaryMuscles: exercises.primaryMuscles,
        secondaryMuscles: exercises.secondaryMuscles,
        equipment: exercises.equipment,
      })
      .from(exercises)
      .where(eq(exercises.id, id))
      .get() ?? null
  );
}

/**
 * Orders candidates for «Erstatt» (#28): same primary muscle first, then same
 * equipment, then the incoming order (alphabetical or search relevance).
 * The exercise being replaced is left out.
 */
export function sortBySimilarity(
  candidates: readonly ExerciseListItem[],
  source: Pick<ExerciseListItem, 'id' | 'primaryMuscles' | 'equipment'>,
): ExerciseListItem[] {
  const score = (e: ExerciseListItem) => {
    const sameMuscle = e.primaryMuscles.some((m) => source.primaryMuscles.includes(m));
    const sameEquipment = e.equipment === source.equipment;
    return (sameMuscle ? 2 : 0) + (sameEquipment ? 1 : 0);
  };
  return candidates
    .filter((e) => e.id !== source.id)
    .map((e, i) => ({ e, i, s: score(e) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.e);
}

/** A name without its equipment suffix: «Bench Press (Barbell)» → «bench press». */
const movementName = (name: string) => name.replace(/\s*\([^()]*\)\s*$/, '').trim().toLowerCase();

/**
 * The same movement with other equipment (#80): same name without the suffix, same primary muscle and
 * same type (so help on an assisted exercise is never taken for load).
 */
export function isSameMovement(
  a: Pick<ExerciseListItem, 'id' | 'name' | 'type' | 'primaryMuscles'>,
  b: Pick<ExerciseListItem, 'id' | 'name' | 'type' | 'primaryMuscles'>,
): boolean {
  return (
    a.id !== b.id &&
    a.type === b.type &&
    movementName(a.name) === movementName(b.name) &&
    a.primaryMuscles.some((m) => b.primaryMuscles.includes(m))
  );
}
