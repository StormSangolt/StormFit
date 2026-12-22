/** What to show after an import: totals, a short timeline and the workouts done most often (#177). Read from SQLite only. */
import type { AppDb } from '@/db';
import { latestRecordsFromWorkouts, type LatestRecord } from '@/modules/stats';
import { getWorkoutViews, listFinishedWorkoutIds, type WorkoutView } from '@/modules/workout';

/** Workout numbers worth a line in the timeline. */
export const MILESTONES: readonly number[] = [10, 50, 100, 250, 500, 1000];
export const TIMELINE_RECORDS = 3;
export const REPEATED_LIMIT = 3;

export type TimelineEntry =
  | { kind: 'first'; date: Date; title: string }
  | { kind: 'milestone'; date: Date; number: number }
  | { kind: 'record'; date: Date; record: LatestRecord };

/** Imported workouts with the same title. */
export interface RepeatedWorkout {
  title: string;
  count: number;
  /** The newest of them, the one a routine is made from. */
  workoutId: string;
}

export interface ImportHighlights {
  workoutCount: number;
  recordCount: number;
  firstDate: Date;
  /** Oldest first. */
  timeline: TimelineEntry[];
  /** Every title done at least twice, most often first. */
  repeated: RepeatedWorkout[];
}

/**
 * Pure: the highlights of the workouts in `importedIds`. `history` is all the user's finished
 * workouts, oldest first, so a record must also beat what was logged before it.
 */
export function highlightsFromWorkouts(history: readonly WorkoutView[], importedIds: ReadonlySet<string>): ImportHighlights | null {
  const imported = history.filter((w) => importedIds.has(w.id));
  const first = imported[0];
  if (!first) return null;

  // Newest first.
  const records = latestRecordsFromWorkouts(history, new Map(), Number.MAX_SAFE_INTEGER).filter((r) => importedIds.has(r.workoutId));

  // «First» and the numbers count the whole history, and are shown only for imported workouts.
  const timeline: TimelineEntry[] = [];
  if (history[0] === first) timeline.push({ kind: 'first', date: first.startedAt, title: first.title ?? '' });
  for (const number of MILESTONES) {
    const workout = history[number - 1];
    if (workout && importedIds.has(workout.id)) timeline.push({ kind: 'milestone', date: workout.startedAt, number });
  }
  for (const record of records.slice(0, TIMELINE_RECORDS)) timeline.push({ kind: 'record', date: record.date, record });
  timeline.sort((a, b) => a.date.getTime() - b.date.getTime());

  const byTitle = new Map<string, RepeatedWorkout>();
  for (const w of imported) {
    const title = w.title?.trim();
    if (!title) continue;
    const key = title.toLocaleLowerCase();
    byTitle.set(key, { title, count: (byTitle.get(key)?.count ?? 0) + 1, workoutId: w.id });
  }
  const repeated = [...byTitle.values()].filter((r) => r.count > 1).sort((a, b) => b.count - a.count);

  return { workoutCount: imported.length, recordCount: records.length, firstDate: first.startedAt, timeline, repeated };
}

export function loadImportHighlights(db: AppDb, userId: string, importedIds: readonly string[]): ImportHighlights | null {
  const history = getWorkoutViews(db, listFinishedWorkoutIds(db, userId, null)).sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  return highlightsFromWorkouts(history, new Set(importedIds));
}
