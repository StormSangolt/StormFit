import { and, eq, isNotNull, sql } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { workoutExercises, workouts } from '@/db/schema';

import type { ExerciseFilter, ExerciseListItem } from './search';

export const DEFAULT_RECENT_EXERCISES_LIMIT = 10;

export interface ExerciseUsage {
  exerciseId: string;
  /** Epoch milliseconds of the most recent completed workout containing this exercise. */
  lastUsedAt: number;
  /** Number of distinct completed workouts containing this exercise. */
  usageCount: number;
}

export interface ExercisePickerSection {
  key: 'recent' | 'all';
  showHeader: boolean;
  data: ExerciseListItem[];
}

export type ExercisePickerFilter = Pick<ExerciseFilter, 'query' | 'muscle' | 'equipment'>;

export function hasActiveExerciseFilter(filter: ExercisePickerFilter): boolean {
  return Boolean(filter.query?.trim() || filter.muscle || filter.equipment);
}

/**
 * Ranks exercises by most recently used first, breaking ties by workout count
 * (most frequently used first) and finally alphabetically by name.
 */
export function rankRecentExercises(
  exercises: readonly ExerciseListItem[],
  usage: readonly ExerciseUsage[],
  limit = DEFAULT_RECENT_EXERCISES_LIMIT,
): ExerciseListItem[] {
  if (limit <= 0 || exercises.length === 0 || usage.length === 0) return [];

  const byId = new Map<string, ExerciseListItem>();
  for (const ex of exercises) {
    if (!byId.has(ex.id)) byId.set(ex.id, ex);
  }

  const aggregated = new Map<string, { lastUsedAt: number; usageCount: number }>();
  for (const entry of usage) {
    if (entry.usageCount <= 0 || !byId.has(entry.exerciseId)) continue;
    const prev = aggregated.get(entry.exerciseId);
    if (prev) {
      prev.lastUsedAt = Math.max(prev.lastUsedAt, entry.lastUsedAt);
      prev.usageCount += entry.usageCount;
    } else {
      aggregated.set(entry.exerciseId, {
        lastUsedAt: entry.lastUsedAt,
        usageCount: entry.usageCount,
      });
    }
  }

  return [...aggregated.entries()]
    .sort(([idA, a], [idB, b]) => {
      if (b.lastUsedAt !== a.lastUsedAt) return b.lastUsedAt - a.lastUsedAt;
      if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount;
      const nameA = byId.get(idA)!.name;
      const nameB = byId.get(idB)!.name;
      return nameA < nameB ? -1 : nameA > nameB ? 1 : 0;
    })
    .slice(0, limit)
    .map(([id]) => byId.get(id)!);
}

/**
 * Builds the ExercisePicker sections:
 * - With an active search or muscle/equipment filter: returns a single deduplicated section.
 * - With no active filter and completed workout usage: returns "recent" above the remaining
 *   alphabetical "all" list without duplicates.
 * - With no usage: returns a single flat alphabetical section (no section headers).
 */
export function buildExercisePickerSections(
  allExercises: readonly ExerciseListItem[],
  recentUsage: readonly ExerciseUsage[],
  filter: ExercisePickerFilter = {},
  recentLimit = DEFAULT_RECENT_EXERCISES_LIMIT,
): ExercisePickerSection[] {
  const seen = new Set<string>();
  const uniqueExercises: ExerciseListItem[] = [];
  for (const ex of allExercises) {
    if (seen.has(ex.id)) continue;
    seen.add(ex.id);
    uniqueExercises.push(ex);
  }

  if (uniqueExercises.length === 0) return [];

  if (hasActiveExerciseFilter(filter)) {
    return [{ key: 'all', showHeader: false, data: uniqueExercises }];
  }

  const recent = rankRecentExercises(uniqueExercises, recentUsage, recentLimit);
  if (recent.length === 0) {
    return [{ key: 'all', showHeader: false, data: uniqueExercises }];
  }

  const recentIds = new Set(recent.map((e) => e.id));
  const remaining = uniqueExercises.filter((e) => !recentIds.has(e.id));

  const sections: ExercisePickerSection[] = [{ key: 'recent', showHeader: true, data: recent }];
  if (remaining.length > 0) {
    sections.push({ key: 'all', showHeader: true, data: remaining });
  }
  return sections;
}

/**
 * Reads per-exercise usage stats from completed local workouts in SQLite for a single user.
 * Works 100% offline. Returns [] when userId is empty so other users' workouts are never included.
 */
export function getRecentExerciseUsage(db: AppDb, userId: string): ExerciseUsage[] {
  if (!userId) return [];

  const rows = db
    .select({
      exerciseId: workoutExercises.exerciseId,
      lastUsedAt: sql<number>`max(${workouts.endedAt})`,
      usageCount: sql<number>`count(distinct ${workouts.id})`,
    })
    .from(workoutExercises)
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .where(and(eq(workouts.userId, userId), isNotNull(workouts.endedAt)))
    .groupBy(workoutExercises.exerciseId)
    .all();

  return rows.map((row) => ({
    exerciseId: row.exerciseId,
    lastUsedAt: Number(row.lastUsedAt),
    usageCount: Number(row.usageCount),
  }));
}
