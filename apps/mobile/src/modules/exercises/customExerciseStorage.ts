/** Saving the user's own exercise (#26): written to SQLite and the outbox together. */
import { eq, isNull, or } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { writeAndQueue } from '@/modules/sync';

import { validateCustomExercise, type CustomExerciseErrorCode, type CustomExerciseInput } from './customExercise';

export interface CreateExerciseDeps {
  db: AppDb;
  now: () => Date;
  newId: () => string;
}

/** Validates against the library and the user's own names, then saves. Returns the new exercise id. */
export function createCustomExercise(
  deps: CreateExerciseDeps,
  userId: string,
  input: CustomExerciseInput,
): { ok: true; value: string } | { ok: false; code: CustomExerciseErrorCode } {
  return deps.db.transaction((tx) => {
    const names = tx
      .select({ name: exercises.name })
      .from(exercises)
      .where(or(isNull(exercises.ownerId), eq(exercises.ownerId, userId)))
      .all()
      .map((r) => r.name);
    const valid = validateCustomExercise(input, names);
    if (!valid.ok) return valid;
    const { name, type, primaryMuscle, secondaryMuscles, equipment } = valid.value;
    const id = deps.newId();
    writeAndQueue(tx, deps, 'workouts.exercises', {
      id,
      ownerId: userId,
      isCustom: true,
      hevyTemplateId: null,
      name,
      type,
      primaryMuscles: primaryMuscle ? [primaryMuscle] : [],
      secondaryMuscles,
      equipment,
      imageUrls: [],
      defaultRestSec: 90,
      updatedAt: deps.now(),
    });
    return { ok: true as const, value: id };
  });
}
