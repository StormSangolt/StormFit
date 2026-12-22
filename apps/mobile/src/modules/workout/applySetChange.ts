import { hasRequiredValues } from './setFields';
import type { SetValues, WorkoutSet, WorkoutView } from './storage';

/** Applies a just-committed set edit to an in-memory WorkoutView so finish checks see flushed changes immediately. */
export function applySetChange(
  workout: WorkoutView,
  setId: string,
  values: Partial<SetValues>,
  completed?: boolean,
): WorkoutView {
  return {
    ...workout,
    exercises: workout.exercises.map((ex) => ({
      ...ex,
      sets: ex.sets.map((s) => {
        if (s.id !== setId) return s;
        const next: WorkoutSet = {
          ...s,
          ...values,
          completedAt: completed === undefined ? s.completedAt : completed ? (s.completedAt ?? new Date()) : null,
        };
        if (completed === undefined && next.completedAt !== null && !hasRequiredValues(ex.type, next)) {
          next.completedAt = null;
        }
        return next;
      }),
    })),
  };
}
