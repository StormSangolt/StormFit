/** Pure sorting and filtering of exercise rows for the Øvelser list, and the best value each row shows. */
import type { ExerciseType } from '@/db/schema';
import { isAssisted } from '@/lib/setRules';
import { normalizeSearchToken } from '@/modules/exercises';

import type { ExerciseListEntry } from './exerciseRecords';

export interface ExerciseRow {
  exerciseId: string;
  name: string;
  /** Every primary muscle; the muscle filter matches any of them. */
  primaryMuscles: readonly string[];
  lastTrainedAt: Date | null;
  sessionCount: number;
  bestE1rmKg: number | null;
}

export type ExerciseRowSortKey = 'recent' | 'sessions' | 'e1rm' | 'name';

export interface ExerciseRowFilter {
  query?: string;
  muscle?: string | null;
}

const NAME_COLLATOR = new Intl.Collator('nb', { sensitivity: 'base' });

/** Case- and accent-insensitive normalization for exercise name matching. */
function normalizeText(value: string): string {
  // normalizeSearchToken maps æ/ø/å to ae/o/a; NFD then splits accents off e.g. é into combining marks.
  return normalizeSearchToken(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function finiteOrNull(value: number | null | undefined): number | null {
  return value !== null && value !== undefined && Number.isFinite(value) ? value : null;
}

function byName(a: ExerciseRow, b: ExerciseRow): number {
  return NAME_COLLATOR.compare(a.name, b.name);
}

/** Sorts exercise rows for the Øvelser list; ties fall back to Norwegian name order. */
export function sortExerciseRows(
  rows: readonly ExerciseRow[],
  sortKey: ExerciseRowSortKey,
): ExerciseRow[] {
  const sorted = [...rows];
  sorted.sort((a, b) => {
    let diff = 0;
    if (sortKey === 'recent') {
      const at = finiteOrNull(a.lastTrainedAt?.getTime());
      const bt = finiteOrNull(b.lastTrainedAt?.getTime());
      if (at === null && bt === null) diff = 0;
      else if (at === null) diff = 1;
      else if (bt === null) diff = -1;
      else diff = bt - at;
    } else if (sortKey === 'sessions') {
      const ac = finiteOrNull(a.sessionCount);
      const bc = finiteOrNull(b.sessionCount);
      if (ac === null && bc === null) diff = 0;
      else if (ac === null) diff = 1;
      else if (bc === null) diff = -1;
      else diff = bc - ac;
    } else if (sortKey === 'e1rm') {
      const ae = finiteOrNull(a.bestE1rmKg);
      const be = finiteOrNull(b.bestE1rmKg);
      if (ae === null && be === null) diff = 0;
      else if (ae === null) diff = 1;
      else if (be === null) diff = -1;
      else diff = be - ae;
    }
    return diff !== 0 ? diff : byName(a, b);
  });
  return sorted;
}

/** Filters exercise rows by name query and/or any primary muscle; both filters combine with AND. */
export function filterExerciseRows(
  rows: readonly ExerciseRow[],
  filter: ExerciseRowFilter,
): ExerciseRow[] {
  const query = filter.query ? normalizeText(filter.query) : '';
  const muscle = filter.muscle ? filter.muscle : null;

  return rows.filter((row) => {
    if (query && !normalizeText(row.name).includes(query)) return false;
    if (muscle && !row.primaryMuscles.includes(muscle)) return false;
    return true;
  });
}

/** The best value an Øvelser row shows, picked by what the exercise logs (#126). */
export type ExerciseHeadline =
  | { kind: 'weight'; kg: number; reps: number }
  | { kind: 'load'; kg: number }
  | { kind: 'assist'; kg: number; reps: number }
  | { kind: 'unassisted'; reps: number }
  | { kind: 'reps'; reps: number }
  | { kind: 'duration'; seconds: number }
  | { kind: 'distance'; meters: number }
  | { kind: 'none' };

const TIMED_TYPES: readonly ExerciseType[] = ['duration', 'distance_duration', 'floors_duration', 'steps_duration'];

/**
 * Heaviest lift when there is one, else the heaviest weight without reps (carries, sleds); for
 * assisted exercises the least help (less is better, 0 = no help) with its reps; for distance
 * exercises the longest distance, for timed ones the longest set; otherwise the most reps, then time.
 */
export function exerciseHeadline(
  entry: Pick<
    ExerciseListEntry,
    | 'type'
    | 'heaviestKg'
    | 'heaviestReps'
    | 'heaviestLoadKg'
    | 'mostReps'
    | 'longestDurationS'
    | 'longestDistanceM'
    | 'leastAssistKg'
    | 'leastAssistReps'
  >,
): ExerciseHeadline {
  if (isAssisted(entry.type) && entry.leastAssistKg !== null && entry.leastAssistReps !== null) {
    return entry.leastAssistKg > 0
      ? { kind: 'assist', kg: entry.leastAssistKg, reps: entry.leastAssistReps }
      : { kind: 'unassisted', reps: entry.leastAssistReps };
  }
  if (entry.heaviestKg !== null && entry.heaviestReps !== null) {
    return { kind: 'weight', kg: entry.heaviestKg, reps: entry.heaviestReps };
  }
  if (entry.heaviestLoadKg !== null) return { kind: 'load', kg: entry.heaviestLoadKg };
  if (entry.type === 'distance_duration' && entry.longestDistanceM !== null) {
    return { kind: 'distance', meters: entry.longestDistanceM };
  }
  if (TIMED_TYPES.includes(entry.type) && entry.longestDurationS !== null) {
    return { kind: 'duration', seconds: entry.longestDurationS };
  }
  if (entry.mostReps !== null) return { kind: 'reps', reps: entry.mostReps };
  if (entry.longestDurationS !== null) return { kind: 'duration', seconds: entry.longestDurationS };
  return { kind: 'none' };
}
