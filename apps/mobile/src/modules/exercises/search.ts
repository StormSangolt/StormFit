import { and, type AnyColumn, asc, isNull, like, notInArray, or, sql, type SQL } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises, type ExerciseRow } from '@/db/schema';

import { starterReplacements } from './starterReplacements';
import { expandSearchTerm, matchMuscleQuery, searchMatchRank } from './synonyms';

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

/** Equipment as Hevy names it; `none` means bodyweight (stored as null). Translated under `exercises:equipment.<key>`. */
export const equipmentTypes = [
  'barbell',
  'dumbbell',
  'machine',
  'kettlebell',
  'plate',
  'resistance_band',
  'suspension',
  'none',
  'other',
] as const;
/**
 * Equipment only a custom exercise can have: it has a label and an icon, but no filter chip,
 * because no library exercise carries it (the picker would show a filter with 0 results).
 */
export const customEquipmentTypes = ['cable'] as const;
export type Equipment = (typeof equipmentTypes)[number] | (typeof customEquipmentTypes)[number];

export interface ExerciseFilter {
  /** Free text; every word must match the exercise name or a primary muscle group (case-insensitive). */
  query?: string;
  /** Matches when the muscle is a primary muscle. */
  muscle?: MuscleGroup | null;
  equipment?: Equipment | null;
  limit?: number;
}

export type ExerciseListItem = Pick<
  ExerciseRow,
  'id' | 'hevyTemplateId' | 'name' | 'type' | 'primaryMuscles' | 'secondaryMuscles' | 'equipment'
>;

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

const hasMuscle = (column: AnyColumn, muscle: string) =>
  sql`exists (select 1 from json_each(${column}) where json_each.value = ${muscle})`;

export function searchExercises(db: AppDb, filter: ExerciseFilter = {}): ExerciseListItem[] {
  const conditions: SQL[] = [];
  // A starter exercise the Hevy list has replaced would show up twice (#142).
  const replaced = [...starterReplacements(db).keys()];
  if (replaced.length > 0) conditions.push(notInArray(exercises.id, replaced));
  const expandedGroups: string[][] = [];

  for (const word of (filter.query ?? '').trim().split(/\s+/).filter(Boolean)) {
    const matchedMuscles = matchMuscleQuery(word);
    if (matchedMuscles.length > 0) {
      if (matchedMuscles.length === 1) {
        conditions.push(hasMuscle(exercises.primaryMuscles, matchedMuscles[0]!));
      } else {
        conditions.push(or(...matchedMuscles.map((m) => hasMuscle(exercises.primaryMuscles, m)))!);
      }
      continue;
    }

    const terms = expandSearchTerm(word);
    expandedGroups.push(terms);
    if (terms.length === 1) {
      conditions.push(sql`${like(exercises.name, `%${escapeLike(terms[0]!)}%`)} escape '\\'`);
    } else {
      conditions.push(or(...terms.map((t) => sql`${like(exercises.name, `%${escapeLike(t)}%`)} escape '\\'`))!);
    }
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
