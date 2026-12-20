/** Rest time per user and exercise: choices, stepping, reading and saving. */
import { and, eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exerciseRest } from '@/db/schema';
import { ok, type Result } from '@/lib/result';

import type { RepositoryDeps } from './storage';

/** Rest choices offered in the picker, in seconds. */
export const restChoices = [30, 60, 90, 120, 180, 300] as const;

/** Longest rest that can be chosen. */
export const REST_MAX_SEC = 3600;

/** The − / + buttons in the picker change the rest by this much. */
export const REST_STEP_SEC = 15;

/**
 * What the rest picker shows for the current selection (null = timer off):
 * exactly one preset is marked, or none when a fine-tuned time is not a preset.
 */
export function describeRestSelection(selected: number | null): { marked: number | 'off' | null } {
  if (selected === null) return { marked: 'off' };
  const isPreset = (restChoices as readonly number[]).includes(selected);
  return { marked: isPreset ? selected : null };
}

/** One tap on − or +: moves by `delta` and stays between 0:15 and 60:00. */
export function stepRest(current: number, delta: number): number {
  return Math.min(REST_MAX_SEC, Math.max(REST_STEP_SEC, current + delta));
}

/** The user's rest time per exercise id. Exercises missing from the map have the timer off. */
export function getRestSettings(db: AppDb, userId: string): Record<string, number> {
  const rows = db.select().from(exerciseRest).where(eq(exerciseRest.userId, userId)).all();
  return Object.fromEntries(rows.map((r) => [r.exerciseId, r.restSec]));
}

/** Turns the rest timer on for an exercise with `restSec`, or off with null. */
export function setExerciseRest(deps: RepositoryDeps, userId: string, exerciseId: string, restSec: number | null): Result {
  if (restSec === null) {
    deps.db
      .delete(exerciseRest)
      .where(and(eq(exerciseRest.userId, userId), eq(exerciseRest.exerciseId, exerciseId)))
      .run();
    return ok();
  }
  const row = { userId, exerciseId, restSec, updatedAt: deps.now() };
  deps.db
    .insert(exerciseRest)
    .values(row)
    .onConflictDoUpdate({ target: [exerciseRest.userId, exerciseRest.exerciseId], set: row })
    .run();
  return ok();
}

/** Saves a choice from the rest picker; the picker closes only when it was saved, so a failure can be retried. */
export function applyRestChoice(save: () => Result, close: () => void): Result {
  const result = save();
  if (result.ok) close();
  return result;
}
