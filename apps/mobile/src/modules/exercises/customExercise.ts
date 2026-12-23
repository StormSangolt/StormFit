import { exerciseTypes, type ExerciseType } from '@/db/schema';

import { type Equipment, equipmentTypes, muscleGroups, type MuscleGroup } from './search';

export const CUSTOM_EXERCISE_NAME_MIN = 2;
export const CUSTOM_EXERCISE_NAME_MAX = 60;

/** Equipment choices for a custom exercise (translated under `exercises:equipment.<value>`). */
export const EQUIPMENT_OPTIONS: readonly Equipment[] = equipmentTypes;

/** Main and secondary muscle choices for a custom exercise (translated under `exercises:muscle.<value>`). */
export const MUSCLE_OPTIONS: readonly MuscleGroup[] = muscleGroups;

/** Each one counts half a set in the statistics, so a long list makes the training look like more than it was. */
export const SECONDARY_MUSCLES_MAX = 5;

/** Pure: adds or removes a secondary muscle. A new one is left out when the list is full; one must be removed first. */
export function toggleSecondaryMuscle(chosen: readonly MuscleGroup[], muscle: MuscleGroup): readonly MuscleGroup[] {
  if (chosen.includes(muscle)) return chosen.filter((m) => m !== muscle);
  return chosen.length < SECONDARY_MUSCLES_MAX ? [...chosen, muscle] : chosen;
}

export interface CustomExerciseInput {
  name: string;
  type: string;
  primaryMuscle?: string | null;
  secondaryMuscles?: readonly string[];
  equipment?: string | null;
}

export interface CustomExerciseValue {
  name: string;
  type: ExerciseType;
  primaryMuscle: string | null;
  secondaryMuscles: string[];
  equipment: string | null;
}

export type CustomExerciseErrorCode = 'name' | 'type' | 'duplicate';

export type CustomExerciseValidation =
  | { ok: true; value: CustomExerciseValue }
  | { ok: false; code: CustomExerciseErrorCode };

/** Lowercases and removes whitespace so "Bench Press" and "benchpress" count as the same name. */
function nameKey(name: string): string {
  return name.toLowerCase().replace(/\s+/g, '');
}

/**
 * Validates a custom exercise before saving. Pure: existing library names are
 * passed in, and nothing is written to the database.
 */
export function validateCustomExercise(
  input: CustomExerciseInput,
  existingNames: readonly string[] = [],
): CustomExerciseValidation {
  const name = input.name.trim();
  if (name.length < CUSTOM_EXERCISE_NAME_MIN || name.length > CUSTOM_EXERCISE_NAME_MAX) {
    return { ok: false, code: 'name' };
  }

  if (!(exerciseTypes as readonly string[]).includes(input.type)) {
    return { ok: false, code: 'type' };
  }

  const key = nameKey(name);
  if (existingNames.some((existing) => nameKey(existing) === key)) {
    return { ok: false, code: 'duplicate' };
  }

  const primaryMuscle = input.primaryMuscle?.trim() || null;
  // A muscle counts once per set: as the main muscle when it is chosen as both (#225).
  const secondaryMuscles = [...new Set(input.secondaryMuscles ?? [])].filter((m) => m !== primaryMuscle);
  const rawEquipment = input.equipment?.trim() || null;
  // Bodyweight (`none`) is stored as null in the exercises table so `isNull(equipment)` filters match.
  const equipment = rawEquipment === 'none' ? null : rawEquipment;

  return {
    ok: true,
    value: {
      name,
      type: input.type as ExerciseType,
      primaryMuscle,
      secondaryMuscles,
      equipment,
    },
  };
}
