/** Reading workouts: the active one, a whole workout, history and last time's sets. */
import { and, asc, count, desc, eq, getTableColumns, inArray, isNotNull, isNull } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises, sets, workoutExercises, workouts } from '@/db/schema';
import { bodyWeightSql } from '@/lib/setRules';
import { exerciseArtworkColumns, withExerciseArtwork } from '@/modules/exercises';

import type { ExerciseInfo } from './editDraft';
import type { SetValues, Workout, WorkoutView } from './types';

/** The user's unfinished workout, if any (the newest one if there are several). */
export function getActiveWorkoutId(db: AppDb, userId: string): string | null {
  const row = db
    .select({ id: workouts.id })
    .from(workouts)
    .where(and(eq(workouts.userId, userId), isNull(workouts.endedAt)))
    .orderBy(desc(workouts.startedAt))
    .get();
  return row?.id ?? null;
}

/** When the user's active workout started, or null if there is none (drives the resume bubble). */
export function getActiveWorkoutStart(db: AppDb, userId: string): Date | null {
  const row = db
    .select({ startedAt: workouts.startedAt })
    .from(workouts)
    .where(and(eq(workouts.userId, userId), isNull(workouts.endedAt)))
    .orderBy(desc(workouts.startedAt))
    .get();
  return row?.startedAt ?? null;
}

/** Reads a workout with its exercises (incl. name and type) and sets, ordered by position. */
export function getWorkoutView(db: AppDb, id: string): WorkoutView | null {
  return getWorkoutViews(db, [id])[0] ?? null;
}

/** Max bound parameters per SQLite `IN (...)` clause (SQLite's default ceiling is 999). */
const SQLITE_IN_CHUNK_SIZE = 400;

function queryInChunks<T>(ids: readonly string[], run: (chunk: string[]) => T[]): T[] {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += SQLITE_IN_CHUNK_SIZE) {
    out.push(...run(ids.slice(i, i + SQLITE_IN_CHUNK_SIZE)));
  }
  return out;
}

/**
 * Reads several workouts in batched queries (workouts, exercises, sets),
 * safely chunked under SQLite's bind-parameter limit, in the order of `ids`.
 * Missing ids are left out.
 */
export function getWorkoutViews(db: AppDb, ids: readonly string[]): WorkoutView[] {
  if (ids.length === 0) return [];
  const workoutRows = queryInChunks(ids, (chunk) =>
    db
      .select({ ...getTableColumns(workouts), bodyWeightKg: bodyWeightSql })
      .from(workouts)
      .where(inArray(workouts.id, chunk))
      .all(),
  );
  if (workoutRows.length === 0) return [];

  const workoutIds = workoutRows.map((w) => w.id);
  const exerciseRows = queryInChunks(workoutIds, (chunk) =>
    db
      .select({
        id: workoutExercises.id,
        workoutId: workoutExercises.workoutId,
        exerciseId: workoutExercises.exerciseId,
        position: workoutExercises.position,
        notes: workoutExercises.notes,
        name: exercises.name,
        type: exercises.type,
        defaultRestSec: exercises.defaultRestSec,
        ...exerciseArtworkColumns,
      })
      .from(workoutExercises)
      .innerJoin(exercises, eq(exercises.id, workoutExercises.exerciseId))
      .where(inArray(workoutExercises.workoutId, chunk))
      .orderBy(asc(workoutExercises.position))
      .all(),
  );
  const exerciseIds = exerciseRows.map((e) => e.id);
  const setRows = exerciseIds.length
    ? queryInChunks(exerciseIds, (chunk) =>
        db
          .select()
          .from(sets)
          .where(inArray(sets.workoutExerciseId, chunk))
          .orderBy(asc(sets.position))
          .all(),
      )
    : [];

  const setsByExercise = groupBy(setRows, (s) => s.workoutExerciseId);
  const exercisesByWorkout = groupBy(exerciseRows, (e) => e.workoutId);
  const byId = new Map(workoutRows.map((w) => [w.id, w]));
  return ids.flatMap((id): WorkoutView[] => {
    const workout = byId.get(id);
    if (!workout) return [];
    return [
      {
        id: workout.id,
        userId: workout.userId,
        routineId: workout.routineId,
        title: workout.title,
        startedAt: workout.startedAt,
        endedAt: workout.endedAt,
        notes: workout.notes,
        visibility: workout.visibility,
        bodyWeightKg: workout.bodyWeightKg,
        exercises: (exercisesByWorkout.get(id) ?? []).map(({ workoutId: _w, ...row }) => ({
          ...withExerciseArtwork(row),
          sets: (setsByExercise.get(row.id) ?? []).map((s) => ({
            id: s.id,
            position: s.position,
            setKind: s.setKind,
            weightKg: s.weightKg,
            reps: s.reps,
            durationS: s.durationS,
            distanceM: s.distanceM,
            completedAt: s.completedAt,
          })),
        })),
      },
    ];
  });
}

/** Groups rows by a key, keeping their order. */
function groupBy<T>(rows: readonly T[], key: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    const group = groups.get(k);
    if (group) group.push(row);
    else groups.set(k, [row]);
  }
  return groups;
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

/**
 * For each exercise, the sets from the last time the user did it: the newest
 * finished workout that has it (first occurrence if it was in there twice).
 * Exercises never done before are left out.
 */
export function getPreviousSets(db: Pick<AppDb, 'select'>, userId: string, exerciseIds: readonly string[]): Map<string, SetValues[]> {
  const result = new Map<string, SetValues[]>();
  if (exerciseIds.length === 0) return result;

  const candidates = db
    .select({ id: workoutExercises.id, exerciseId: workoutExercises.exerciseId })
    .from(workoutExercises)
    .innerJoin(workouts, eq(workouts.id, workoutExercises.workoutId))
    .innerJoin(sets, eq(sets.workoutExerciseId, workoutExercises.id))
    .where(
      and(
        eq(workouts.userId, userId),
        isNotNull(workouts.endedAt),
        isNotNull(sets.completedAt),
        inArray(workoutExercises.exerciseId, [...exerciseIds]),
      ),
    )
    .orderBy(desc(workouts.startedAt), asc(workoutExercises.position))
    .all();
  const latest = new Map<string, string>(); // exerciseId -> workoutExerciseId
  for (const c of candidates) if (!latest.has(c.exerciseId)) latest.set(c.exerciseId, c.id);
  if (latest.size === 0) return result;

  const setRows = db
    .select()
    .from(sets)
    .where(and(inArray(sets.workoutExerciseId, [...latest.values()]), isNotNull(sets.completedAt)))
    .orderBy(asc(sets.position))
    .all();
  for (const [exerciseId, workoutExerciseId] of latest) {
    result.set(
      exerciseId,
      setRows
        .filter((r) => r.workoutExerciseId === workoutExerciseId)
        .map((r) => ({ weightKg: r.weightKg, reps: r.reps, durationS: r.durationS, distanceM: r.distanceM })),
    );
  }
  return result;
}

/** The user's finished workouts, newest first. Pass `limit = null` to load all finished workout ids. */
export function listFinishedWorkoutIds(db: AppDb, userId: string, limit: number | null = 50): string[] {
  const base = db
    .select({ id: workouts.id })
    .from(workouts)
    .where(and(eq(workouts.userId, userId), isNotNull(workouts.endedAt)))
    .orderBy(desc(workouts.startedAt));
  const rows = limit === null ? base.all() : base.limit(limit).all();
  return rows.map((r) => r.id);
}

/** How many workouts the user has finished. An active (unfinished) workout is not counted. */
export function countFinishedWorkouts(db: AppDb, userId: string): number {
  const row = db
    .select({ n: count() })
    .from(workouts)
    .where(and(eq(workouts.userId, userId), isNotNull(workouts.endedAt)))
    .get();
  return row?.n ?? 0;
}

/** Which of `ids` are workouts of the user, e.g. to see what an import already added. */
export function findWorkoutIds(db: AppDb, userId: string, ids: readonly string[]): string[] {
  const found: string[] = [];
  // SQLite allows at most 999 bound variables per statement.
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    found.push(
      ...db
        .select({ id: workouts.id })
        .from(workouts)
        .where(and(eq(workouts.userId, userId), inArray(workouts.id, chunk)))
        .all()
        .map((r) => r.id),
    );
  }
  return found;
}

/** When each of the user's workouts started, in whole seconds since the epoch. */
export function findWorkoutStartSeconds(db: AppDb, userId: string): Set<number> {
  const rows = db.select({ startedAt: workouts.startedAt }).from(workouts).where(eq(workouts.userId, userId)).all();
  return new Set(rows.map((r) => Math.floor(r.startedAt.getTime() / 1000)));
}

/**
 * The note each exercise had the last time the user did it (#33): from the newest
 * finished workout with that exercise, so a note follows the exercise to the next
 * workout. A note cleared last time stays cleared (no older note comes back).
 */
export function getLatestExerciseNotes(
  db: Pick<AppDb, 'select'>,
  userId: string,
  exerciseIds: readonly string[],
): Map<string, string> {
  const result = new Map<string, string>();
  if (exerciseIds.length === 0) return result;
  const rows = db
    .select({ exerciseId: workoutExercises.exerciseId, notes: workoutExercises.notes })
    .from(workoutExercises)
    .innerJoin(workouts, eq(workouts.id, workoutExercises.workoutId))
    .where(and(eq(workouts.userId, userId), isNotNull(workouts.endedAt), inArray(workoutExercises.exerciseId, [...exerciseIds])))
    .orderBy(desc(workouts.startedAt), asc(workoutExercises.position))
    .all();
  const seen = new Set<string>();
  for (const r of rows) {
    if (seen.has(r.exerciseId)) continue;
    seen.add(r.exerciseId);
    if (r.notes) result.set(r.exerciseId, r.notes);
  }
  return result;
}

/** Name and type of exercises, in the given order, for showing picked exercises before they are saved. */
export function getExerciseInfos(db: Pick<AppDb, 'select'>, ids: readonly string[]): ExerciseInfo[] {
  if (ids.length === 0) return [];
  const rows = db
    .select({
      exerciseId: exercises.id,
      name: exercises.name,
      type: exercises.type,
      ...exerciseArtworkColumns,
    })
    .from(exercises)
    .where(inArray(exercises.id, [...ids]))
    .all();
  const byId = new Map(rows.map((row) => [row.exerciseId, withExerciseArtwork(row)]));
  return ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
}
