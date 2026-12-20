/** Pure sorting and filtering of exercise rows for the Øvelser list. */
import { normalizeSearchToken } from '@/modules/exercises';

export interface ExerciseRow {
  exerciseId: string;
  name: string;
  primaryMuscle: string | null;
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

/** Filters exercise rows by name query and/or primary muscle; both filters combine with AND. */
export function filterExerciseRows(
  rows: readonly ExerciseRow[],
  filter: ExerciseRowFilter,
): ExerciseRow[] {
  const query = filter.query ? normalizeText(filter.query) : '';
  const muscle = filter.muscle ? filter.muscle : null;

  return rows.filter((row) => {
    if (query && !normalizeText(row.name).includes(query)) return false;
    if (muscle && row.primaryMuscle !== muscle) return false;
    return true;
  });
}
