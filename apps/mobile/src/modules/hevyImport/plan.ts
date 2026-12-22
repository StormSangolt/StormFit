/**
 * Turns a parsed Hevy file into what will be imported for one user: matches
 * exercises to the library by name and leaves out workouts the user already
 * has, so importing the same file again adds nothing. A workout is imported
 * whole or not at all: one with an exercise missing from the library waits.
 */
import { eq, isNull, or } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { OFFLINE_USER_ID } from '@/lib/offlineMode';
import { starterReplacements } from '@/modules/exercises';
import { findWorkoutIds, findWorkoutStartSeconds, hasRequiredValues } from '@/modules/workout';

import { importedWorkoutId } from '@/lib/importedIds';
import type { ExerciseLinks, HevyFile, HevySet, ImportPlan, PlannedWorkout, SkipNote } from './types';

const normalize = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

/** Library exercises and the user's own. */
const usableExercises = (db: AppDb, userId: string) =>
  db
    .select({ id: exercises.id, name: exercises.name, type: exercises.type, isCustom: exercises.isCustom })
    .from(exercises)
    .where(or(isNull(exercises.ownerId), eq(exercises.ownerId, userId)))
    .all();

/**
 * The exercises `userId` may link a name in `file` to, as id → exercise name.
 * Only types where every set with that name has the required values: a set
 * without them is deleted the next time the workout is edited.
 */
export function linkableExercises(db: AppDb, userId: string, file: HevyFile): (title: string) => Map<string, string> {
  const usable = usableExercises(db, userId);
  const setsByName = new Map<string, HevySet[]>();
  for (const e of file.workouts.flatMap((w) => w.exercises)) {
    const key = normalize(e.title);
    const sets = setsByName.get(key);
    if (sets) sets.push(...e.sets);
    else setsByName.set(key, [...e.sets]);
  }
  return (title) => {
    const sets = setsByName.get(normalize(title)) ?? [];
    return new Map(usable.filter((r) => sets.every((s) => hasRequiredValues(r.type, s))).map((r) => [r.id, r.name]));
  };
}

/** Exercise ids by normalized name. */
function exerciseIdsByName(db: AppDb, userId: string): Map<string, string> {
  const rows = usableExercises(db, userId);
  const byName = new Map<string, string>();
  const replacements = starterReplacements(db);
  // Library first, so a custom exercise with a library name does not take its place.
  for (const r of [...rows.filter((r) => !r.isCustom && !replacements.has(r.id)), ...rows.filter((r) => r.isCustom)]) {
    const key = normalize(r.name);
    if (!byName.has(key)) byName.set(key, r.id);
  }
  // A starter name Hevy spells differently still finds the exercise that replaced it (#142).
  for (const r of rows) {
    const key = normalize(r.name);
    const replacement = replacements.get(r.id);
    if (replacement && !byName.has(key)) byName.set(key, replacement.id);
  }
  return byName;
}

/**
 * The import of `file` for `userId`. Each workout's id follows from the user
 * and the start time as written in the file, so a workout counts as already
 * imported in any time zone. A workout also counts as imported when the user
 * has it under the id the offline user would give it: moving offline data to
 * the account keeps the ids (#174). The user's own workouts, e.g. logged in
 * the app and read back from its export, are recognised by their start time in
 * whole seconds, since the export leaves out milliseconds.
 *
 * `links` holds the user's own choices for names the library does not have:
 * the name as written in the file → exercise id. A name that matches the
 * library ignores them, and so does a choice that does not fit the sets.
 */
export function planHevyImport(db: AppDb, userId: string, file: HevyFile, links: ExerciseLinks = new Map()): ImportPlan {
  const byName = exerciseIdsByName(db, userId);
  const linkable = linkableExercises(db, userId, file);
  const linked = new Map<string, string>();
  for (const [title, id] of links) if (linkable(title).has(id)) linked.set(normalize(title), id);
  const idFor = (title: string) => byName.get(normalize(title)) ?? linked.get(normalize(title));
  const unmatched = new Map<string, string>(); // normalized name -> name as first written
  const offlineId = (w: { sourceStart: string }) => importedWorkoutId(OFFLINE_USER_ID, w.sourceStart);
  const existing = new Set(
    findWorkoutIds(
      db,
      userId,
      file.workouts.flatMap((w) => [importedWorkoutId(userId, w.sourceStart), offlineId(w)]),
    ),
  );
  const startTimes = findWorkoutStartSeconds(db, userId);
  const seen = new Set<string>();
  const workouts: PlannedWorkout[] = [];
  const skipped: SkipNote[] = [];
  let alreadyImported = 0;
  let setCount = 0;

  const ordered = [...file.workouts].sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  for (const w of ordered) {
    const id = importedWorkoutId(userId, w.sourceStart);
    if (seen.has(id)) {
      skipped.push({ kind: 'duplicateInFile', title: w.title, startedAt: w.startedAt });
      continue;
    }
    seen.add(id);
    if (existing.has(id) || existing.has(offlineId(w)) || startTimes.has(Math.floor(w.startedAt.getTime() / 1000))) {
      alreadyImported++;
      continue;
    }
    if (w.invalidSets > 0) {
      skipped.push({ kind: 'invalidSets', title: w.title, startedAt: w.startedAt, count: w.invalidSets });
    }
    if (w.exercises.length === 0) {
      skipped.push({ kind: 'emptyWorkout', title: w.title, startedAt: w.startedAt });
      continue;
    }

    for (const e of w.exercises) {
      const key = normalize(e.title);
      if (!byName.has(key) && !unmatched.has(key)) unmatched.set(key, e.title);
    }
    const missing = [...new Set(w.exercises.map((e) => e.title).filter((title) => !idFor(title)))];
    if (missing.length > 0) {
      skipped.push({ kind: 'deferred', title: w.title, startedAt: w.startedAt, missing });
      continue;
    }
    const items = w.exercises.map((e) => ({ exerciseId: idFor(e.title)!, notes: e.notes, sets: e.sets }));
    setCount += items.reduce((n, e) => n + e.sets.length, 0);
    if (w.titleShortened) skipped.push({ kind: 'titleShortened', title: w.title, startedAt: w.startedAt });
    workouts.push({ id, title: w.title, startedAt: w.startedAt, endedAt: w.endedAt, notes: w.description, exercises: items });
  }

  return { workouts, alreadyImported, setCount, skipped: [...file.skipped, ...skipped], unmatched: [...unmatched.values()] };
}
