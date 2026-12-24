/** «Eksporter til JSON» (#27): everything the user has logged and made, read from local SQLite. */
import { and, asc, desc, eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { bodyMeasurements, exerciseRest, exercises } from '@/db/schema';
import type { AppPreferences } from '@/lib/preferences';
import { listRoutines } from '@/modules/routines';
import { getWorkoutViews, listFinishedWorkoutIds } from '@/modules/workout';

import { listBodyWeights } from './bodyWeightStorage';

/** What the app knows about the account itself; `email` and `createdAt` are null in offline mode, which has no account. */
export interface ExportProfile {
  email: string | null;
  createdAt: string | null;
  language: string;
  settings: AppPreferences;
}

/** Fat percent and circumferences per date (e.g. from a Hevy import), without the fields that were not measured. */
function listOtherMeasurements(db: AppDb, userId: string) {
  return db
    .select()
    .from(bodyMeasurements)
    .where(eq(bodyMeasurements.userId, userId))
    .orderBy(desc(bodyMeasurements.measuredAt), asc(bodyMeasurements.id))
    .all()
    .flatMap(({ id: _id, userId: _userId, updatedAt: _updatedAt, weightKg: _weightKg, measuredAt, ...values }) => {
      const measured = Object.entries(values).filter(([, value]) => value !== null);
      return measured.length === 0 ? [] : [{ date: measuredAt, ...Object.fromEntries(measured) }];
    });
}

/**
 * The user's profile, finished workouts (with sets and notes), routines, own exercises,
 * rest times, body weights and other body measurements as JSON text. Weights are in kg,
 * whatever unit the app shows. `null` when there is no account and nothing logged.
 */
export function buildDataExport(db: AppDb, userId: string, exportedAt: Date, profile: ExportProfile): string | null {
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
  const otherMeasurements = listOtherMeasurements(db, userId);
  const restTimes = db
    .select({ exerciseId: exerciseRest.exerciseId, name: exercises.name, restSec: exerciseRest.restSec })
    .from(exerciseRest)
    .innerJoin(exercises, eq(exercises.id, exerciseRest.exerciseId))
    .where(eq(exerciseRest.userId, userId))
    .orderBy(asc(exercises.name), asc(exercises.id))
    .all();

  const lists = { workouts, routines, customExercises, restTimes, bodyWeights, bodyMeasurements: otherMeasurements };
  if (profile.email === null && Object.values(lists).every((list) => list.length === 0)) return null;
  return JSON.stringify({ exportedAt, profile: { id: userId, ...profile }, ...lists }, null, 2);
}
