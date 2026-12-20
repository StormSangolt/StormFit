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
