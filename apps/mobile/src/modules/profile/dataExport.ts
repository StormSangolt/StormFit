/** «Eksporter til JSON» (#27): everything the user has logged and made, read from local SQLite. */
import { and, asc, eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { listRoutines } from '@/modules/routines';
import { getWorkoutViews, listFinishedWorkoutIds } from '@/modules/workout';

import { listBodyWeights } from './bodyWeightStorage';

/**
 * The user's finished workouts (with sets and notes), routines, own exercises
 * and body weights as JSON text. Weights are in kg, whatever unit the app
 * shows. `null` when there is nothing to export.
 */
export function buildDataExport(db: AppDb, userId: string, exportedAt: Date): string | null {
  const workouts = getWorkoutViews(db, listFinishedWorkoutIds(db, userId, null)).map((w) => ({
    id: w.id,
    title: w.title,
    startedAt: w.startedAt,
    endedAt: w.endedAt,
    notes: w.notes,
    visibility: w.visibility,
    routineId: w.routineId,
    exercises: w.exercises.map((e) => ({
      exerciseId: e.exerciseId,
      name: e.name,
      notes: e.notes,
      sets: e.sets.map(({ id: _id, position: _position, ...set }) => set),
    })),
  }));
  const routines = listRoutines(db, userId).map((r) => ({
    id: r.id,
    name: r.name,
    exercises: r.exercises.map((e) => ({ exerciseId: e.exerciseId, name: e.name, targetSets: e.targetSets })),
  }));
  const customExercises = db
    .select({
      id: exercises.id,
      name: exercises.name,
      type: exercises.type,
      equipment: exercises.equipment,
      primaryMuscles: exercises.primaryMuscles,
      secondaryMuscles: exercises.secondaryMuscles,
    })
    .from(exercises)
    .where(and(eq(exercises.isCustom, true), eq(exercises.ownerId, userId)))
    .orderBy(asc(exercises.name))
    .all();
  const bodyWeights = listBodyWeights(db, userId).map(({ date, weightKg }) => ({ date, weightKg }));

  if (workouts.length + routines.length + customExercises.length + bodyWeights.length === 0) return null;
  return JSON.stringify({ exportedAt, workouts, routines, customExercises, bodyWeights }, null, 2);
}
