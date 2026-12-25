/** Workout shortcuts for tests: an empty workout in progress, and a workout in its stored shape. */
import type { AppDb } from '@/db';
import { getActiveWorkoutId, getWorkoutView, type RepositoryDeps, saveWorkout, type Workout } from '@/modules/workout';

/** Starts an empty workout now, or returns the one already in progress. */
export function startEmptyWorkout(deps: RepositoryDeps, userId: string): string {
  const existing = getActiveWorkoutId(deps.db, userId);
  if (existing) return existing;
  const id = deps.newId();
  saveWorkout(deps, {
    id,
    userId,
    routineId: null,
    startedAt: deps.now(),
    endedAt: null,
    notes: null,
    visibility: 'followers',
    exercises: [],
  });
  return id;
}

/** Reads a workout in its stored shape (without display fields). */
export function getWorkout(db: AppDb, id: string): Workout | null {
  const view = getWorkoutView(db, id);
  if (!view) return null;
  const { bodyWeightKg: _bodyWeight, ...stored } = view;
  return {
    ...stored,
    exercises: view.exercises.map(({ name: _name, type: _type, defaultRestSec: _rest, artwork: _artwork, ...e }) => e),
  };
}
