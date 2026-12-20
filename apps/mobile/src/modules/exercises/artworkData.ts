import { exercises } from '@/db/schema';

/** What an exercise picture needs: the bundled illustration, or the muscle map and equipment icon. */
export interface ExerciseArtworkData {
  hevyTemplateId: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string | null;
}

/** Fallback artwork when an exercise row has not been loaded yet. */
export const EMPTY_EXERCISE_ARTWORK: ExerciseArtworkData = {
  hevyTemplateId: null,
  primaryMuscles: [],
  secondaryMuscles: [],
  equipment: null,
};

/** Drizzle select columns required to build `ExerciseArtworkData` from the `exercises` table. */
export const exerciseArtworkColumns = {
  hevyTemplateId: exercises.hevyTemplateId,
  primaryMuscles: exercises.primaryMuscles,
  secondaryMuscles: exercises.secondaryMuscles,
  equipment: exercises.equipment,
} as const;

/** Picks the artwork fields from a joined exercise query row. */
export function toExerciseArtwork(row: ExerciseArtworkData): ExerciseArtworkData {
  return {
    hevyTemplateId: row.hevyTemplateId,
    primaryMuscles: row.primaryMuscles,
    secondaryMuscles: row.secondaryMuscles,
    equipment: row.equipment,
  };
}

/** Replaces the flat artwork columns on a joined exercise row with a nested `artwork` property. */
export function withExerciseArtwork<T extends ExerciseArtworkData>(
  row: T,
): Omit<T, keyof ExerciseArtworkData> & { artwork: ExerciseArtworkData } {
  const { hevyTemplateId, primaryMuscles, secondaryMuscles, equipment, ...rest } = row;
  return {
    ...rest,
    artwork: { hevyTemplateId, primaryMuscles, secondaryMuscles, equipment },
  };
}
