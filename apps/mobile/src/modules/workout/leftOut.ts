/** Pure: exercises and sets left out when finishing, and the workout as it will be saved without them. */
import type { WorkoutView } from './storage';

/**
 * What the user left out in the incomplete-sets sheet. The workout itself is
 * not changed until «Fullfør»: going back to the workout brings it all back.
 */
export interface LeftOut {
  sets: ReadonlySet<string>;
  exercises: ReadonlySet<string>;
}

export const NOTHING_LEFT_OUT: LeftOut = { sets: new Set(), exercises: new Set() };

export function leaveOutSet(leftOut: LeftOut, setId: string): LeftOut {
  return { ...leftOut, sets: new Set([...leftOut.sets, setId]) };
}

export function leaveOutExercise(leftOut: LeftOut, workoutExerciseId: string): LeftOut {
  return { ...leftOut, exercises: new Set([...leftOut.exercises, workoutExerciseId]) };
}

/** The workout as it will be saved: without left-out exercises and sets, and without exercises that have no sets left. */
export function withoutLeftOut(workout: WorkoutView, leftOut: LeftOut): WorkoutView {
  if (leftOut.sets.size === 0 && leftOut.exercises.size === 0) return workout;
  return {
    ...workout,
    exercises: workout.exercises.flatMap((e) => {
      if (leftOut.exercises.has(e.id)) return [];
      const sets = e.sets.filter((s) => !leftOut.sets.has(s.id));
      // Its last sets left out: the exercise goes too, as finishing drops empty exercises.
      return sets.length === 0 && e.sets.length > 0 ? [] : [{ ...e, sets }];
    }),
  };
}
