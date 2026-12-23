import { fail, ok, type Result } from '@/lib/result';

import { ROUTINE_ERRORS } from './errors';

/** Fewest and most sets one exercise can have in a routine. */
export const MIN_SETS = 1;
export const MAX_SETS = 20;
/** Sets a newly added exercise gets. */
export const DEFAULT_SETS = 3;

export interface RoutineDraftExercise {
  /** Set for exercises already saved in the routine, so their rows are kept. */
  id?: string;
  exerciseId: string;
  targetSets: number;
}

/** What the editor holds before «Lagre»: the whole routine. */
export interface RoutineDraft {
  /** Missing for a new routine. */
  id?: string;
  name: string;
  /** Set when a ready-made day is copied (#75). Only read for a new routine; a saved one keeps its own. */
  templateDayId?: string | null;
  exercises: RoutineDraftExercise[];
}

/** True when one of the names is the same as `name`, trimmed and ignoring case (#74). */
export function isRoutineNameTaken(routineNames: readonly string[], name: string): boolean {
  const key = normalizeRoutineName(name);
  return routineNames.some((other) => normalizeRoutineName(other) === key);
}

function normalizeRoutineName(name: string): string {
  return name.trim().toLocaleLowerCase();
}

/** Checks a draft before saving: a name, at least one exercise, and sets within range. */
export function validateRoutineDraft(draft: RoutineDraft): Result {
  if (draft.name.trim() === '') return fail(ROUTINE_ERRORS.nameMissing);
  if (draft.exercises.length === 0) return fail(ROUTINE_ERRORS.noExercises);
  const badSets = draft.exercises.some(
    (e) => !Number.isInteger(e.targetSets) || e.targetSets < MIN_SETS || e.targetSets > MAX_SETS,
  );
  if (badSets) return fail(ROUTINE_ERRORS.invalidSets);
  return ok();
}

/** One tap on − or + next to the sets: stays between MIN_SETS and MAX_SETS. */
export function stepSets(current: number, delta: number): number {
  return Math.min(MAX_SETS, Math.max(MIN_SETS, current + delta));
}

/** Appends picked exercises in the order they were picked, each with the default number of sets. */
export function addToDraft(draft: RoutineDraft, exerciseIds: readonly string[]): RoutineDraft {
  return {
    ...draft,
    exercises: [...draft.exercises, ...exerciseIds.map((exerciseId) => ({ exerciseId, targetSets: DEFAULT_SETS }))],
  };
}

/** The parts of a workout needed to make a routine draft (#95, #110). */
export interface RoutineDraftWorkout {
  title?: string | null;
  exercises: readonly {
    exerciseId: string;
    sets: readonly { completedAt: Date | null }[];
  }[];
}

/**
 * The exercises a workout leaves for a routine: those with at least one
 * completed set, in the workout's order, each with as many sets as it has
 * completed sets. Unticked sets are discarded on finish and do not count.
 */
export function routineExercisesFromWorkout(workout: RoutineDraftWorkout): RoutineDraftExercise[] {
  return workout.exercises.flatMap((exercise) => {
    const doneSets = exercise.sets.filter((s) => s.completedAt !== null).length;
    if (doneSets === 0) return [];
    return [
      {
        exerciseId: exercise.exerciseId,
        targetSets: Math.min(MAX_SETS, Math.max(MIN_SETS, doneSets)),
      },
    ];
  });
}

/**
 * Turns a workout into a new routine draft (#95, shared with #110): its
 * exercises in the same order, each with as many sets as it has completed
 * sets. The name is the workout's title when set, otherwise `fallbackName`.
 * Not saved; the draft can be edited before saving.
 */
export function routineDraftFromWorkout(workout: RoutineDraftWorkout, fallbackName = ''): RoutineDraft {
  return {
    name: workout.title?.trim() || fallbackName,
    exercises: routineExercisesFromWorkout(workout),
  };
}

/**
 * True when finishing the workout would change its routine's exercises, their
 * order or number of sets (#110). A workout without completed sets changes nothing.
 */
export function workoutChangesRoutine(
  routine: { exercises: readonly Pick<RoutineDraftExercise, 'exerciseId' | 'targetSets'>[] },
  workout: RoutineDraftWorkout,
): boolean {
  const next = routineExercisesFromWorkout(workout);
  if (next.length === 0) return false;
  return (
    next.length !== routine.exercises.length ||
    next.some((e, i) => {
      const current = routine.exercises[i]!;
      return e.exerciseId !== current.exerciseId || e.targetSets !== current.targetSets;
    })
  );
}
