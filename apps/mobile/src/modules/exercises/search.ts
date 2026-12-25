import { and, type AnyColumn, asc, eq, isNull, like, notInArray, or, sql, type SQL } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises, type ExerciseRow } from '@/db/schema';

import { starterReplacements } from './starterReplacements';
import { expandSearchTerm, matchMuscleQuery, searchMatchRank } from './synonyms';
import { correctTypo, MIN_TYPO_LENGTH } from './typos';

/** Muscle groups as Hevy names them. Translated under `exercises:muscle.<key>`. */
export const muscleGroups = [
  'chest',
  'shoulders',
  'triceps',
  'biceps',
  'forearms',
  'lats',
  'upper_back',
  'traps',
  'lower_back',
  'abdominals',
  'quadriceps',
  'hamstrings',
  'glutes',
  'calves',
  'abductors',
  'adductors',
  'neck',
  'full_body',
  'cardio',
  'other',
] as const;
export type MuscleGroup = (typeof muscleGroups)[number];

/** Equipment as Hevy names it, plus `cable` (Hevy files those under `machine`, see library.ts); `none` means bodyweight (stored as null). Translated under `exercises:equipment.<key>`. */
export const equipmentTypes = [
  'barbell',
  'dumbbell',
  'cable',
  'machine',
  'kettlebell',
  'plate',
  'resistance_band',
  'suspension',
  'none',
  'other',
] as const;
export type Equipment = (typeof equipmentTypes)[number];

export interface ExerciseFilter {
  /** Free text; every word must match the exercise name or, for a muscle name, a primary muscle group (case-insensitive). */
  query?: string;
  /** Matches when the muscle is a primary muscle. */
  muscle?: MuscleGroup | null;
  equipment?: Equipment | null;
  /** Leaves out other accounts' own exercises stored on this phone. */
  userId?: string;
  limit?: number;
}

export type ExerciseListItem = Pick<
  ExerciseRow,
  'id' | 'hevyTemplateId' | 'name' | 'type' | 'primaryMuscles' | 'secondaryMuscles' | 'equipment'
>;

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * The name has a word that starts with the muscle word (#240). Short words must be a whole word, so «ben» does not
 * find «Bench Press». The word is a muscle name, so it has no LIKE wildcards.
 */
const nameHasWord = (word: string) => {
  const spaced = sql`' ' || replace(replace(replace(replace(${exercises.name}, '(', ' '), ')', ' '), '-', ' '), '/', ' ') || ' '`;
  return sql`${spaced} like ${`% ${word.toLowerCase()}${word.length <= 3 ? ' ' : ''}%`}`;
};

const nameContains = (term: string) => sql`${like(exercises.name, `%${escapeLike(term)}%`)} escape '\\'`;

const hasMuscle = (column: AnyColumn, muscle: string) =>
  sql`exists (select 1 from json_each(${column}) where json_each.value = ${muscle})`;

export function searchExercises(db: AppDb, filter: ExerciseFilter = {}): ExerciseListItem[] {
  const conditions: SQL[] = [];
  // A starter exercise the Hevy list has replaced would show up twice (#142).
  const replaced = [...starterReplacements(db).keys()];
  if (replaced.length > 0) conditions.push(notInArray(exercises.id, replaced));
  if (filter.userId) conditions.push(or(isNull(exercises.ownerId), eq(exercises.ownerId, filter.userId))!);
  const expandedGroups: string[][] = [];
  const ownNames = and(...conditions);
  let names: string[] | null = null;
  /** The names that can be found at all, read only when a word may be misspelled. */
  const libraryNames = () =>
    (names ??= db.select({ name: exercises.name }).from(exercises).where(ownNames).all().map((row) => row.name.toLowerCase()));

  for (const word of (filter.query ?? '').trim().split(/\s+/).filter(Boolean)) {
    const matchedMuscles = matchMuscleQuery(word);
    if (matchedMuscles.length > 0) {
      conditions.push(or(nameHasWord(word), ...matchedMuscles.map((m) => hasMuscle(exercises.primaryMuscles, m)))!);
      continue;
    }

    const terms = expandSearchTerm(word);
    // Only a word that finds nothing is taken as misspelled (#298), so near matches never crowd out exact ones.
    if (word.length >= MIN_TYPO_LENGTH && !libraryNames().some((name) => terms.some((term) => name.includes(term)))) {
      const near = correctTypo(word, libraryNames());
      if (near.terms.length + near.muscles.length > 0) {
        if (near.terms.length > 0) expandedGroups.push(near.terms);
        conditions.push(or(...near.terms.map(nameContains), ...near.muscles.map((m) => hasMuscle(exercises.primaryMuscles, m)))!);
        continue;
      }
    }
    expandedGroups.push(terms);
    conditions.push(or(...terms.map(nameContains))!);
  }
  if (filter.muscle) {
    conditions.push(hasMuscle(exercises.primaryMuscles, filter.muscle));
  }
  if (filter.equipment === 'none') {
    conditions.push(isNull(exercises.equipment));
  } else if (filter.equipment) {
    conditions.push(sql`${exercises.equipment} = ${filter.equipment}`);
  }

  const limit = filter.limit ?? 500;
  const baseQuery = db
    .select({
      id: exercises.id,
      hevyTemplateId: exercises.hevyTemplateId,
      name: exercises.name,
      type: exercises.type,
      primaryMuscles: exercises.primaryMuscles,
      secondaryMuscles: exercises.secondaryMuscles,
      equipment: exercises.equipment,
    })
    .from(exercises)
    .where(and(...conditions))
    .orderBy(asc(exercises.name));

  if (expandedGroups.length === 0) return baseQuery.limit(limit).all();

  // Sort by relevance before applying limit so top matches are never dropped by alphabetical SQL slicing.
  return baseQuery
    .all()
    .sort((a, b) => {
      const rankDiff = searchMatchRank(a.name, expandedGroups) - searchMatchRank(b.name, expandedGroups);
      if (rankDiff !== 0) return rankDiff;
      return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
    })
    .slice(0, limit);
}
